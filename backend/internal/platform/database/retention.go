package database

import (
	"context"
	"database/sql"
	"fmt"
	"time"
)

// RetentionPolicy define a política de TTL para tabelas append-only no SQLite
// visando preservar espaço em disco/SD e cache de páginas no Raspberry Pi.
type RetentionPolicy struct {
	TriggerLogsDays       int
	AITracesDays          int
	AttentionLogsDays     int
	ReadNotificationsDays int
	ExpiredOTPsDays       int
	// ConversationTurnsDays fica 0 (desligado) por padrão para não apagar histórico
	// de conversas do usuário sem configuração explícita.
	ConversationTurnsDays int
	RunCheckpointTruncate bool
	RunIncrementalVacuum  bool
}

// DefaultRetentionPolicy retorna janelas seguras para produção no Pi.
func DefaultRetentionPolicy() RetentionPolicy {
	return RetentionPolicy{
		TriggerLogsDays:       30,
		AITracesDays:          30,
		AttentionLogsDays:     60,
		ReadNotificationsDays: 30,
		ExpiredOTPsDays:       1,
		ConversationTurnsDays: 0,
		RunCheckpointTruncate: true,
		RunIncrementalVacuum:  true,
	}
}

// RetentionReport detalha a quantidade de linhas removidas em cada tabela.
type RetentionReport struct {
	TriggerLogsDeleted       int64
	AITracesDeleted          int64
	AttentionLogsDeleted     int64
	NotificationsDeleted     int64
	ExpiredOTPsDeleted       int64
	ConversationTurnsDeleted int64
}

// TotalDeleted retorna o total de linhas removidas nesta execução.
func (r RetentionReport) TotalDeleted() int64 {
	return r.TriggerLogsDeleted +
		r.AITracesDeleted +
		r.AttentionLogsDeleted +
		r.NotificationsDeleted +
		r.ExpiredOTPsDeleted +
		r.ConversationTurnsDeleted
}

func tableExists(ctx context.Context, db *sql.DB, table string) (bool, error) {
	var name string
	err := db.QueryRowContext(
		ctx,
		"SELECT name FROM sqlite_master WHERE type='table' AND name=?",
		table,
	).Scan(&name)
	if err == sql.ErrNoRows {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return name == table, nil
}

func deleteOlderThan(ctx context.Context, db *sql.DB, table, query string, cutoff time.Time) (int64, error) {
	exists, err := tableExists(ctx, db, table)
	if err != nil || !exists {
		return 0, err
	}
	cutoffStr := cutoff.UTC().Format("2006-01-02 15:04:05")
	res, err := db.ExecContext(ctx, query, cutoffStr)
	if err != nil {
		return 0, fmt.Errorf("retention delete %s: %w", table, err)
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return 0, err
	}
	return affected, nil
}

// RunRetention remove registros expirados conforme policy e realiza manutenção leve do WAL.
func RunRetention(ctx context.Context, db *sql.DB, policy RetentionPolicy) (RetentionReport, error) {
	var report RetentionReport
	if db == nil {
		return report, nil
	}
	now := time.Now().UTC()

	if policy.TriggerLogsDays > 0 {
		n, err := deleteOlderThan(
			ctx, db, "trigger_logs",
			"DELETE FROM trigger_logs WHERE triggered_at < ?",
			now.AddDate(0, 0, -policy.TriggerLogsDays),
		)
		if err != nil {
			return report, err
		}
		report.TriggerLogsDeleted = n
	}

	if policy.AITracesDays > 0 {
		n, err := deleteOlderThan(
			ctx, db, "ai_traces",
			"DELETE FROM ai_traces WHERE created_at < ?",
			now.AddDate(0, 0, -policy.AITracesDays),
		)
		if err != nil {
			return report, err
		}
		report.AITracesDeleted = n
	}

	if policy.AttentionLogsDays > 0 {
		n, err := deleteOlderThan(
			ctx, db, "attention_budget_logs",
			"DELETE FROM attention_budget_logs WHERE created_at < ?",
			now.AddDate(0, 0, -policy.AttentionLogsDays),
		)
		if err != nil {
			return report, err
		}
		report.AttentionLogsDeleted = n
	}

	if policy.ReadNotificationsDays > 0 {
		n, err := deleteOlderThan(
			ctx, db, "user_notifications",
			"DELETE FROM user_notifications WHERE (is_unread = 0 OR is_dismissed = 1) AND created_at < ?",
			now.AddDate(0, 0, -policy.ReadNotificationsDays),
		)
		if err != nil {
			return report, err
		}
		report.NotificationsDeleted = n
	}

	if policy.ExpiredOTPsDays > 0 {
		n, err := deleteOlderThan(
			ctx, db, "whatsapp_auth_otps",
			"DELETE FROM whatsapp_auth_otps WHERE expires_at < ?",
			now.AddDate(0, 0, -policy.ExpiredOTPsDays),
		)
		if err != nil {
			return report, err
		}
		report.ExpiredOTPsDeleted = n
	}

	if policy.ConversationTurnsDays > 0 {
		n, err := deleteOlderThan(
			ctx, db, "conversation_turns",
			"DELETE FROM conversation_turns WHERE created_at < ?",
			now.AddDate(0, 0, -policy.ConversationTurnsDays),
		)
		if err != nil {
			return report, err
		}
		report.ConversationTurnsDeleted = n
	}

	if report.TotalDeleted() > 0 {
		if policy.RunIncrementalVacuum {
			_, _ = db.ExecContext(ctx, "PRAGMA incremental_vacuum(100);")
		}
		if policy.RunCheckpointTruncate {
			_, _ = db.ExecContext(ctx, "PRAGMA wal_checkpoint(TRUNCATE);")
		}
	}

	return report, nil
}
