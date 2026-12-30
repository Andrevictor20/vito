package server

import (
	"database/sql"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	chimiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"

	"github.com/andrevmp/vito/backend/internal/ai/sandbox"
	"github.com/andrevmp/vito/backend/internal/calendar"
	"github.com/andrevmp/vito/backend/internal/calendar/booking"
	"github.com/andrevmp/vito/backend/internal/calendar/meeting"
	"github.com/andrevmp/vito/backend/internal/calendar/p2p"
	calsync "github.com/andrevmp/vito/backend/internal/calendar/sync"
	"github.com/andrevmp/vito/backend/internal/finance"
	"github.com/andrevmp/vito/backend/internal/handler"
	"github.com/andrevmp/vito/backend/internal/handler/middleware"
	"github.com/andrevmp/vito/backend/internal/integrations/composio"
	"github.com/andrevmp/vito/backend/internal/integrations/gmail"
	"github.com/andrevmp/vito/backend/internal/integrations/gworkspace"
	"github.com/andrevmp/vito/backend/internal/integrations/telegram"
	"github.com/andrevmp/vito/backend/internal/integrations/vault"
	"github.com/andrevmp/vito/backend/internal/routines"
	"github.com/andrevmp/vito/backend/internal/service"
	"github.com/andrevmp/vito/backend/internal/tasks"
	"github.com/andrevmp/vito/backend/internal/whatsapp"
	waauth "github.com/andrevmp/vito/backend/internal/whatsapp/auth"
)

// Server encapsula o roteador Chi e dependências HTTP do Vito.
type Server struct {
	router *chi.Mux
	cfg    Config
}

// Config contém as dependências necessárias para inicializar o Server.
type Config struct {
	// Environment espelha APP_ENV (development/production) para o fail-closed do CORS.
	Environment             string
	AuthHandler             *handler.AuthHandler
	AvatarHandler           *handler.AvatarHandler
	GoogleAuthHandler       *handler.GoogleAuthHandler
	CalHandler              *calendar.CalendarHandler
	TodoHandler             *tasks.TodoHandler
	AstStreamHandler        *handler.AssistantStreamHandler
	MemoryHandler           *handler.MemoryHandler
	NotifHandler            *handler.NotificationHandler
	NotifInboxHandler       *handler.NotificationsInboxHandler
	StoreComplianceHandler  *handler.StoreComplianceHandler
	SyncHandler             *calsync.CalendarSyncHandler
	BotHandler              *routines.BotHandler
	BriefingHandler         *handler.BriefingHandler
	AISettingsHandler       *handler.AISettingsHandler
	AIProviderHandler       *handler.AIProviderHandler
	PendingHandler          *tasks.PendingHandler
	BookingHandler          *booking.BookingHandler
	MeetingHandler          *meeting.MeetingHandler
	P2PHandler              *p2p.P2PMeetingHandler
	ChatHandler             *handler.ChatHandler
	UIBlocksHandler         *handler.UIBlocksHandler
	PlansOverviewHandler    http.HandlerFunc
	RegisterRecurringRoutes       func(chi.Router)
	RegisterProactiveRoutes       func(chi.Router)
	RegisterCollabPublicRoutes    func(chi.Router)
	RegisterCollabProtectedRoutes func(chi.Router)
	RegisterMCPPublicRoutes       func(chi.Router)
	RegisterMCPProtectedRoutes    func(chi.Router)
	TurnsHandler            *handler.TurnsHandler
	WhatsAppHandler         *whatsapp.WhatsAppHandler
	GmailHandler            *gmail.GmailHandler
	WorkspaceHandler        *gworkspace.WorkspaceHandler
	VaultHandler            *vault.IntegrationsVaultHandler
	ComposioHandler         *composio.Handler
	ArtifactHandler         *sandbox.ArtifactHandler
	TelegramHandler         *telegram.TelegramWebhookHandler
	WhatsAppAuthHandler     *waauth.WhatsAppAuthHandler
	VoiceHandler            *handler.VoiceStreamHandler
	VoiceTTSHandler         *handler.VoiceTTSHandler
	FinanceHandler          *finance.FinanceHandler
	FinanceLimitHandler     *finance.FinanceLimitHandler
	FinanceAnalyticsHandler *finance.FinanceAnalyticsHandler
	PluggyWebhookHandler    *finance.PluggyWebhookHandler
	AuthSvc                 *service.AuthService
	// AllowedOrigins restringe o CORS (SEC-03). Vazio = ["*"] apenas fora
	// de produção (dev/testes); em produção, vazio nega origens (fail-closed).
	AllowedOrigins []string
	// DBPath, ReadDB e WriteDB alimentam o endpoint protegido /admin/runtime-health.
	DBPath  string
	ReadDB  *sql.DB
	WriteDB *sql.DB
}

