package handler

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai/voice"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/repository"
)

const defaultGeminiTranscribeLiveModel = "gemini-3.5-transcribe-live"

// VoiceConversationStore persiste turnos de conversas de voz no histórico unificado do Vito.
type VoiceConversationStore interface {
	GetOrCreateThread(ctx context.Context, userID, channel, threadID string) (*repository.ConversationThread, error)
	AddTurn(ctx context.Context, t repository.ConversationTurn) error
}

type voiceLiveMetrics struct {
	mu               sync.Mutex
	turnInputEndAt   time.Time
	ttfaRecordedTurn bool
	lastTTFAMs       int64
	turnsCount       int
	bargeInCount     int
	goAwayReconnects int
	audioChunksIn    int64
	audioBytesIn     int64
	maxInputRMS      float64
	audioChunksOut   int64
	serverMsgsIn     int64
	lastUserText     string
	usedDelegateTool bool
}

func (m *voiceLiveMetrics) recordAudioIn(pcm []byte) {
	rms := CalculateRMS16Bit(pcm)
	m.mu.Lock()
	defer m.mu.Unlock()
	m.audioChunksIn++
	m.audioBytesIn += int64(len(pcm))
	if rms > m.maxInputRMS {
		m.maxInputRMS = rms
	}
}

func (m *voiceLiveMetrics) recordAudioOut() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.audioChunksOut++
}

func (m *voiceLiveMetrics) recordServerMsg() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.serverMsgsIn++
}

func (m *voiceLiveMetrics) markInputBoundary() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.turnInputEndAt.IsZero() {
		m.turnInputEndAt = time.Now()
	}
}

func (m *voiceLiveMetrics) setLastUserText(txt string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if strings.TrimSpace(txt) != "" {
		m.lastUserText = strings.TrimSpace(txt)
	}
}

func (m *voiceLiveMetrics) markDelegated() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.usedDelegateTool = true
}

func (m *voiceLiveMetrics) recordFirstAudio() int64 {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.ttfaRecordedTurn {
		return 0
	}
	m.ttfaRecordedTurn = true
	if m.turnInputEndAt.IsZero() {
		return 0
	}
	m.lastTTFAMs = time.Since(m.turnInputEndAt).Milliseconds()
	return m.lastTTFAMs
}

func (m *voiceLiveMetrics) recordInterrupt() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.bargeInCount++
	m.turnInputEndAt = time.Time{}
	m.ttfaRecordedTurn = false
}

func (m *voiceLiveMetrics) recordGoAwayReconnect() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.goAwayReconnects++
}

func (m *voiceLiveMetrics) finishTurn() (userText string, ttfaMs int64, delegated bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.turnsCount++
	userText = m.lastUserText
	ttfaMs = m.lastTTFAMs
	delegated = m.usedDelegateTool
	m.lastUserText = ""
	m.lastTTFAMs = 0
	m.turnInputEndAt = time.Time{}
	m.ttfaRecordedTurn = false
	m.usedDelegateTool = false
	return userText, ttfaMs, delegated
}

func (m *voiceLiveMetrics) logSummary(userID, threadID string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	log.Printf(
		"📊 [VoiceLiveMetrics] user=%s thread=%s turns=%d barge_in=%d go_away_reconnects=%d chunks_in=%d bytes_in=%d max_rms=%.1f msgs_in=%d audio_out=%d",
		userID, threadID, m.turnsCount, m.bargeInCount, m.goAwayReconnects, m.audioChunksIn, m.audioBytesIn, m.maxInputRMS, m.serverMsgsIn, m.audioChunksOut,
	)
}

