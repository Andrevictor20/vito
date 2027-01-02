package mcpserver

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/google/uuid"

	"github.com/andrevmp/vito/backend/internal/ai/senso"
	"github.com/andrevmp/vito/backend/internal/domain"
	"github.com/andrevmp/vito/backend/internal/proactive"
	"github.com/andrevmp/vito/backend/internal/repository"
	"github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/service"
)

// Config agrupa dependências do servidor MCP do Vito (sem acoplar lógica de negócio).
type Config struct {
	ReadDB          *sql.DB
	WriteDB         *sql.DB
	AuthSvc         *service.AuthService
	Engine          service.AssistantEngine
	Senso           senso.DecisionEngine
	UndoSvc         *service.AutonomousLogService
	MemoryHierarchy *repository.MemoryHierarchyRepository
	MemoryFactRepo  *repository.MemoryRepositorySQLite
	RoutinesRepo    *routines.Routines2Repo
	BotRepo         *routines.BotRepositorySQLite
	BotRunner       *routines.RoutineRunner
	EventDispatcher *routines.RoutineEventDispatcher
	AppCache        *routines.AppConnectionCache
	Gatekeeper      *proactive.AttentionGatekeeper
	EventRepo       domain.EventRepository
}

// TurnTrace guarda telemetria recente de um turno executado via MCP para vito_inspect_turn.
type TurnTrace struct {
	TurnID       string                `json:"turn_id"`
	ThreadID     string                `json:"thread_id"`
	UserID       string                `json:"user_id"`
	Channel      string                `json:"channel"`
	Message      string                `json:"message"`
	Reply        string                `json:"reply"`
	LatencyMs      int64                 `json:"latency_ms"`
	StageTimings   map[string]int64      `json:"stage_timings,omitempty"`
	Senso          senso.Decision        `json:"senso_v5"`
	ModelUsed      string                `json:"model_used,omitempty"`
	TokensIn       int                   `json:"tokens_in,omitempty"`
	CachedTokensIn int                   `json:"cached_tokens_in,omitempty"`
	TokensOut      int                   `json:"tokens_out,omitempty"`
	ToolsCalled  []domain.ExecutedTool `json:"tools_called,omitempty"`
	Cards        []domain.ChatCard     `json:"ui_blocks,omitempty"`
	CreatedAt    string                `json:"created_at"`
}

// Server expõe o servidor MCP Streamable HTTP (JSON-RPC 2.0) e OAuth 2.1 + PKCE.
type Server struct {
	cfg        Config
	oauth      *OAuthStore
	traceMu    sync.RWMutex
	traces     map[string]TurnTrace
	traceCount atomic.Int64
}

// NewServer cria o servidor MCP pronto para montar no router chi/v5.
func NewServer(cfg Config) *Server {
	if cfg.WriteDB != nil {
		_, _ = cfg.WriteDB.Exec(`
			CREATE TABLE IF NOT EXISTS mcp_turn_traces (
				turn_id TEXT PRIMARY KEY,
				user_id TEXT NOT NULL,
				payload_json TEXT NOT NULL,
				created_at TEXT NOT NULL
			)`)
	}
	return &Server{
		cfg:    cfg,
		oauth:  NewOAuthStore(cfg.ReadDB, cfg.WriteDB),
		traces: make(map[string]TurnTrace),
	}
}

// OAuth expõe o store OAuth para testes e diagnóstico.
func (s *Server) OAuth() *OAuthStore { return s.oauth }

func (s *Server) recordTrace(tr TurnTrace) {
	s.traceMu.Lock()
	if len(s.traces) > 200 {
		for k := range s.traces {
			delete(s.traces, k)
			if len(s.traces) <= 150 {
				break
			}
		}
	}
	s.traces[tr.TurnID] = tr
	s.traceMu.Unlock()

	if s.cfg.WriteDB != nil && tr.TurnID != "" {
		if raw, err := json.Marshal(tr); err == nil {
			createdAt := tr.CreatedAt
			if createdAt == "" {
				createdAt = time.Now().UTC().Format(time.RFC3339)
			}
			_, _ = s.cfg.WriteDB.Exec(
				`INSERT OR REPLACE INTO mcp_turn_traces (turn_id, user_id, payload_json, created_at) VALUES (?, ?, ?, ?)`,
				tr.TurnID, tr.UserID, string(raw), createdAt,
			)
			if s.traceCount.Add(1)%25 == 0 {
				cutoff := time.Now().UTC().AddDate(0, 0, -14).Format(time.RFC3339)
				_, _ = s.cfg.WriteDB.Exec(
					`DELETE FROM mcp_turn_traces WHERE created_at < ? OR turn_id NOT IN (SELECT turn_id FROM mcp_turn_traces ORDER BY created_at DESC LIMIT 500)`,
					cutoff,
				)
			}
		}
	}
}

func (s *Server) getTrace(userID, turnID string) (TurnTrace, bool) {
	s.traceMu.RLock()
	tr, ok := s.traces[turnID]
	s.traceMu.RUnlock()
	if ok && tr.UserID == userID {
		return tr, true
	}

	if s.cfg.ReadDB != nil && turnID != "" {
		var payload string
		err := s.cfg.ReadDB.QueryRow(
			`SELECT payload_json FROM mcp_turn_traces WHERE turn_id = ? AND user_id = ?`,
			turnID, userID,
		).Scan(&payload)
		if err == nil {
			var persisted TurnTrace
			if json.Unmarshal([]byte(payload), &persisted) == nil && persisted.UserID == userID {
				return persisted, true
			}
		}
	}
	return TurnTrace{}, false
}

