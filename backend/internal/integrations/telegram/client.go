package telegram

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"github.com/andrevmp/vito/backend/internal/platform/httpx"
	"io"
	"net/http"
	"strings"
	"time"
)

const defaultTelegramAPIBase = "https://api.telegram.org"

// BotAPIClient implementa chamadas leves à Telegram Bot API oficial via net/http.
type BotAPIClient struct {
	baseURL    string
	httpClient *http.Client
}

// NewBotAPIClient cria o cliente HTTP da Telegram Bot API.
func NewBotAPIClient(baseURL string, client *http.Client) *BotAPIClient {
	if strings.TrimSpace(baseURL) == "" {
		baseURL = defaultTelegramAPIBase
	}
	if client == nil {
		client = httpx.ClientWithTimeout(35 * time.Second)
	}
	return &BotAPIClient{
		baseURL:    strings.TrimRight(baseURL, "/"),
		httpClient: client,
	}
}

// SendMessage envia uma mensagem de texto (opcionalmente formatada em Markdown).
func (c *BotAPIClient) SendMessage(ctx context.Context, token, chatID, text, parseMode string) error {
	payload := map[string]any{
		"chat_id": chatID,
		"text":    text,
	}
	if parseMode != "" {
		payload["parse_mode"] = parseMode
	}
	return c.postJSON(ctx, token, "sendMessage", payload, nil)
}

// GetFile resolve o file_path de um arquivo/nota de voz no servidor do Telegram.
func (c *BotAPIClient) GetFile(ctx context.Context, token, fileID string) (*TelegramFile, error) {
	var file TelegramFile
	if err := c.postJSON(ctx, token, "getFile", map[string]any{"file_id": fileID}, &file); err != nil {
		return nil, err
	}
	if file.FilePath == "" {
		return nil, fmt.Errorf("telegram getFile retornou file_path vazio")
	}
	return &file, nil
}

// DownloadFile baixa o stream bruto do arquivo (ex.: OGG/Opus sem transcodificação).
func (c *BotAPIClient) DownloadFile(ctx context.Context, token, filePath string) (io.ReadCloser, error) {
	url := fmt.Sprintf("%s/file/bot%s/%s", c.baseURL, token, strings.TrimLeft(filePath, "/"))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 400 {
		_ = resp.Body.Close()
		return nil, fmt.Errorf("falha ao baixar arquivo do Telegram (HTTP %d)", resp.StatusCode)
	}
	return resp.Body, nil
}

// GetUpdates executa Long Polling para desenvolvimento local.
func (c *BotAPIClient) GetUpdates(ctx context.Context, token string, offset int64, timeoutSec int) ([]TelegramUpdate, error) {
	var updates []TelegramUpdate
	err := c.postJSON(ctx, token, "getUpdates", map[string]any{
		"offset":  offset,
		"timeout": timeoutSec,
	}, &updates)
	return updates, err
}

// SetWebhook registra a URL HTTPS do webhook oficial do bot.
func (c *BotAPIClient) SetWebhook(ctx context.Context, token, webhookURL, secretToken string) error {
	payload := map[string]any{
		"url": webhookURL,
	}
	if secretToken != "" {
		payload["secret_token"] = secretToken
	}
	return c.postJSON(ctx, token, "setWebhook", payload, nil)
}

// GetMe valida o bot_token e retorna informações básicas do bot.
func (c *BotAPIClient) GetMe(ctx context.Context, token string) (*TelegramBotInfo, error) {
	var info TelegramBotInfo
	if err := c.postJSON(ctx, token, "getMe", map[string]any{}, &info); err != nil {
		return nil, err
	}
	return &info, nil
}

// GetWebhookInfo consulta o estado atual do webhook registrado no Telegram.
func (c *BotAPIClient) GetWebhookInfo(ctx context.Context, token string) (*TelegramWebhookInfo, error) {
	var info TelegramWebhookInfo
	if err := c.postJSON(ctx, token, "getWebhookInfo", map[string]any{}, &info); err != nil {
		return nil, err
	}
	return &info, nil
}

// DeleteWebhook remove o webhook registrado na Telegram Bot API.
func (c *BotAPIClient) DeleteWebhook(ctx context.Context, token string) error {
	return c.postJSON(ctx, token, "deleteWebhook", map[string]any{"drop_pending_updates": false}, nil)
}

func (c *BotAPIClient) postJSON(ctx context.Context, token, method string, body any, out any) error {
	encoded, err := json.Marshal(body)
	if err != nil {
		return err
	}
	url := fmt.Sprintf("%s/bot%s/%s", c.baseURL, token, method)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(encoded))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return err
	}
	if resp.StatusCode >= 400 {
		return fmt.Errorf("telegram %s retornou HTTP %d: %s", method, resp.StatusCode, strings.TrimSpace(string(raw)))
	}
	var env struct {
		OK          bool            `json:"ok"`
		Description string          `json:"description,omitempty"`
		Result      json.RawMessage `json:"result,omitempty"`
	}
	if err := json.Unmarshal(raw, &env); err != nil {
		return fmt.Errorf("resposta inválida do Telegram (%s): %w", method, err)
	}
	if !env.OK {
		return fmt.Errorf("erro Telegram (%s): %s", method, env.Description)
	}
	if out != nil && len(env.Result) > 0 {
		return json.Unmarshal(env.Result, out)
	}
	return nil
}