func (h *VoiceStreamHandler) persistVoiceLiveTurn(
	ctx context.Context,
	userID string,
	threadID string,
	userText string,
	botText string,
	ttfaMs int64,
) {
	if h.convStore == nil || strings.TrimSpace(userID) == "" || strings.TrimSpace(threadID) == "" {
		return
	}
	if strings.TrimSpace(userText) == "" && strings.TrimSpace(botText) == "" {
		return
	}
	if _, err := h.convStore.GetOrCreateThread(ctx, userID, "voice_live", threadID); err != nil {
		log.Printf("⚠️ [VoiceLive] Falha ao garantir thread %s: %v", threadID, err)
		return
	}
	now := time.Now().UTC()
	if strings.TrimSpace(userText) != "" {
		_ = h.convStore.AddTurn(ctx, repository.ConversationTurn{
			ID:        uuid.New().String(),
			ThreadID:  threadID,
			UserID:    userID,
			Channel:   "voice_live",
			Role:      "user",
			Content:   strings.TrimSpace(userText),
			ModelUsed: defaultGeminiLiveModel,
			CreatedAt: now,
		})
	}
	if strings.TrimSpace(botText) != "" {
		_ = h.convStore.AddTurn(ctx, repository.ConversationTurn{
			ID:        uuid.New().String(),
			ThreadID:  threadID,
			UserID:    userID,
			Channel:   "voice_live",
			Role:      "assistant",
			Content:   strings.TrimSpace(botText),
			ModelUsed: defaultGeminiLiveModel,
			LatencyMs: ttfaMs,
			CreatedAt: now.Add(time.Millisecond),
		})
	}
}

// runGeminiTranscribeSession executa streaming speech-to-text em tempo real usando gemini-3.5-transcribe-live.
func (h *VoiceStreamHandler) runGeminiTranscribeSession(
	ctx context.Context,
	meta SessionInitPayload,
	readClientMsg func() (isBinary bool, data []byte, err error),
	sendEvent func(VoiceServerEvent),
) error {
	if h.liveDialer == nil {
		return errors.New("live dialer não configurado")
	}

	cfg := &genai.LiveConnectConfig{
		ResponseModalities: []genai.Modality{genai.ModalityText},
		InputAudioTranscription: &genai.AudioTranscriptionConfig{
			Mode: genai.AudioTranscriptionConfigModeSmart,
		},
	}
	sess, err := h.liveDialer(ctx, defaultGeminiTranscribeLiveModel, cfg)
	if err != nil {
		return err
	}
	defer sess.Close()

	sendEvent(VoiceServerEvent{Type: "TRANSCRIBE_READY", Text: defaultGeminiTranscribeLiveModel})
	sendEvent(VoiceServerEvent{Type: "STATE_CHANGED", Text: "LISTENING"})

	errCh := make(chan error, 2)

	go func() {
		for {
			msg, recvErr := sess.Receive()
			if recvErr != nil {
				if ctx.Err() != nil || errors.Is(recvErr, io.EOF) {
					errCh <- nil
					return
				}
				errCh <- recvErr
				return
			}
			if msg == nil || msg.ServerContent == nil {
				continue
			}
			sc := msg.ServerContent
			if sc.InterimInputTranscription != nil && sc.InterimInputTranscription.Text != "" {
				sendEvent(VoiceServerEvent{
					Type:    "USER_TRANSCRIPT",
					Text:    sc.InterimInputTranscription.Text,
					Interim: true,
				})
			}
			if sc.InputTranscription != nil && sc.InputTranscription.Text != "" {
				sendEvent(VoiceServerEvent{
					Type:    "USER_TRANSCRIPT",
					Text:    sc.InputTranscription.Text,
					Interim: false,
				})
			}
		}
	}()

	go func() {
		sampleRate := meta.SampleRate
		if sampleRate <= 0 {
			sampleRate = 16000
		}
		audioMime := fmt.Sprintf("audio/pcm;rate=%d", sampleRate)
		for {
			isBinary, raw, readErr := readClientMsg()
			if readErr != nil {
				if errors.Is(readErr, io.EOF) || strings.Contains(readErr.Error(), "closed") {
					errCh <- nil
					return
				}
				errCh <- readErr
				return
			}
			if isBinary {
				if len(raw) == 0 {
					continue
				}
				if sendErr := sess.SendRealtimeInput(genai.LiveRealtimeInput{
					Audio: &genai.Blob{Data: raw, MIMEType: audioMime},
				}); sendErr != nil {
					errCh <- sendErr
					return
				}
				continue
			}

			var env VoiceClientEnvelope
			if json.Unmarshal(raw, &env) != nil {
				continue
			}
			switch strings.ToUpper(strings.TrimSpace(env.Type)) {
			case "AUDIO_CHUNK":
				pcm, decErr := base64.StdEncoding.DecodeString(env.AudioB64)
				if decErr != nil || len(pcm) == 0 {
					continue
				}
				sr := env.SampleRate
				if sr <= 0 {
					sr = sampleRate
				}
				if sendErr := sess.SendRealtimeInput(genai.LiveRealtimeInput{
					Audio: &genai.Blob{Data: pcm, MIMEType: fmt.Sprintf("audio/pcm;rate=%d", sr)},
				}); sendErr != nil {
					errCh <- sendErr
					return
				}
			case "AUDIO_END":
				_ = sess.SendRealtimeInput(genai.LiveRealtimeInput{AudioStreamEnd: true})
			case "STOP":
				errCh <- nil
				return
			}
		}
	}()

	select {
	case <-ctx.Done():
		return nil
	case loopErr := <-errCh:
		return loopErr
	}
}

