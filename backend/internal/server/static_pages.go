package server

import (
	"encoding/json"
	"net/http"
)

func (s *Server) handleHealthCheck(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)

	_ = json.NewEncoder(w).Encode(map[string]string{
		"status":  "ok",
		"service": "vito-backend",
		"version": "v0.1.3",
		"router":  "chi/v5",
	})
}

const vitoPageStyle = `<style>
  :root { --bg: #FAFAFA; --surf: #FFFFFF; --ink: #111111; --muted: #595959; --hair: rgba(17,17,17,0.08); --acc: #0B7A53; }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #0A0A0A; --surf: #141414; --ink: #F5F5F5; --muted: #A1A1AA; --hair: rgba(255,255,255,0.09); --acc: #10B981; }
  }
  html[data-theme="graphite"] { --bg: #212121; --surf: #2F2F2F; --ink: #ECECEC; --muted: #B4B4B4; --hair: rgba(255,255,255,0.09); --acc: #2DD17F; }
  body { font-family: 'Inter', 'Geist', system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); max-width: 680px; margin: 40px auto; padding: 24px; line-height: 1.6; }
  main { background: var(--surf); border: 0; border-radius: 20px; padding: 28px; }
  h1, h2 { letter-spacing: -0.02em; }
  p { color: var(--muted); }
  strong { color: var(--ink); }
  a { color: var(--acc); text-decoration: none; font-weight: 500; }
</style><script>(function(){var p=new URLSearchParams(location.search).get('theme');var t=p||localStorage.getItem('vito_web_theme');if(t==='graphite')document.documentElement.dataset.theme='graphite';})();</script>`

func (s *Server) handleHomePage(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>Vito assistant</title>
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="google-site-verification" content="PuSMriy69YLNFxqoXeHisikpyCA0Iw9XEKAvPY55vXM" />
  ` + vitoPageStyle + `
</head>
<body>
  <main>
    <h1>Vito assistant</h1>
    <p>Secretário Executivo com Inteligência Artificial Pessoal e Familiar self-hosted.</p>
    <p><a href="/privacy">Política de Privacidade</a> · <a href="/terms">Termos de Uso</a></p>
  </main>
</body>
</html>`))
}

func (s *Server) handlePrivacyPolicy(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(`<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>Política de Privacidade — Vito assistant</title><meta name="viewport" content="width=device-width, initial-scale=1">` + vitoPageStyle + `</head>
<body>
  <main>
    <h1>Política de Privacidade do Vito assistant</h1>
    <p><strong>Última atualização:</strong> Dezembro de 2026</p>
    <p>O <strong>Vito assistant</strong> é um assistente executivo pessoal e familiar projetado sob o princípio de <strong>privacidade total (Zero-Trust) e hospedagem própria (Self-Hosted)</strong>.</p>
    <h2>1. Coleta e Uso de Dados</h2>
    <p>O aplicativo conecta-se à sua conta Google para autenticação de identidade (Single Sign-On) e sincronização bidirecional de eventos no Google Calendar.</p>
    <h2>2. Armazenamento e Criptografia</h2>
    <p>Todos os tokens de autenticação do Google Calendar e dados de agenda são criptografados em repouso com o padrão militar <strong>AES-256-GCM</strong> e armazenados exclusivamente no seu próprio servidor local/privado.</p>
    <h2>3. Não Compartilhamento</h2>
    <p>Seus dados nunca são vendidos, compartilhados ou transferidos para terceiros nem usados para treinamento de modelos de inteligência artificial de forma não autorizada.</p>
    <h2>4. Exclusão de Dados</h2>
    <p>Você pode revogar o acesso a qualquer momento através do aplicativo na opção "Desconectar Google Calendar" ou pela página de permissões da sua Conta Google.</p>
    <p><a href="/">← Voltar à Página Inicial</a></p>
  </main>
</body>
</html>`))
}

func (s *Server) handleTermsOfService(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(`<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>Termos de Serviço — Vito assistant</title><meta name="viewport" content="width=device-width, initial-scale=1">` + vitoPageStyle + `</head>
<body>
  <main>
    <h1>Termos de Serviço do Vito assistant</h1>
    <p><strong>Última atualização:</strong> Dezembro de 2026</p>
    <p>Ao utilizar o Vito assistant, você concorda com o uso da ferramenta para fins de gestão de compromissos, lembretes e tarefas pessoais.</p>
    <h2>Uso do Serviço</h2>
    <p>O serviço é fornecido no modelo self-hosted para gestão pessoal e familiar de compromissos.</p>
    <p><a href="/">← Voltar à Página Inicial</a></p>
  </main>
</body>
</html>`))
}
