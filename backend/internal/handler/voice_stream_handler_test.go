package handler

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"io"
	"strings"
	"sync"
	"testing"

	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/repository"
)

func TestCalculateRMS16Bit_Silence(t *testing.T) {
	silence := make([]byte, 1024)
	rms := CalculateRMS16Bit(silence)
	if rms != 0 {
		t.Errorf("esperava RMS 0 para silêncio puro, obteve %f", rms)
	}
}

func TestCalculateRMS16Bit_Signal(t *testing.T) {
	pcm := make([]byte, 100)
	for i := 0; i < len(pcm); i += 2 {
		binary.LittleEndian.PutUint16(pcm[i:i+2], 1000)
	}
	rms := CalculateRMS16Bit(pcm)
	if rms < 900 || rms > 1100 {
		t.Errorf("esperava RMS próximo de 1000, obteve %f", rms)
	}
}

func TestCalculateRMS16Bit_Empty(t *testing.T) {
	rms := CalculateRMS16Bit(nil)
	if rms != 0 {
		t.Errorf("esperava RMS 0 para slice vazio, obteve %f", rms)
	}
}

type mockLiveSession struct {
	mu             sync.Mutex
	recvCh         chan *genai.LiveServerMessage
	closed         bool
	realtimeInputs []genai.LiveRealtimeInput
	contextUpdates []genai.LiveClientContextUpdate
	toolResponses  []genai.LiveToolResponseInput
}

func newMockLiveSession() *mockLiveSession {
	return &mockLiveSession{
		recvCh: make(chan *genai.LiveServerMessage, 16),
	}
}

func (m *mockLiveSession) Close() error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if !m.closed {
		m.closed = true
		close(m.recvCh)
	}
	return nil
}

func (m *mockLiveSession) Receive() (*genai.LiveServerMessage, error) {
	msg, ok := <-m.recvCh
	if !ok {
		return nil, io.EOF
	}
	return msg, nil
}

func (m *mockLiveSession) SendRealtimeInput(input genai.LiveRealtimeInput) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.realtimeInputs = append(m.realtimeInputs, input)
	return nil
}

func (m *mockLiveSession) SendClientContent(input genai.LiveClientContentInput) error {
	return nil
}

func (m *mockLiveSession) SendContextUpdate(input genai.LiveClientContextUpdate) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.contextUpdates = append(m.contextUpdates, input)
	return nil
}

func (m *mockLiveSession) SendToolResponse(input genai.LiveToolResponseInput) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.toolResponses = append(m.toolResponses, input)
	return nil
}

type mockLiveEngine struct {
	lastReq domain.UnifiedAssistantRequest
	resp    *domain.UnifiedAssistantResponse
}

func (e *mockLiveEngine) Run(_ context.Context, req domain.UnifiedAssistantRequest) (*domain.UnifiedAssistantResponse, error) {
	e.lastReq = req
	return e.resp, nil
}

func (e *mockLiveEngine) RunStream(_ context.Context, req domain.UnifiedAssistantRequest, _ func(ai.StreamDelta) error) (*domain.UnifiedAssistantResponse, error) {
	e.lastReq = req
	return e.resp, nil
}

