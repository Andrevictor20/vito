package bootstrap

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/config"
	"github.com/andrevmp/vito/backend/internal/platform/database"
	"github.com/andrevmp/vito/backend/internal/platform/worker"
)

// initDatabaseWithMaintenance inicializa o par WriteDB/ReadDB, a fila single-writer,
// o scheduler centralizado de manutenção/retenção do SQLite e o worker de backup criptografado.
func initDatabaseWithMaintenance(cfg *config.Config) (*database.DBPair, *database.BackupManager, func()) {
	log.Printf("📦 [Vito DB] Inicializando banco SQLite em '%s'...", cfg.DBPath)
	bootstrapDatabaseIntegrity(cfg)

	dbPair, err := database.OpenPair(cfg.DBPath)
	if err != nil {
		log.Fatalf("❌ Falha crítica ao inicializar banco de dados: %v", err)
	}

	writerQueue := database.NewSingleWriterQueue(256)
	database.SetDefaultWriterQueue(writerQueue)

	maintScheduler := worker.NewScheduler(worker.ResolveMaxConcurrency())
	maintScheduler.Register(worker.JobSpec{
		Name:     "sqlite-maintain",
		Interval: 24 * time.Hour,
		Fn: func(jobCtx context.Context) {
			if mErr := database.MaintainSQLite(jobCtx, dbPair.Write); mErr != nil {
				log.Printf("⚠️ [SQLiteMaintain] erro: %v", mErr)
			}
		},
	})
	maintScheduler.Register(worker.JobSpec{
		Name:     "sqlite-retention",
		Interval: 7 * 24 * time.Hour,
		Fn: func(jobCtx context.Context) {
			rep, rErr := database.RunRetention(jobCtx, dbPair.Write, database.DefaultRetentionPolicy())
			if rErr != nil {
				log.Printf("⚠️ [SQLiteRetention] erro: %v", rErr)
			} else if rep.TotalDeleted() > 0 {
				log.Printf("🧹 [SQLiteRetention] removidas %d linhas expiradas.", rep.TotalDeleted())
			}
		},
	})
	maintScheduler.Start(context.Background())

	var bkpMgr *database.BackupManager
	if cfg.DBPath != ":memory:" && len(cfg.DataEncryptionKey) >= 16 {
		backupDir := resolveBackupDir(cfg)
		backupInterval := 6 * time.Hour
		if cfg.R2AccountID != "" && cfg.R2AccessKeyID != "" && cfg.R2SecretAccessKey != "" {
			backupInterval = 24 * time.Hour
		}
		var bkpErr error
		bkpMgr, bkpErr = database.NewBackupManager(database.BackupConfig{
			DB:         dbPair.Write,
			BackupDir:  backupDir,
			MasterKey:  cfg.DataEncryptionKey,
			MaxBackups: 7,
			Interval:   backupInterval,
		})
		if bkpErr == nil {
			r2Up := database.NewR2Uploader(database.R2UploaderConfig{
				AccountID:       cfg.R2AccountID,
				Bucket:          cfg.R2Bucket,
				AccessKeyID:     cfg.R2AccessKeyID,
				SecretAccessKey: cfg.R2SecretAccessKey,
				Prefix:          "sqlite-backups",
			})
			if r2Up.Configured() {
				bkpMgr.SetUploader(r2Up.UploadFile)
				log.Printf("☁️ [BackupWorker] Upload automático para Cloudflare R2 ativo (bucket=%s).", cfg.R2Bucket)
			}
			bkpMgr.Start()
			log.Printf("🔒 [BackupWorker] Rotina de backup criptografado AES-256-GCM ativa (%s).", backupDir)
		} else {
			log.Printf("⚠️ [BackupWorker] backup desativado: %v", bkpErr)
		}
	}
	log.Println("✅ [Vito DB] Banco SQLite e migrações aplicadas com sucesso.")

	cleanup := func() {
		if bkpMgr != nil {
			bkpMgr.Stop()
		}
		if sErr := maintScheduler.Stop(5 * time.Second); sErr != nil {
			log.Printf("⚠️ [Scheduler] erro no stop: %v", sErr)
		}
		writerQueue.Close()
		_ = dbPair.Close()
	}
	return dbPair, bkpMgr, cleanup
}

// startGracefulShutdown escuta SIGINT/SIGTERM e encerra HTTP e whatsmeow com timeout.
func startGracefulShutdown(httpServer *http.Server, onShutdown func()) <-chan error {
	shutdownErr := make(chan error, 1)
	go func() {
		sigChan := make(chan os.Signal, 1)
		signal.Notify(sigChan, syscall.SIGINT, syscall.SIGTERM)
		<-sigChan

		log.Println("🛑 [Vito Server] Recebido sinal de encerramento, finalizando graciosamente...")
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		err := httpServer.Shutdown(ctx)
		if onShutdown != nil {
			onShutdown()
		}
		shutdownErr <- err
	}()
	return shutdownErr
}