// New instancia o servidor com o roteador Chi, middlewares e rotas registrados.
func New(cfg ...Config) *Server {
	s := &Server{router: chi.NewRouter()}
	if len(cfg) > 0 {
		s.cfg = cfg[0]
	}
	s.setupMiddlewares()
	s.registerRoutes()
	return s
}

// Router retorna o handler HTTP principal.
func (s *Server) Router() http.Handler {
	return s.router
}

func (s *Server) setupMiddlewares() {
	s.router.Use(chimiddleware.RequestID)
	s.router.Use(chimiddleware.RealIP)
	s.router.Use(chimiddleware.Logger)
	s.router.Use(chimiddleware.Recoverer)
	s.router.Use(chimiddleware.Compress(5, "application/json", "text/plain", "text/html", "text/css", "application/javascript"))
	s.router.Use(restTimeoutExceptStreams(90 * time.Second))
	s.router.Use(middleware.SecurityHeadersMiddleware)
	s.router.Use(middleware.BodyLimitMiddleware)

	// CORS restrito por ambiente (SEC-03): fail-closed em produção sem origens configuradas.
	origins := s.cfg.AllowedOrigins
	if len(origins) == 0 && !strings.EqualFold(s.cfg.Environment, "production") {
		origins = []string{"*"}
	}
	if len(origins) == 0 {
		return
	}
	s.router.Use(cors.Handler(cors.Options{
		AllowedOrigins:   origins,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-CSRF-Token", "X-Session-ID"},
		ExposedHeaders:   []string{"Link"},
		AllowCredentials: false,
		MaxAge:           300,
	}))
}

func restTimeoutExceptStreams(timeout time.Duration) func(http.Handler) http.Handler {
	timeoutMW := chimiddleware.Timeout(timeout)
	return func(next http.Handler) http.Handler {
		wrapped := timeoutMW(next)
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			accept := strings.ToLower(r.Header.Get("Accept"))
			if strings.Contains(accept, "text/event-stream") ||
				strings.Contains(r.URL.Path, "/stream") ||
				strings.Contains(r.URL.Path, "/events") ||
				strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
				next.ServeHTTP(w, r)
				return
			}
			wrapped.ServeHTTP(w, r)
		})
	}
}

