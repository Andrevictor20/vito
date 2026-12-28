package handler

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai"
	"github.com/andrevmp/vito/backend/internal/ai/voice"
)

const (
	defaultGeminiLiveModel  = "gemini-4-live"
	fallbackGeminiLiveModel = "gemini-2.5-flash-native-audio-preview-12-2025"
)

func resolveGeminiLiveModel() string {
	if m := strings.TrimSpace(os.Getenv("GEMINI_LIVE_MODEL")); m != "" {
		return m
	}
	return defaultGeminiLiveModel
}

func shouldFallbackLiveModel(err error) bool {
	if err == nil {
		return false
	}
	lower := strings.ToLower(err.Error())
	return strings.Contains(lower, "not found") ||
		strings.Contains(lower, "not supported") ||
		strings.Contains(lower, "unsupported") ||
		strings.Contains(lower, "invalid model") ||
		strings.Contains(lower, "404")
}

// LiveSession abstrai uma sessão bidirecional da Gemini Live API para permitir testes determinísticos.
type LiveSession interface {
	Close() error
	Receive() (*genai.LiveServerMessage, error)
	SendRealtimeInput(input genai.LiveRealtimeInput) error
	SendClientContent(input genai.LiveClientContentInput) error
	SendContextUpdate(input genai.LiveClientContextUpdate) error
	SendToolResponse(input genai.LiveToolResponseInput) error
}

// LiveSessionDialer abre uma sessão Live conectada ao modelo informado.
type LiveSessionDialer func(ctx context.Context, model string, cfg *genai.LiveConnectConfig) (LiveSession, error)

// VoiceClientEnvelope representa mensagens JSON de controle ou áudio enviadas pelo cliente no modo Live.
type VoiceClientEnvelope struct {
	Type          string `json:"type"`
	AudioB64      string `json:"audio_b64,omitempty"`
	SampleRate    int    `json:"sample_rate,omitempty"`
	Text          string `json:"text,omitempty"`
	ScreenContext string `json:"screen_context,omitempty"`
}

func newDefaultGeminiLiveDialer(apiKey string) LiveSessionDialer {
	return func(ctx context.Context, model string, cfg *genai.LiveConnectConfig) (LiveSession, error) {
		if strings.TrimSpace(apiKey) == "" {
			return nil, errors.New("gemini api key não configurada para Live API")
		}
		client, err := genai.NewClient(ctx, &genai.ClientConfig{
			APIKey:  apiKey,
			Backend: genai.BackendGeminiAPI,
			HTTPOptions: genai.HTTPOptions{
				APIVersion: "v1beta",
			},
		})
		if err != nil {
			return nil, fmt.Errorf("falha ao criar cliente genai Live: %w", err)
		}
		return client.Live.Connect(ctx, model, cfg)
	}
}

