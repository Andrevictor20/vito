package handler

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"google.golang.org/genai"

	"github.com/andrevmp/vito/backend/internal/ai/voice"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
)

// VoicePresetInfo descreve uma voz preset oficial disponível para TTS e Live API.
type VoicePresetInfo struct {
	ID       string `json:"id"`
	Label    string `json:"label"`
	Gender   string `json:"gender"`
	Tone     string `json:"tone"`
	Language string `json:"language"`
}

// LiveTokenCreator gera um token efêmero de sessão Live sem expor a chave principal do servidor.
type LiveTokenCreator func(ctx context.Context, cfg *genai.CreateAuthTokenConfig) (*genai.AuthToken, error)

// VoiceTTSHandler processa requisições de síntese de fala (TTS), catálogo de vozes e tokens efêmeros Live.
type VoiceTTSHandler struct {
	ttsSvc       voice.TTSService
	geminiAPIKey string
	tokenCreator LiveTokenCreator
}

// NewVoiceTTSHandler cria uma nova instância do handler.
func NewVoiceTTSHandler(ttsSvc voice.TTSService) *VoiceTTSHandler {
	return &VoiceTTSHandler{ttsSvc: ttsSvc}
}

// SetGeminiAPIKey habilita a emissão de tokens efêmeros da Gemini Live API.
func (h *VoiceTTSHandler) SetGeminiAPIKey(apiKey string) {
	h.geminiAPIKey = strings.TrimSpace(apiKey)
}

// SetLiveTokenCreator injeta criador customizado de tokens efêmeros (para testes).
func (h *VoiceTTSHandler) SetLiveTokenCreator(fn LiveTokenCreator) {
	h.tokenCreator = fn
}

// ttsRequest representa o corpo da requisição de TTS.
type ttsRequest struct {
	Text  string `json:"text"`
	Voice string `json:"voice,omitempty"`
}

// ttsResponse representa a resposta de síntese de fala.
type ttsResponse struct {
	AudioB64 string `json:"audio_b64"`
	Mime     string `json:"mime"`
	Voice    string `json:"voice"`
}

const (
	// maxTTSRequestBody é o limite de corpo da requisição TTS (só texto).
	maxTTSRequestBody = 15 * 1024 // 15 KB
	// maxTTSChars é o limite de caracteres por síntese de áudio.
	maxTTSChars = 2000
)

// HandleTTS sintetiza texto em áudio e retorna base64 para reprodução no cliente.
func (h *VoiceTTSHandler) HandleTTS(w http.ResponseWriter, r *http.Request) {
	_, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "não autorizado"})
		return
	}

	if r.Body == nil {
		writeTTSError(w, http.StatusBadRequest, "corpo da requisição vazio")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxTTSRequestBody)

	var req ttsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeTTSError(w, http.StatusBadRequest, "payload JSON inválido")
		return
	}

	text := strings.TrimSpace(req.Text)
	if text == "" {
		writeTTSError(w, http.StatusBadRequest, "texto não pode ser vazio")
		return
	}
	if len(text) > maxTTSChars {
		writeTTSError(w, http.StatusBadRequest, "texto excede o limite de 2000 caracteres")
		return
	}

	audio, mime, err := h.ttsSvc.Synthesize(r.Context(), text, req.Voice)
	if err != nil {
		writeTTSError(w, http.StatusBadGateway, "serviço de síntese de fala indisponível no momento")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(ttsResponse{
		AudioB64: base64.StdEncoding.EncodeToString(audio),
		Mime:     mime,
		Voice:    req.Voice,
	})
}

func writeTTSError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

// HandleListVoices retorna o catálogo curado de vozes Gemini disponíveis para o Vito.
func (h *VoiceTTSHandler) HandleListVoices(w http.ResponseWriter, r *http.Request) {
	if _, ok := middleware.UserIDFromContext(r.Context()); !ok {
		writeTTSError(w, http.StatusUnauthorized, "não autorizado")
		return
	}

	presets := []VoicePresetInfo{
		{ID: "Puck", Label: "Puck", Gender: "masculino", Tone: "Conversacional", Language: "pt-BR"},
		{ID: "Kore", Label: "Kore", Gender: "feminino", Tone: "Caloroso", Language: "pt-BR"},
		{ID: "Aoede", Label: "Aoede", Gender: "feminino", Tone: "Leve", Language: "pt-BR"},
		{ID: "Zephyr", Label: "Zephyr", Gender: "feminino", Tone: "Brilhante", Language: "pt-BR"},
		{ID: "Leda", Label: "Leda", Gender: "feminino", Tone: "Jovial", Language: "pt-BR"},
		{ID: "Charon", Label: "Charon", Gender: "masculino", Tone: "Sério", Language: "pt-BR"},
		{ID: "Fenrir", Label: "Fenrir", Gender: "masculino", Tone: "Expressivo", Language: "pt-BR"},
		{ID: "Orus", Label: "Orus", Gender: "masculino", Tone: "Firme", Language: "pt-BR"},
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{"voices": presets})
}

// HandleCreateLiveToken cria um token efêmero v1beta restrito para clientes Live sem expor GEMINI_API_KEY.
func (h *VoiceTTSHandler) HandleCreateLiveToken(w http.ResponseWriter, r *http.Request) {
	if _, ok := middleware.UserIDFromContext(r.Context()); !ok {
		writeTTSError(w, http.StatusUnauthorized, "não autorizado")
		return
	}

	var req struct {
		Voice string `json:"voice,omitempty"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4*1024)).Decode(&req)
	}
	resolvedVoice := voice.MapVoiceToGemini(req.Voice)

	now := time.Now().UTC()
	uses := int32(1)
	cfg := &genai.CreateAuthTokenConfig{
		Uses:                 &uses,
		ExpireTime:           now.Add(30 * time.Minute),
		NewSessionExpireTime: now.Add(2 * time.Minute),
		LiveConnectConstraints: &genai.LiveConnectConstraints{
			Model: defaultGeminiLiveModel,
			Config: &genai.LiveConnectConfig{
				ResponseModalities: []genai.Modality{genai.ModalityAudio},
				SpeechConfig: &genai.SpeechConfig{
					LanguageCode: "pt-BR",
					VoiceConfig: &genai.VoiceConfig{
						PrebuiltVoiceConfig: &genai.PrebuiltVoiceConfig{
							VoiceName: resolvedVoice,
						},
					},
				},
				SessionResumption: &genai.SessionResumptionConfig{},
			},
		},
	}

	creator := h.tokenCreator
	if creator == nil {
		if h.geminiAPIKey == "" {
			writeTTSError(w, http.StatusServiceUnavailable, "chave Gemini não configurada para token Live")
			return
		}
		client, err := genai.NewClient(r.Context(), &genai.ClientConfig{
			APIKey:  h.geminiAPIKey,
			Backend: genai.BackendGeminiAPI,
			HTTPOptions: genai.HTTPOptions{
				APIVersion: "v1beta",
			},
		})
		if err != nil {
			writeTTSError(w, http.StatusBadGateway, "falha ao inicializar cliente Gemini")
			return
		}
		creator = client.AuthTokens.Create
	}

	token, err := creator(r.Context(), cfg)
	if err != nil || token == nil || token.Name == "" {
		writeTTSError(w, http.StatusBadGateway, "não foi possível gerar token efêmero Live")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"token":       token.Name,
		"model":       defaultGeminiLiveModel,
		"voice":       resolvedVoice,
		"expire_time": token.ExpireTime,
	})
}