func (s *Server) registerRoutes() {
	c := s.cfg

	s.router.Get("/", s.handleHomePage)
	s.router.Get("/healthz", s.handleHealthCheck)
	s.router.Get("/privacy", s.handlePrivacyPolicy)
	s.router.Get("/terms", s.handleTermsOfService)
	s.router.Get("/.well-known/assetlinks.json", s.handleAssetLinks)
	s.router.Get("/.well-known/apple-app-site-association", s.handleAppleAppSiteAssociation)
	s.router.Get("/apple-app-site-association", s.handleAppleAppSiteAssociation)

	if c.VoiceHandler != nil {
		s.router.Group(func(vr chi.Router) {
			if c.AuthSvc != nil {
				vr.Use(middleware.AuthMiddleware(c.AuthSvc))
			}
			vr.Handle("/v1/voice/stream", c.VoiceHandler.Handler())
			vr.Handle("/api/v1/voice/stream", c.VoiceHandler.Handler())
		})
	}

	bookingLimiter := middleware.NewRateLimiter(60, 1*time.Minute)
	if c.BookingHandler != nil {
		s.router.Group(func(pub chi.Router) {
			pub.Use(bookingLimiter)
			c.BookingHandler.RegisterPublicRoutes(pub)
		})
	}
	if c.ArtifactHandler != nil {
		c.ArtifactHandler.RegisterPublicRoutes(s.router)
	}
	if c.RegisterCollabPublicRoutes != nil {
		c.RegisterCollabPublicRoutes(s.router)
	}
	if c.RegisterMCPPublicRoutes != nil {
		c.RegisterMCPPublicRoutes(s.router)
	}

	meetingLimiter := middleware.NewRateLimiter(60, 1*time.Minute)
	if c.MeetingHandler != nil || c.P2PHandler != nil {
		s.router.Group(func(pub chi.Router) {
			pub.Use(meetingLimiter)
			c.MeetingHandler.RegisterPublicRoutes(pub)
			c.P2PHandler.RegisterPublicRoutes(pub)
		})
	}

	authLimiter := middleware.NewRateLimiter(10, 1*time.Minute)
	aiLimiter := middleware.NewRateLimiter(30, 1*time.Minute)
	apiLimiter := middleware.NewRateLimiter(120, 1*time.Minute)

	s.router.Route("/api/v1", func(apiRouter chi.Router) {
		apiRouter.Group(func(r chi.Router) {
			r.Use(apiLimiter)

			if c.AuthHandler != nil || c.WhatsAppAuthHandler != nil {
				r.Group(func(ar chi.Router) {
					ar.Use(authLimiter)
					c.AuthHandler.RegisterPublicRoutes(ar)
					c.WhatsAppAuthHandler.RegisterPublicRoutes(ar)
				})
			}
			c.GoogleAuthHandler.RegisterRoutes(r)
			c.AvatarHandler.RegisterPublicRoutes(r)
			c.P2PHandler.RegisterContactsRoutes(r)
			if c.TelegramHandler != nil {
				c.TelegramHandler.RegisterPublicRoutes(r)
			}
			if c.ComposioHandler != nil {
				c.ComposioHandler.RegisterPublicRoutes(r)
			}
			if c.PluggyWebhookHandler != nil {
				r.Post("/webhooks/pluggy", c.PluggyWebhookHandler.HandleWebhook)
			}
			c.StoreComplianceHandler.RegisterPublicRoutes(r)

			if c.AuthSvc != nil {
				r.Group(func(protected chi.Router) {
					protected.Use(middleware.AuthMiddleware(c.AuthSvc))

					c.AuthHandler.RegisterProtectedRoutes(protected)
					c.AvatarHandler.RegisterProtectedRoutes(protected)
					c.CalHandler.RegisterRoutes(protected)
					c.TodoHandler.RegisterRoutes(protected)
					if c.AstStreamHandler != nil {
						protected.Group(func(air chi.Router) {
							air.Use(aiLimiter)
							c.AstStreamHandler.RegisterRoutes(air)
						})
					}
					c.MemoryHandler.RegisterRoutes(protected)
					c.VoiceTTSHandler.RegisterRoutes(protected)
					c.SyncHandler.RegisterRoutes(protected)
					c.WhatsAppHandler.RegisterRoutes(protected)
					if c.GmailHandler != nil {
						c.GmailHandler.RegisterRoutes(protected)
					}
					if c.WorkspaceHandler != nil {
						c.WorkspaceHandler.RegisterRoutes(protected)
					}
					if c.VaultHandler != nil {
						c.VaultHandler.RegisterRoutes(protected)
					}
					if c.ComposioHandler != nil {
						c.ComposioHandler.RegisterProtectedRoutes(protected)
					}
					if c.ArtifactHandler != nil {
						c.ArtifactHandler.RegisterProtectedRoutes(protected)
					}
					if c.TelegramHandler != nil {
						c.TelegramHandler.RegisterProtectedRoutes(protected)
					}
					c.BriefingHandler.RegisterRoutes(protected)
					c.AISettingsHandler.RegisterRoutes(protected)
					c.PendingHandler.RegisterRoutes(protected)
					c.BookingHandler.RegisterRoutes(protected)
					c.MeetingHandler.RegisterRoutes(protected)
					c.WhatsAppAuthHandler.RegisterProtectedRoutes(protected)
					c.P2PHandler.RegisterRoutes(protected)
					c.ChatHandler.RegisterRoutes(protected)
					if c.UIBlocksHandler != nil {
						protected.Get("/home/attention", c.UIBlocksHandler.HomeAttention)
						protected.Post("/blocks/{block_id}/action", c.UIBlocksHandler.Action)
					}
					if c.PlansOverviewHandler != nil {
						protected.Get("/plans/overview", c.PlansOverviewHandler)
					}
					if c.RegisterRecurringRoutes != nil {
						c.RegisterRecurringRoutes(protected)
					}
					if c.RegisterProactiveRoutes != nil {
						c.RegisterProactiveRoutes(protected)
					}
					if c.RegisterCollabProtectedRoutes != nil {
						c.RegisterCollabProtectedRoutes(protected)
					}
					if c.RegisterMCPProtectedRoutes != nil {
						c.RegisterMCPProtectedRoutes(protected)
					}
					if c.TurnsHandler != nil {
						protected.Get("/chat/turns/{turn_id}/stream", c.TurnsHandler.Stream)
						protected.Post("/chat/turns/{turn_id}/cancel", c.TurnsHandler.Cancel)
					}
					finance.RegisterRoutes(protected, c.FinanceHandler, c.FinanceLimitHandler, c.FinanceAnalyticsHandler)
					if c.PluggyWebhookHandler != nil {
						protected.Get("/finance/webhook-config", c.PluggyWebhookHandler.GetWebhookConfig)
						protected.Put("/finance/webhook-config", c.PluggyWebhookHandler.UpdateWebhookConfig)
						protected.Post("/finance/webhook-config/rotate", c.PluggyWebhookHandler.RotateWebhookSecret)
						protected.Post("/finance/webhook-config/test", c.PluggyWebhookHandler.TestWebhook)
					}
					c.BotHandler.RegisterRoutes(protected)
					c.AIProviderHandler.RegisterRoutes(protected)
					handler.RegisterNotificationRoutes(protected, c.NotifHandler, c.NotifInboxHandler)
					c.StoreComplianceHandler.RegisterRoutes(protected)
					protected.Get("/admin/runtime-health", s.handleRuntimeHealth)
				})
			}
		})
	})
}