func buildLiveSystemInstruction(meta SessionInitPayload) *genai.Content {
	var b strings.Builder
	style := ai.PersonaStyle(strings.TrimSpace(meta.PersonaStyle))
	if style == "" {
		style = ai.StyleBalanced
	}
	b.WriteString(ai.BuildStaticPersonaSystemPrompt(style, "", "voice"))
	b.WriteString("\n### REGRAS DE DELEGAÇÃO E CADÊNCIA GEMINI LIVE 2\n")
	b.WriteString(BuildGeminiLive2CadenceDirective() + "\n")
	b.WriteString("Quando o usuário pedir ações pessoais, consultas nos dados dele ou qualquer integração — ")
	b.WriteString("incluindo Gmail (ler, rascunhar ou enviar e-mails), WhatsApp (ler ou enviar mensagens), Finanças (saldo, gastos, cartões, faturas), ")
	b.WriteString("GitHub (repositórios, PRs, issues, commits), Google Maps (rotas, trânsito, tempo de trajeto), pesquisa na web, ")
	b.WriteString("agenda, tarefas, Rotinas 2.0, Feed do Vito, Colaborações/Rede (@handle), Google Drive/Docs/Sheets/Slides, Notion, Linear, Slack, Outlook, ")
	b.WriteString("45+ integrações via Composio (incluindo Conexão Just-in-Time se desconectada), reservas ou memórias salvas — ")
	b.WriteString("chame SEMPRE a ferramenta `delegate_to_vito` passando o pedido completo. ")
	b.WriteString("Isso inclui pedidos do Feed do Vito (ler resumo, calibrar, 'menos disso', 'curti esse alerta'), ")
	b.WriteString("Rotinas 2.0 (criar com simulação/contrato, ajustar janela de horário, dias úteis, conflito com reunião, limite diário, pausa até segunda, alarme crítico, salvar skill), ")
	b.WriteString("e despejos com múltiplas intenções em uma única fala. ")
	b.WriteString("NUNCA diga que não tem acesso a uma integração sem antes chamar `delegate_to_vito`. ")
	b.WriteString("Se `delegate_to_vito` indicar que uma ação precisa de confirmação (como envio de WhatsApp, envio de e-mail ou movimentação financeira), ")
	b.WriteString("informe ao usuário o resumo curto e peça confirmação sem inventar dados. ")

	if tz := strings.TrimSpace(meta.Timezone); tz != "" {
		fmt.Fprintf(&b, "\n[Fuso horário do usuário: %s | Hora do servidor: %s]", tz, time.Now().Format(time.RFC3339))
	} else {
		fmt.Fprintf(&b, "\n[Hora atual do servidor: %s]", time.Now().Format(time.RFC3339))
	}
	if sc := strings.TrimSpace(meta.ScreenContext); sc != "" {
		fmt.Fprintf(&b, "\n[Contexto visível da tela atual do usuário]:\n%s", sc)
		scLower := strings.ToLower(sc)
		if strings.Contains(scLower, "@financas") {
			b.WriteString("\n[Lente ativa @financas]: priorize via expressa nas tools financeiras (finance_get_pulse, finance_query, finance_simulate_purchase, finance_get_obligations, finance_explain_spike, finance_upsert_rule, finance_get_future_commitments, finance_best_card_today, finance_set_card_prefs, finance_mark_transaction_owner, finance_queue_expense, finance_resolve_review, finance_edit_transaction, finance_upsert_budget_alert, finance_manage_goal, finance_get_retrospective). Use sempre \"Saldo livre\" (nunca \"Safe-to-Spend\").")
		}
		if strings.Contains(scLower, "@planos") {
			b.WriteString("\n[Lente ativa @planos]: priorize o agregador de Planos (compromissos de hoje, próximos dias, feriados e pendências antigas).")
		}
		if strings.Contains(scLower, "privacy=hidden") || strings.Contains(scLower, "isprivacyhidden=true") {
			b.WriteString("\n[MODO PRIVACIDADE ATIVO]: NÃO dite saldos, faturas ou valores monetários exatos em voz alta. Responda de forma qualitativa (ex.: \"seu saldo livre cobre essa compra com folga\").")
		}
	}
	return genai.NewContentFromText(b.String(), genai.RoleUser)
}

func buildVitoDelegateTool() *genai.Tool {
	return &genai.Tool{
		FunctionDeclarations: []*genai.FunctionDeclaration{
			{
				Name:        "delegate_to_vito",
				Description: "Executa ações e consultas pessoais do usuário no motor Vito e em todas as integrações conectadas: Google Calendar, tarefas, pendências, finanças, WhatsApp, Gmail (ler/enviar e-mail), GitHub (repositórios, issues, PRs), Google Maps (rotas e trânsito), pesquisa na web, Google Workspace, Notion, Linear, Slack, Outlook, Composio (45+ integrações + Conexão Just-in-Time), Rotinas 2.0, Feed do Vito, Colaborações/Rede (@handle) e memória pessoal.",
				Parameters: &genai.Schema{
					Type: genai.TypeObject,
					Properties: map[string]*genai.Schema{
						"request": {
							Type:        genai.TypeString,
							Description: "Pedido completo do usuário em português, incluindo datas, nomes ou detalhes já mencionados.",
						},
						"domain": {
							Type:        genai.TypeString,
							Description: "Domínio principal: routine, comms, finance, workspace, research ou general.",
						},
					},
					Required: []string{"request"},
				},
			},
		},
	}
}