func TestVoiceLiveBridge_AudioToolCallInterruptAndContextUpdate(t *testing.T) {
	sess := newMockLiveSession()
	engine := &mockLiveEngine{
		resp: &domain.UnifiedAssistantResponse{
			Text:                 "Reunião marcada para amanhã às 15h.",
			ThreadID:             "thread-live-1",
			RequiresConfirmation: false,
			Cards: []domain.ChatCard{
				{ID: "ev-1", Type: "calendar_event", Title: "Reunião"},
			},
		},
	}

	h := NewVoiceStreamHandler()
	h.SetAgentLoop(engine)

	var dialedModel string
	var dialedCfg *genai.LiveConnectConfig
	h.SetLiveDialer(func(_ context.Context, model string, cfg *genai.LiveConnectConfig) (LiveSession, error) {
		dialedModel = model
		dialedCfg = cfg
		return sess, nil
	})

	stopReady := make(chan struct{})
	var stopOnce sync.Once

	clientMsgs := []struct {
		bin  bool
		data []byte
	}{
		{bin: true, data: []byte{0x01, 0x02, 0x03, 0x04}},
		{bin: false, data: []byte(`{"type":"CONTEXT_UPDATE","screen_context":"WhatsApp: Carlos"}`)},
	}
	msgIdx := 0
	var clientMu sync.Mutex
	readClient := func() (bool, []byte, error) {
		clientMu.Lock()
		if msgIdx < len(clientMsgs) {
			m := clientMsgs[msgIdx]
			msgIdx++
			clientMu.Unlock()
			return m.bin, m.data, nil
		}
		clientMu.Unlock()
		<-stopReady
		return false, []byte(`{"type":"STOP"}`), nil
	}

	// Enfileira eventos do Gemini Live antes de fechar
	sess.recvCh <- &genai.LiveServerMessage{
		ToolCall: &genai.LiveServerToolCall{
			FunctionCalls: []*genai.FunctionCall{
				{ID: "fc-1", Name: "delegate_to_vito", Args: map[string]any{"request": "Marca reunião amanhã às 15h"}},
			},
		},
	}
	sess.recvCh <- &genai.LiveServerMessage{
		ServerContent: &genai.LiveServerContent{
			InputTranscription:  &genai.Transcription{Text: "Marca reunião amanhã"},
			OutputTranscription: &genai.Transcription{Text: "Pronto, marquei sua reunião."},
			ModelTurn: &genai.Content{
				Parts: []*genai.Part{
					{InlineData: &genai.Blob{Data: []byte{0x10, 0x20}, MIMEType: "audio/pcm;rate=24000"}},
				},
			},
			TurnComplete: true,
		},
	}
	sess.recvCh <- &genai.LiveServerMessage{
		ServerContent: &genai.LiveServerContent{
			Interrupted: true,
		},
	}

	var events []VoiceServerEvent
	var evMu sync.Mutex
	sendEvent := func(ev VoiceServerEvent) {
		evMu.Lock()
		events = append(events, ev)
		evMu.Unlock()
		if ev.Type == "INTERRUPTED" {
			stopOnce.Do(func() { close(stopReady) })
		}
	}

	err := h.runGeminiLiveSession(context.Background(), "user-1", SessionInitPayload{
		TriggerSource: "DEFAULT_ASSISTANT",
		ScreenContext: "Tela inicial",
		Voice:         "kore",
		Mode:          "live",
		ThreadID:      "thread-live-1",
	}, readClient, sendEvent)
	if err != nil {
		t.Fatalf("runGeminiLiveSession falhou: %v", err)
	}

	if dialedModel != "gemini-4-live" {
		t.Errorf("modelo esperado gemini-4-live, obteve %q", dialedModel)
	}
	if dialedCfg == nil || dialedCfg.SpeechConfig == nil || dialedCfg.SpeechConfig.VoiceConfig.PrebuiltVoiceConfig.VoiceName != "Kore" {
		t.Fatalf("voz Kore não configurada corretamente: %+v", dialedCfg)
	}
	if len(sess.realtimeInputs) == 0 || sess.realtimeInputs[0].Audio == nil {
		t.Errorf("esperava envio de áudio PCM para SendRealtimeInput")
	}
	if len(sess.contextUpdates) != 1 {
		t.Errorf("esperava 1 SendContextUpdate, obteve %d", len(sess.contextUpdates))
	}
	if len(sess.toolResponses) != 1 || sess.toolResponses[0].FunctionResponses[0].ID != "fc-1" {
		t.Errorf("esperava 1 tool response para fc-1, obteve %+v", sess.toolResponses)
	}
	if engine.lastReq.Channel != "voice" || !strings.Contains(engine.lastReq.Message, "15h") {
		t.Errorf("engine recebeu req inesperada: %+v", engine.lastReq)
	}

	var hasAudio, hasMeta, hasBotTranscript, hasInterrupted bool
	for _, ev := range events {
		switch ev.Type {
		case "AUDIO":
			if ev.AudioB64 == base64.StdEncoding.EncodeToString([]byte{0x10, 0x20}) && ev.SampleRate == 24000 {
				hasAudio = true
			}
		case "TURN_METADATA":
			var metaMap map[string]any
			if json.Unmarshal([]byte(ev.Summary), &metaMap) == nil && metaMap["cards"] != nil {
				hasMeta = true
			}
		case "BOT_TRANSCRIPT":
			if ev.Text == "Pronto, marquei sua reunião." {
				hasBotTranscript = true
			}
		case "INTERRUPTED":
			hasInterrupted = true
		}
	}
	if !hasAudio || !hasMeta || !hasBotTranscript || !hasInterrupted {
		t.Errorf("eventos faltando: audio=%v meta=%v transcript=%v interrupted=%v (events=%+v)", hasAudio, hasMeta, hasBotTranscript, hasInterrupted, events)
	}
}

type mockVoiceConvStore struct {
	mu      sync.Mutex
	threads []string
	turns   []repository.ConversationTurn
}

func (m *mockVoiceConvStore) GetOrCreateThread(_ context.Context, _, _, threadID string) (*repository.ConversationThread, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.threads = append(m.threads, threadID)
	return &repository.ConversationThread{ID: threadID}, nil
}

func (m *mockVoiceConvStore) AddTurn(_ context.Context, t repository.ConversationTurn) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.turns = append(m.turns, t)
	return nil
}

