package composio

import (
	"strings"
)

// CuratedToolkit representa um aplicativo curado exposto pelo Vito via Composio.
type CuratedToolkit struct {
	Slug         string `json:"slug"`
	DisplayName  string `json:"display_name"`
	Category     string `json:"category"`
	Description  string `json:"description"`
	AuthConfigID string `json:"auth_config_id"`
	AuthType     string `json:"auth_type"` // "oauth2" | "oauth1" | "dcr_oauth"
}

// CuratedCategories define a ordem das 5 macro-categorias do Composio (somadas a "Essenciais" no app = 6 grupos).
var CuratedCategories = []string{
	"Reuniões & Agenda",
	"Projetos & Tarefas",
	"Arquivos & Nuvem",
	"Comunicação & Social",
	"Design, Vendas & Dev",
}

// CuratedCatalog contém os 42 toolkits habilitados no projeto Composio do Vito (sem Instant Tools).
var CuratedCatalog = []CuratedToolkit{
	// Reuniões & Transcrição (2)
	{Slug: "fathom", DisplayName: "Fathom", Category: "Reuniões & Agenda", Description: "Gravações, resumos e transcrições de reuniões com alertas automáticos.", AuthConfigID: "ac_pUFUolTZdEhh", AuthType: "oauth2"},
	{Slug: "circleback_mcp", DisplayName: "Circleback", Category: "Reuniões & Agenda", Description: "Notas e transcrições de reuniões online e presenciais sem bot.", AuthConfigID: "ac_HMMQaLfiYrsK", AuthType: "dcr_oauth"},

	// Agendamento & Vídeo (6)
	{Slug: "googlecalendar", DisplayName: "Google Agenda", Category: "Reuniões & Agenda", Description: "Eventos, convites e horários livres da sua agenda Google.", AuthConfigID: "ac_wdqjeGJUEe0-", AuthType: "oauth2"},
	{Slug: "calendly", DisplayName: "Calendly", Category: "Reuniões & Agenda", Description: "Links de agendamento, convites e eventos marcados.", AuthConfigID: "ac_zmJF_RLYKeW0", AuthType: "oauth2"},
	{Slug: "cal", DisplayName: "Cal.com", Category: "Reuniões & Agenda", Description: "Disponibilidade, tipos de evento e reservas.", AuthConfigID: "ac_7y1qRwem1sL4", AuthType: "oauth2"},
	{Slug: "zoom", DisplayName: "Zoom", Category: "Reuniões & Agenda", Description: "Reuniões, gravações e transcrições na nuvem.", AuthConfigID: "ac_El6SI0x2j-3R", AuthType: "oauth2"},
	{Slug: "microsoft_teams", DisplayName: "Microsoft Teams", Category: "Reuniões & Agenda", Description: "Canais, chats, reuniões e transcrições corporativas.", AuthConfigID: "ac_Uj8CDLZdhWGC", AuthType: "oauth2"},
	{Slug: "googlemeet", DisplayName: "Google Meet", Category: "Reuniões & Agenda", Description: "Salas, participantes e transcrições nativas do Meet.", AuthConfigID: "ac_dN5kktBH34Du", AuthType: "oauth2"},

	// Comunicação (2)
	{Slug: "gmail", DisplayName: "Gmail", Category: "Comunicação & Social", Description: "E-mails, rascunhos, buscas e múltiplas contas Google.", AuthConfigID: "ac_NYWafBPhrLPp", AuthType: "oauth2"},
	{Slug: "slack", DisplayName: "Slack", Category: "Comunicação & Social", Description: "Canais, mensagens diretas e menções da equipe.", AuthConfigID: "ac_XFLPA391SOSR", AuthType: "oauth2"},
	{Slug: "outlook", DisplayName: "Microsoft Outlook", Category: "Comunicação & Social", Description: "E-mails e agenda corporativa Microsoft 365.", AuthConfigID: "ac_KqqCUSzKcXrO", AuthType: "oauth2"},

	// Documentos & Arquivos (7)
	{Slug: "googledrive", DisplayName: "Google Drive", Category: "Arquivos & Nuvem", Description: "Pastas, arquivos e compartilhamentos na nuvem.", AuthConfigID: "ac_8J94CM0ie4wI", AuthType: "oauth2"},
	{Slug: "googledocs", DisplayName: "Google Docs", Category: "Arquivos & Nuvem", Description: "Leitura e criação de documentos e atas.", AuthConfigID: "ac_KduJAez_DMJd", AuthType: "oauth2"},
	{Slug: "googlesheets", DisplayName: "Google Sheets", Category: "Arquivos & Nuvem", Description: "Planilhas, tabelas e lançamentos automáticos.", AuthConfigID: "ac_IMU4y8a6NOqk", AuthType: "oauth2"},
	{Slug: "googleslides", DisplayName: "Google Slides", Category: "Arquivos & Nuvem", Description: "Apresentações, slides, templates e exportações.", AuthConfigID: "ac_P0364ISrK8uq", AuthType: "oauth2"},
	{Slug: "one_drive", DisplayName: "OneDrive", Category: "Arquivos & Nuvem", Description: "Arquivos e pastas sincronizados na Microsoft.", AuthConfigID: "ac_SCI-R7jXqmB2", AuthType: "oauth2"},
	{Slug: "dropbox", DisplayName: "Dropbox", Category: "Arquivos & Nuvem", Description: "Armazenamento e busca de arquivos na nuvem.", AuthConfigID: "ac_9jahQVrbJuvO", AuthType: "oauth2"},
	{Slug: "googlephotos", DisplayName: "Google Photos", Category: "Arquivos & Nuvem", Description: "Busca e consulta de álbuns e fotos pessoais.", AuthConfigID: "ac_bF-0LV6mq89q", AuthType: "oauth2"},

	// Projetos & Tarefas (10)
	{Slug: "notion", DisplayName: "Notion", Category: "Projetos & Tarefas", Description: "Páginas, bases de conhecimento e atas de reunião.", AuthConfigID: "ac_wvubUJqO-Ca8", AuthType: "oauth2"},
	{Slug: "linear", DisplayName: "Linear", Category: "Projetos & Tarefas", Description: "Issues, ciclos e projetos de produto.", AuthConfigID: "ac_yvrPQX9sl7NW", AuthType: "oauth2"},
	{Slug: "trello", DisplayName: "Trello", Category: "Projetos & Tarefas", Description: "Quadros, listas e cartões organizados.", AuthConfigID: "ac_grELC93PBvhI", AuthType: "oauth1"},
	{Slug: "todoist", DisplayName: "Todoist", Category: "Projetos & Tarefas", Description: "Tarefas pessoais, listas e prazos do dia a dia.", AuthConfigID: "ac_Hj61EkOkvsUk", AuthType: "oauth2"},
	{Slug: "clickup", DisplayName: "ClickUp", Category: "Projetos & Tarefas", Description: "Espaços, listas, tarefas e metas da equipe.", AuthConfigID: "ac_8XPulGKX-g8D", AuthType: "oauth2"},
	{Slug: "asana", DisplayName: "Asana", Category: "Projetos & Tarefas", Description: "Projetos, subtarefas e acompanhamento de entregas.", AuthConfigID: "ac_XWeqVtKfghE1", AuthType: "oauth2"},
	{Slug: "jira", DisplayName: "Jira", Category: "Projetos & Tarefas", Description: "Backlog, sprints e tickets técnicos.", AuthConfigID: "ac_DBic7Rt97Jgv", AuthType: "oauth2"},
	{Slug: "monday", DisplayName: "Monday", Category: "Projetos & Tarefas", Description: "Quadros operacionais e fluxos de trabalho.", AuthConfigID: "ac_iLYN66VcOOvM", AuthType: "oauth2"},
	{Slug: "airtable", DisplayName: "Airtable", Category: "Projetos & Tarefas", Description: "Bases relacionais e automações de dados.", AuthConfigID: "ac_qLOAqqGu0eYc", AuthType: "oauth2"},
	{Slug: "googletasks", DisplayName: "Google Tasks", Category: "Projetos & Tarefas", Description: "Listas de tarefas sincronizadas com o Google.", AuthConfigID: "ac_tuRKYewsHHdU", AuthType: "oauth2"},

	// Design & Criação (3)
	{Slug: "canva", DisplayName: "Canva", Category: "Design, Vendas & Dev", Description: "Designs, apresentações e artes rápidas.", AuthConfigID: "ac_-stK6X4HToIQ", AuthType: "oauth2"},
	{Slug: "figma", DisplayName: "Figma", Category: "Design, Vendas & Dev", Description: "Arquivos de design, componentes e comentários.", AuthConfigID: "ac_PZRfgU0HMThP", AuthType: "oauth2"},
	{Slug: "miro", DisplayName: "Miro", Category: "Design, Vendas & Dev", Description: "Quadros colaborativos e mapas visuais.", AuthConfigID: "ac_M6pSBSXNx6CC", AuthType: "oauth2"},

	// Conteúdo & Comunidade (4)
	{Slug: "youtube", DisplayName: "YouTube", Category: "Comunicação & Social", Description: "Playlists, inscrições, busca e vídeos.", AuthConfigID: "ac_6OYiLhqLKB7r", AuthType: "oauth2"},
	{Slug: "linkedin", DisplayName: "LinkedIn", Category: "Comunicação & Social", Description: "Perfil, publicações e networking profissional.", AuthConfigID: "ac_2FdPfLytaNr4", AuthType: "oauth2"},
	{Slug: "discord", DisplayName: "Discord", Category: "Comunicação & Social", Description: "Servidores, canais e mensagens da comunidade.", AuthConfigID: "ac_6uFSPW2lWttH", AuthType: "oauth2"},
	{Slug: "reddit", DisplayName: "Reddit", Category: "Comunicação & Social", Description: "Monitoramento de subreddits e publicações.", AuthConfigID: "ac_1siw5SIU7KYH", AuthType: "oauth2"},

	// Vendas & CRM (3)
	{Slug: "hubspot", DisplayName: "HubSpot", Category: "Design, Vendas & Dev", Description: "Contatos, negócios e histórico comercial.", AuthConfigID: "ac_jzbVRFMHovfh", AuthType: "oauth2"},
	{Slug: "pipedrive", DisplayName: "Pipedrive", Category: "Design, Vendas & Dev", Description: "Funil de vendas, leads e atividades.", AuthConfigID: "ac_3wrYmDkV63YU", AuthType: "oauth2"},
	{Slug: "attio", DisplayName: "Attio", Category: "Design, Vendas & Dev", Description: "CRM flexível de contatos, empresas e notas.", AuthConfigID: "ac_wTu-_NbVGIyt", AuthType: "oauth2"},

	// Pagamentos & Dev (5)
	{Slug: "github", DisplayName: "GitHub", Category: "Design, Vendas & Dev", Description: "Repositórios, issues, pull requests e GitHub Pages.", AuthConfigID: "ac_KL63kxhzxARl", AuthType: "oauth2"},
	{Slug: "gitlab", DisplayName: "GitLab", Category: "Design, Vendas & Dev", Description: "Projetos, merge requests e pipelines CI/CD.", AuthConfigID: "ac_q-aP7ujectGd", AuthType: "oauth2"},
	{Slug: "supabase", DisplayName: "Supabase", Category: "Design, Vendas & Dev", Description: "Projetos, bancos Postgres e funções.", AuthConfigID: "ac_3sLgp_vSMtSD", AuthType: "oauth2"},
	{Slug: "sentry", DisplayName: "Sentry", Category: "Design, Vendas & Dev", Description: "Alertas e monitoramento de erros em produção.", AuthConfigID: "ac_ZTy5ndEz5r_O", AuthType: "oauth2"},
	{Slug: "stripe", DisplayName: "Stripe", Category: "Design, Vendas & Dev", Description: "Cobranças, clientes, assinaturas e vendas.", AuthConfigID: "ac_kUHqjmDU9OB3", AuthType: "oauth2"},
}

var curatedBySlug = func() map[string]CuratedToolkit {
	m := make(map[string]CuratedToolkit, len(CuratedCatalog))
	for _, tk := range CuratedCatalog {
		m[strings.ToLower(tk.Slug)] = tk
	}
	return m
}()

// FindCuratedToolkit localiza um toolkit na allowlist curada (case-insensitive).
func FindCuratedToolkit(slug string) (CuratedToolkit, bool) {
	tk, ok := curatedBySlug[strings.ToLower(strings.TrimSpace(slug))]
	return tk, ok
}

// CuratedSlugs retorna todos os slugs da allowlist curada.
func CuratedSlugs() []string {
	out := make([]string, 0, len(CuratedCatalog))
	for _, tk := range CuratedCatalog {
		out = append(out, tk.Slug)
	}
	return out
}