func (h *VoiceStreamHandler) buildLiveConnectConfig(meta SessionInitPayload, voicePref, resumptionHandle string) *genai.LiveConnectConfig {
	geminiVoice := voice.MapVoiceToGemini(voicePref)
	cfg := &genai.LiveConnectConfig{
		ResponseModalities: []genai.Modality{genai.ModalityAudio},
		SpeechConfig: &genai.SpeechConfig{
			LanguageCode: "pt-BR",
			VoiceConfig: &genai.VoiceConfig{
				PrebuiltVoiceConfig: &genai.PrebuiltVoiceConfig{
					VoiceName: geminiVoice,
				},
			},
		},
		SystemInstruction:        buildLiveSystemInstruction(meta),
		InputAudioTranscription:  &genai.AudioTranscriptionConfig{},
		OutputAudioTranscription: &genai.AudioTranscriptionConfig{},
		ContextWindowCompression: &genai.ContextWindowCompressionConfig{
			SlidingWindow: &genai.SlidingWindow{},
		},
		SessionResumption: &genai.SessionResumptionConfig{
			Handle: resumptionHandle,
		},
	}
	if h.engine != nil {
		cfg.Tools = []*genai.Tool{buildVitoDelegateTool()}
	}
	return cfg
}

// runGeminiLiveSession gerencia uma sessão bidirecional nativa com o Gemini 4 Live.
func (h *VoiceStreamHandler) runGeminiLiveSession(
	ctx context.Context,
	userID string,
	meta SessionInitPayload,
	readClientMsg func() (isBinary bool, data []byte, err error),
	sendEvent func(VoiceServerEvent),
) error {
	if h.aiSettingsRepo != nil && strings.TrimSpace(userID) != "" && strings.TrimSpace(meta.PersonaStyle) == "" {
		if settings, err := h.aiSettingsRepo.GetSettings(userID); err == nil && settings != nil && strings.TrimSpace(settings.PersonaStyle) != "" {
			meta.PersonaStyle = strings.TrimSpace(settings.PersonaStyle)
		}
	}
	if h.liveDialer == nil {
		return errors.New("live dialer não configurado")
	}

	voicePref := h.resolveUserVoice(userID, meta.Voice)
	threadID := strings.TrimSpace(meta.ThreadID)
	if threadID == "" {
		threadID = uuid.New().String()
	}

	var (
		sessMu           sync.Mutex
		activeSession    LiveSession
		resumptionHandle string
		screenContext    = strings.TrimSpace(meta.ScreenContext)
		metrics          = &voiceLiveMetrics{}
	)

	connectSession := func(handle string) (LiveSession, error) {
		sessMu.Lock()
		metaSnapshot := meta
		sessMu.Unlock()
		cfg := h.buildLiveConnectConfig(metaSnapshot, voicePref, handle)
		primaryModel := resolveGeminiLiveModel()
		s, err := h.liveDialer(ctx, primaryModel, cfg)
		if err != nil && primaryModel != fallbackGeminiLiveModel && shouldFallbackLiveModel(err) {
			log.Printf("⚠️ [VoiceLive] Modelo %s indisponível (%v); tentando fallback %s", primaryModel, err, fallbackGeminiLiveModel)
			s, err = h.liveDialer(ctx, fallbackGeminiLiveModel, cfg)
		}
		if err != nil {
			return nil, err
		}
		sessMu.Lock()
		activeSession = s
		sessMu.Unlock()
		return s, nil
	}

	getSession := func() LiveSession {
		sessMu.Lock()
		defer sessMu.Unlock()
		return activeSession
	}

	getScreenContext := func() string {
		sessMu.Lock()
		defer sessMu.Unlock()
		return screenContext
	}

	if _, err := connectSession(""); err != nil {
		return err
	}
	log.Printf("🎙️ [VoiceLive] Sessão iniciada model=%s voice=%s user=%s thread=%s", resolveGeminiLiveModel(), voice.MapVoiceToGemini(voicePref), userID, threadID)
	defer func() {
		metrics.logSummary(userID, threadID)
		if s := getSession(); s != nil {
			_ = s.Close()
		}
	}()

	sendEvent(VoiceServerEvent{
		Type:     "LIVE_READY",
		Text:     voice.MapVoiceToGemini(voicePref),
		ThreadID: threadID,
	})
	sendEvent(VoiceServerEvent{Type: "STATE_CHANGED", Text: "LISTENING"})

	errCh := make(chan error, 2)

	// Loop upstream -> downstream (Gemini Live -> App)
	go func() {
		var outputBuf strings.Builder
		for {
			s := getSession()
			if s == nil {
				errCh <- nil
				return
			}
			msg, recvErr := s.Receive()
			if recvErr != nil {
				if ctx.Err() != nil || errors.Is(recvErr, io.EOF) {
					errCh <- nil
					return
				}
				errCh <- recvErr
				return
			}
			if msg == nil {
				continue
			}
			metrics.recordServerMsg()
			if msg.SetupComplete != nil {
				log.Printf("🎙️ [VoiceLive] SetupComplete thread=%s", threadID)
			}
			if msg.ToolCall != nil && len(msg.ToolCall.FunctionCalls) > 0 {
				log.Printf("🛠️ [VoiceLive] ToolCall count=%d thread=%s", len(msg.ToolCall.FunctionCalls), threadID)
			}
			if msg.ServerContent != nil && msg.ServerContent.InputTranscription != nil && msg.ServerContent.InputTranscription.Text != "" {
				log.Printf("📝 [VoiceLive] InputTranscription len=%d thread=%s", len(msg.ServerContent.InputTranscription.Text), threadID)
			}

			if msg.SessionResumptionUpdate != nil && msg.SessionResumptionUpdate.Resumable && msg.SessionResumptionUpdate.NewHandle != "" {
				sessMu.Lock()
				resumptionHandle = msg.SessionResumptionUpdate.NewHandle
				sessMu.Unlock()
			}

			if msg.GoAway != nil {
				sessMu.Lock()
				handle := resumptionHandle
				sessMu.Unlock()
				if handle != "" {
					newSess, reconnErr := connectSession(handle)
					if reconnErr == nil {
						metrics.recordGoAwayReconnect()
						_ = s.Close()
						s = newSess
						continue
					}
					log.Printf("⚠️ [VoiceLive] Falha ao retomar sessão após GoAway: %v", reconnErr)
				}
			}

			if msg.ToolCall != nil && len(msg.ToolCall.FunctionCalls) > 0 {
				metrics.markDelegated()
				h.handleLiveToolCalls(ctx, s, userID, threadID, getScreenContext(), msg.ToolCall.FunctionCalls, sendEvent)
			}

			if sc := msg.ServerContent; sc != nil {
				if sc.InterimInputTranscription != nil && sc.InterimInputTranscription.Text != "" {
					sendEvent(VoiceServerEvent{
						Type:    "USER_TRANSCRIPT",
						Text:    sc.InterimInputTranscription.Text,
						Interim: true,
					})
				}
				if sc.InputTranscription != nil && sc.InputTranscription.Text != "" {
					metrics.setLastUserText(sc.InputTranscription.Text)
					metrics.markInputBoundary()
					sendEvent(VoiceServerEvent{
						Type:    "USER_TRANSCRIPT",
						Text:    sc.InputTranscription.Text,
						Interim: false,
					})
				}
				if sc.OutputTranscription != nil && sc.OutputTranscription.Text != "" {
					outputBuf.WriteString(sc.OutputTranscription.Text)
					sendEvent(VoiceServerEvent{
						Type: "BOT_TRANSCRIPT_DELTA",
						Text: sc.OutputTranscription.Text,
					})
				}
				if sc.ModelTurn != nil {
					for _, part := range sc.ModelTurn.Parts {
						if part != nil && part.InlineData != nil && len(part.InlineData.Data) > 0 {
							if ttfa := metrics.recordFirstAudio(); ttfa > 0 {
								log.Printf("⚡ [VoiceLive] TTFA=%dms thread=%s", ttfa, threadID)
							}
							metrics.recordAudioOut()
							sendEvent(VoiceServerEvent{
								Type:       "AUDIO",
								AudioB64:   base64.StdEncoding.EncodeToString(part.InlineData.Data),
								Mime:       part.InlineData.MIMEType,
								SampleRate: 24000,
							})
						}
					}
				}
				if sc.Interrupted {
					outputBuf.Reset()
					metrics.recordInterrupt()
					sendEvent(VoiceServerEvent{Type: "INTERRUPTED"})
					sendEvent(VoiceServerEvent{Type: "STATE_CHANGED", Text: "LISTENING"})
				}
				if sc.TurnComplete {
					finalReply := strings.TrimSpace(outputBuf.String())
					outputBuf.Reset()
					userText, ttfaMs, delegated := metrics.finishTurn()
					if !delegated && (userText != "" || finalReply != "") {
						h.persistVoiceLiveTurn(ctx, userID, threadID, userText, finalReply, ttfaMs)
					}
					if finalReply != "" {
						sendEvent(VoiceServerEvent{
							Type:     "BOT_TRANSCRIPT",
							Text:     finalReply,
							ThreadID: threadID,
						})
					}
					sendEvent(VoiceServerEvent{Type: "STATE_CHANGED", Text: "LISTENING"})
				}
			}
		}
	}()

	// Loop downstream -> upstream (App -> Gemini Live)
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
			s := getSession()
			if s == nil {
				errCh <- nil
				return
			}

			if isBinary {
				if len(raw) == 0 {
					continue
				}
				if sendErr := s.SendRealtimeInput(genai.LiveRealtimeInput{
					Audio: &genai.Blob{Data: raw, MIMEType: audioMime},
				}); sendErr != nil {
					log.Printf("⚠️ [VoiceLive] Erro SendRealtimeInput (binário): %v", sendErr)
					errCh <- sendErr
					return
				}
				metrics.recordAudioIn(raw)
				continue
			}

			var env VoiceClientEnvelope
			if jsonErr := json.Unmarshal(raw, &env); jsonErr != nil {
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
				if sendErr := s.SendRealtimeInput(genai.LiveRealtimeInput{
					Audio: &genai.Blob{Data: pcm, MIMEType: fmt.Sprintf("audio/pcm;rate=%d", sr)},
				}); sendErr != nil {
					log.Printf("⚠️ [VoiceLive] Erro SendRealtimeInput (chunk): %v", sendErr)
					errCh <- sendErr
					return
				}
				metrics.recordAudioIn(pcm)
			case "AUDIO_END":
				metrics.markInputBoundary()
				_ = s.SendRealtimeInput(genai.LiveRealtimeInput{AudioStreamEnd: true})
			case "TEXT":
				if txt := strings.TrimSpace(env.Text); txt != "" {
					metrics.setLastUserText(txt)
					metrics.markInputBoundary()
					sendEvent(VoiceServerEvent{Type: "STATE_CHANGED", Text: "THINKING"})
					if sendErr := s.SendRealtimeInput(genai.LiveRealtimeInput{Text: txt}); sendErr != nil {
						errCh <- sendErr
						return
					}
				}
			case "CONTEXT_UPDATE":
				updatedSC := strings.TrimSpace(env.ScreenContext)
				sessMu.Lock()
				screenContext = updatedSC
				meta.ScreenContext = updatedSC
				metaSnapshot := meta
				sessMu.Unlock()
				_ = s.SendContextUpdate(genai.LiveClientContextUpdate{
					SystemInstruction: buildLiveSystemInstruction(metaSnapshot),
				})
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