func (h *VoiceStreamHandler) handleLiveToolCalls(
	ctx context.Context,
	sess LiveSession,
	userID string,
	threadID string,
	screenContext string,
	calls []*genai.FunctionCall,
	sendEvent func(VoiceServerEvent),
) {
	sendEvent(VoiceServerEvent{Type: "STATE_CHANGED", Text: "THINKING"})

	responses := make([]*genai.FunctionResponse, 0, len(calls))
	for _, fc := range calls {
		if fc == nil {
			continue
		}
		if fc.Name != "delegate_to_vito" || h.engine == nil {
			responses = append(responses, &genai.FunctionResponse{
				ID:   fc.ID,
				Name: fc.Name,
				Response: map[string]any{
					"error": "ferramenta indisponível no momento",
				},
			})
			continue
		}

		reqText, _ := fc.Args["request"].(string)
		reqText = strings.TrimSpace(reqText)
		if reqText == "" {
			responses = append(responses, &genai.FunctionResponse{
				ID:       fc.ID,
				Name:     fc.Name,
				Response: map[string]any{"error": "parâmetro 'request' vazio"},
			})
			continue
		}

		resp, err := h.engine.Run(ctx, domain.UnifiedAssistantRequest{
			UserID:        userID,
			ThreadID:      threadID,
			Channel:       "voice",
			Message:       reqText,
			QuotedContext: screenContext,
		})
		if err != nil {
			responses = append(responses, &genai.FunctionResponse{
				ID:       fc.ID,
				Name:     fc.Name,
				Response: map[string]any{"error": err.Error()},
			})
			continue
		}

		payload := map[string]any{
			"reply":                 voice.StripMarkdownForSpeech(resp.Text),
			"requires_confirmation": resp.RequiresConfirmation,
		}
		if len(resp.Cards) > 0 || resp.RequiresConfirmation || len(resp.Sources) > 0 {
			metaJSON, _ := json.Marshal(map[string]any{
				"cards":                   resp.Cards,
				"sources":                 resp.Sources,
				"suggested_actions":       resp.SuggestedActions,
				"requires_confirmation":   resp.RequiresConfirmation,
				"pending_confirmation_id": resp.PendingConfirmationID,
				"thread_id":               resp.ThreadID,
			})
			sendEvent(VoiceServerEvent{
				Type:     "TURN_METADATA",
				Summary:  string(metaJSON),
				ThreadID: resp.ThreadID,
			})
		}

		responses = append(responses, &genai.FunctionResponse{
			ID:       fc.ID,
			Name:     fc.Name,
			Response: payload,
		})
	}

	if len(responses) > 0 {
		_ = sess.SendToolResponse(genai.LiveToolResponseInput{
			FunctionResponses: responses,
		})
	}
}