func TestVoiceLiveBridge_PersistsDirectTurnInConversationStore(t *testing.T) {
	sess := newMockLiveSession()
	store := &mockVoiceConvStore{}

	h := NewVoiceStreamHandler()
	h.SetConversationStore(store)
	h.SetLiveDialer(func(_ context.Context, _ string, _ *genai.LiveConnectConfig) (LiveSession, error) {
		return sess, nil
	})

	stopReady := make(chan struct{})
	var stopOnce sync.Once
	readClient := func() (bool, []byte, error) {
		<-stopReady
		return false, []byte(`{"type":"STOP"}`), nil
	}

	sess.recvCh <- &genai.LiveServerMessage{
		ServerContent: &genai.LiveServerContent{
			InputTranscription:  &genai.Transcription{Text: "Oi Vito, tudo bem?"},
			OutputTranscription: &genai.Transcription{Text: "Tudo ótimo por aqui!"},
			TurnComplete:        true,
		},
	}

	err := h.runGeminiLiveSession(context.Background(), "user-persist", SessionInitPayload{
		Mode:     "live",
		ThreadID: "thread-persist-1",
	}, readClient, func(ev VoiceServerEvent) {
		if ev.Type == "BOT_TRANSCRIPT" {
			stopOnce.Do(func() { close(stopReady) })
		}
	})
	if err != nil {
		t.Fatalf("runGeminiLiveSession falhou: %v", err)
	}

	if len(store.turns) != 2 {
		t.Fatalf("esperava 2 turnos persistidos (user + assistant), obteve %d", len(store.turns))
	}
	if store.turns[0].Role != "user" || store.turns[1].Role != "assistant" || store.turns[1].Channel != "voice_live" {
		t.Errorf("turnos persistidos incorretos: %+v", store.turns)
	}
}

func TestVoiceTranscribe_SmartStreamingSession(t *testing.T) {
	sess := newMockLiveSession()
	h := NewVoiceStreamHandler()

	var dialedModel string
	var dialedCfg *genai.LiveConnectConfig
	h.SetLiveDialer(func(_ context.Context, model string, cfg *genai.LiveConnectConfig) (LiveSession, error) {
		dialedModel = model
		dialedCfg = cfg
		return sess, nil
	})

	stopReady := make(chan struct{})
	var stopOnce sync.Once
	step := 0
	var mu sync.Mutex
	readClient := func() (bool, []byte, error) {
		mu.Lock()
		cur := step
		step++
		mu.Unlock()
		if cur == 0 {
			return true, []byte{0x01, 0x02, 0x03, 0x04}, nil
		}
		if cur == 1 {
			return false, []byte(`{"type":"AUDIO_END"}`), nil
		}
		<-stopReady
		return false, []byte(`{"type":"STOP"}`), nil
	}

	sess.recvCh <- &genai.LiveServerMessage{
		ServerContent: &genai.LiveServerContent{
			InterimInputTranscription: &genai.Transcription{Text: "Anota aí"},
		},
	}
	sess.recvCh <- &genai.LiveServerMessage{
		ServerContent: &genai.LiveServerContent{
			InputTranscription: &genai.Transcription{Text: "Anota aí: comprar café."},
		},
	}

	var events []VoiceServerEvent
	var evMu sync.Mutex
	err := h.runGeminiTranscribeSession(context.Background(), SessionInitPayload{Mode: "transcribe"}, readClient, func(ev VoiceServerEvent) {
		evMu.Lock()
		events = append(events, ev)
		evMu.Unlock()
		if ev.Type == "USER_TRANSCRIPT" && !ev.Interim {
			stopOnce.Do(func() { close(stopReady) })
		}
	})
	if err != nil {
		t.Fatalf("runGeminiTranscribeSession falhou: %v", err)
	}

	if dialedModel != "gemini-3.5-transcribe-live" {
		t.Errorf("esperava gemini-3.5-transcribe-live, obteve %q", dialedModel)
	}
	if dialedCfg == nil || dialedCfg.InputAudioTranscription == nil || dialedCfg.InputAudioTranscription.Mode != genai.AudioTranscriptionConfigModeSmart {
		t.Errorf("modo SMART não configurado em InputAudioTranscription: %+v", dialedCfg)
	}
	if len(sess.realtimeInputs) < 2 || !sess.realtimeInputs[1].AudioStreamEnd {
		t.Errorf("esperava AudioStreamEnd=true após AUDIO_END, obteve %+v", sess.realtimeInputs)
	}

	var sawInterim, sawFinal bool
	for _, ev := range events {
		if ev.Type == "USER_TRANSCRIPT" && ev.Interim && ev.Text == "Anota aí" {
			sawInterim = true
		}
		if ev.Type == "USER_TRANSCRIPT" && !ev.Interim && ev.Text == "Anota aí: comprar café." {
			sawFinal = true
		}
	}
	if !sawInterim || !sawFinal {
		t.Errorf("transcrições faltando: interim=%v final=%v events=%+v", sawInterim, sawFinal, events)
	}
}