func (s *Server) authenticateMCP(w http.ResponseWriter, r *http.Request) (*AuthTokenInfo, bool) {
	authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
	if !strings.HasPrefix(strings.ToLower(authHeader), "bearer ") {
		s.writeUnauthorized(w, r, "cabeçalho Bearer ausente")
		return nil, false
	}
	raw := strings.TrimSpace(authHeader[7:])
	tok, err := s.oauth.ValidateAccessToken(raw)
	if err != nil || tok == nil {
		s.writeUnauthorized(w, r, "token MCP inválido, expirado ou revogado")
		return nil, false
	}
	if !s.oauth.AllowRateLimit("mcp:"+tok.ID, 60) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusTooManyRequests)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "rate_limit_exceeded"})
		return nil, false
	}
	return tok, true
}

func (s *Server) writeUnauthorized(w http.ResponseWriter, r *http.Request, msg string) {
	metaURL := s.baseURL(r) + "/.well-known/oauth-protected-resource"
	w.Header().Set("WWW-Authenticate", fmt.Sprintf(`Bearer resource_metadata="%s"`, metaURL))
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusUnauthorized)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": msg})
}

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      any             `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcResponse struct {
	JSONRPC string    `json:"jsonrpc"`
	ID      any       `json:"id,omitempty"`
	Result  any       `json:"result,omitempty"`
	Error   *rpcError `json:"error,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

func (s *Server) handleMCPGet(w http.ResponseWriter, r *http.Request) {
	if _, ok := s.authenticateMCP(w, r); !ok {
		return
	}
	// Servidor Streamable HTTP stateless: retorna 405 em GET para evitar loop de reconexão
	// de clientes MCP (ex.: Antigravity) quando não há stream SSE server-initiated.
	w.Header().Set("Allow", "POST, DELETE")
	w.WriteHeader(http.StatusMethodNotAllowed)
}

func (s *Server) handleMCPDelete(w http.ResponseWriter, r *http.Request) {
	authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
	if strings.HasPrefix(strings.ToLower(authHeader), "bearer ") {
		_ = s.oauth.RevokeRawToken(strings.TrimSpace(authHeader[7:]))
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) handleMCPPost(w http.ResponseWriter, r *http.Request) {
	tok, ok := s.authenticateMCP(w, r)
	if !ok {
		return
	}
	var req rpcRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeRPCError(w, nil, -32700, "JSON inválido")
		return
	}
	if req.Method == "notifications/initialized" {
		w.WriteHeader(http.StatusAccepted)
		return
	}

	switch req.Method {
	case "initialize":
		writeRPCResult(w, req.ID, map[string]any{
			"protocolVersion": "2025-03-26",
			"capabilities": map[string]any{
				"tools":     map[string]any{"listChanged": false},
				"resources": map[string]any{"listChanged": false},
				"prompts":   map[string]any{"listChanged": false},
			},
			"serverInfo": map[string]any{"name": "vito-mcp", "version": "2.0.0"},
		})
	case "ping":
		writeRPCResult(w, req.ID, map[string]any{})
	case "tools/list":
		writeRPCResult(w, req.ID, map[string]any{"tools": s.listToolDefinitions()})
	case "tools/call":
		var params struct {
			Name      string          `json:"name"`
			Arguments json.RawMessage `json:"arguments"`
		}
		if err := json.Unmarshal(req.Params, &params); err != nil {
			writeRPCError(w, req.ID, -32602, "parâmetros de tools/call inválidos")
			return
		}
		res, isErr := s.callTool(r.Context(), tok, params.Name, params.Arguments)
		textBytes, _ := json.Marshal(res)
		writeRPCResult(w, req.ID, map[string]any{
			"content": []map[string]any{{"type": "text", "text": string(textBytes)}},
			"isError": isErr,
		})
	case "resources/list":
		writeRPCResult(w, req.ID, map[string]any{"resources": listResourceDefinitions()})
	case "resources/read":
		var params struct {
			URI string `json:"uri"`
		}
		_ = json.Unmarshal(req.Params, &params)
		content, err := s.readResource(r.Context(), tok, params.URI)
		if err != nil {
			writeRPCError(w, req.ID, -32001, err.Error())
			return
		}
		writeRPCResult(w, req.ID, map[string]any{
			"contents": []map[string]any{{"uri": params.URI, "mimeType": "application/json", "text": content}},
		})
	case "prompts/list":
		writeRPCResult(w, req.ID, map[string]any{"prompts": listPromptDefinitions()})
	case "prompts/get":
		var params struct {
			Name string `json:"name"`
		}
		_ = json.Unmarshal(req.Params, &params)
		writeRPCResult(w, req.ID, getPromptContent(params.Name))
	default:
		writeRPCError(w, req.ID, -32601, "método MCP não suportado: "+req.Method)
	}
}

func (s *Server) logMCPAction(ctx context.Context, tok *AuthTokenInfo, actionType, title, summary string) {
	if s.cfg.WriteDB == nil || tok == nil {
		return
	}
	nowStr := time.Now().UTC().Format(time.RFC3339)
	actor := "mcp:" + strings.ToLower(strings.ReplaceAll(tok.ClientName, " ", "_"))
	_, _ = s.cfg.WriteDB.ExecContext(ctx, `
		INSERT INTO autonomous_action_log (id, user_id, action_type, title, summary, source_toolkit, undo_supported, undo_payload_json, created_at)
		VALUES (?, ?, ?, ?, ?, ?, 0, '{}', ?)`,
		uuid.NewString(), tok.UserID, actionType, title, summary, actor, nowStr,
	)
}

func writeRPCResult(w http.ResponseWriter, id any, result any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(rpcResponse{JSONRPC: "2.0", ID: id, Result: result})
}

func writeRPCError(w http.ResponseWriter, id any, code int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(rpcResponse{JSONRPC: "2.0", ID: id, Error: &rpcError{Code: code, Message: msg}})
}
