package bootstrap

import (
	"log/slog"
	"net/http"
	_ "net/http/pprof"
	"os"
)

// startOptionalPprof ativa net/http/pprof APENAS em loopback (127.0.0.1:6060)
// quando VITO_ENABLE_PPROF=1 (desligado por padrão em produção).
func startOptionalPprof() {
	if os.Getenv("VITO_ENABLE_PPROF") != "1" {
		return
	}
	go func() {
		slog.Info("pprof habilitado em loopback", "addr", "127.0.0.1:6060")
		if err := http.ListenAndServe("127.0.0.1:6060", nil); err != nil {
			slog.Warn("pprof encerrado", "error", err)
		}
	}()
}
