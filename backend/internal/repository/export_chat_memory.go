package repository

import (
	"context"
	"database/sql"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func collectChatAndMemoryExport(ctx context.Context, db *sql.DB, userID string, filter domain.ExportFilter, data *domain.LGPDExportData) {
	data.Memories = []domain.Memory{}
	data.CoreProfile = []domain.ExportedCoreProfileItem{}
	data.Entities = []domain.ExportedUserEntity{}
	data.ChatSessions = []domain.ExportedChatSession{}
	data.ChatMessages = []domain.ExportedChatMessage{}
	data.ConversationThreads = []domain.ExportedConversationThread{}
	data.ConversationTurns = []domain.ExportedConversationTurn{}
	data.WhatsAppMessages = []domain.ExportedWhatsAppMessage{}
	data.SyncedContacts = []domain.ExportedSyncedContact{}
	data.Artifacts = []domain.ExportedArtifact{}

	// Perfil core e entidades (estado atual permanente).
	if rows, err := db.QueryContext(ctx, `
		SELECT profile_key, profile_value, updated_at
		FROM user_core_profile WHERE user_id = ? ORDER BY profile_key ASC
	`, userID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var it domain.ExportedCoreProfileItem
			if rows.Scan(&it.Key, &it.Value, &it.UpdatedAt) == nil {
				data.CoreProfile = append(data.CoreProfile, it)
			}
		}
	}

	if rows, err := db.QueryContext(ctx, `
		SELECT id, name, COALESCE(relation, ''), updated_at
		FROM user_entities WHERE user_id = ? ORDER BY name ASC
	`, userID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var ent domain.ExportedUserEntity
			if rows.Scan(&ent.ID, &ent.Name, &ent.Relation, &ent.UpdatedAt) == nil {
				data.Entities = append(data.Entities, ent)
			}
		}
	}

	if rows, err := db.QueryContext(ctx, `
		SELECT id, COALESCE(saved_name, ''), COALESCE(profile_name, ''), COALESCE(phone, ''), COALESCE(source, '')
		FROM synced_contacts WHERE user_id = ? ORDER BY saved_name, profile_name
	`, userID); err == nil {
		defer rows.Close()
		for rows.Next() {
			var c domain.ExportedSyncedContact
			if rows.Scan(&c.ID, &c.SavedName, &c.ProfileName, &c.Phone, &c.Source) == nil {
				data.SyncedContacts = append(data.SyncedContacts, c)
			}
		}
	}

	// Memórias filtradas por data.
	memRepo := NewMemoryRepository(db)
	if mems, err := memRepo.ListByUser(userID, 2000); err == nil && mems != nil {
		for _, m := range mems {
			if filterTimeMatches(m.CreatedAt, filter) {
				data.Memories = append(data.Memories, m)
			}
		}
	}

	// Sessões e mensagens de chat (corrige antigo bug de chat_threads inexistente).
	csClause, csArgs := buildTimeClause("updated_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, title, COALESCE(preview, ''), created_at, updated_at
		FROM chat_sessions WHERE user_id = ?`+csClause+` ORDER BY updated_at DESC
	`, append([]any{userID}, csArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var s domain.ExportedChatSession
			if rows.Scan(&s.ID, &s.Title, &s.Preview, &s.CreatedAt, &s.UpdatedAt) == nil {
				data.ChatSessions = append(data.ChatSessions, s)
			}
		}
	}

	cmClause, cmArgs := buildTimeClause("created_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, session_id, sender, text, COALESCE(action_performed, ''), created_at
		FROM chat_messages WHERE user_id = ?`+cmClause+` ORDER BY created_at DESC
	`, append([]any{userID}, cmArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var m domain.ExportedChatMessage
			if rows.Scan(&m.ID, &m.SessionID, &m.Sender, &m.Text, &m.ActionPerformed, &m.CreatedAt) == nil {
				data.ChatMessages = append(data.ChatMessages, m)
			}
		}
	}
	data.ChatMessagesCount = len(data.ChatMessages)

	// Threads e turnos unificados.
	ctClause, ctArgs := buildTimeClause("last_activity_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, channel, title, COALESCE(rolling_summary, ''), last_activity_at, created_at
		FROM conversation_threads WHERE user_id = ?`+ctClause+` ORDER BY last_activity_at DESC
	`, append([]any{userID}, ctArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var th domain.ExportedConversationThread
			if rows.Scan(&th.ID, &th.Channel, &th.Title, &th.RollingSummary, &th.LastActivityAt, &th.CreatedAt) == nil {
				data.ConversationThreads = append(data.ConversationThreads, th)
			}
		}
	}

	tuClause, tuArgs := buildTimeClause("created_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, thread_id, channel, role, COALESCE(content, ''), created_at
		FROM conversation_turns WHERE user_id = ?`+tuClause+` ORDER BY created_at DESC
	`, append([]any{userID}, tuArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var tu domain.ExportedConversationTurn
			if rows.Scan(&tu.ID, &tu.ThreadID, &tu.Channel, &tu.Role, &tu.Content, &tu.CreatedAt) == nil {
				data.ConversationTurns = append(data.ConversationTurns, tu)
			}
		}
	}

	// Mensagens do WhatsApp (sem payload binário).
	waClause, waArgs := buildTimeClause("created_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, COALESCE(chat_label, ''), COALESCE(chat_kind, ''), COALESCE(sender_name, ''),
		       COALESCE(from_me, 0), COALESCE(kind, ''), COALESCE(text, ''), COALESCE(media_kind, ''), COALESCE(media_text, ''), created_at
		FROM whatsapp_conversation_messages WHERE user_id = ?`+waClause+` ORDER BY created_at DESC
	`, append([]any{userID}, waArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var wm domain.ExportedWhatsAppMessage
			var fromMe int
			if rows.Scan(&wm.ID, &wm.ChatLabel, &wm.ChatKind, &wm.Sender, &fromMe, &wm.Kind, &wm.Text, &wm.MediaKind, &wm.MediaText, &wm.CreatedAt) == nil {
				wm.FromMe = fromMe != 0
				data.WhatsAppMessages = append(data.WhatsAppMessages, wm)
			}
		}
	}

	var waAlias sql.NullString
	if err := db.QueryRowContext(ctx, `SELECT trigger_alias FROM whatsapp_integrations WHERE user_id = ? LIMIT 1`, userID).Scan(&waAlias); err == nil && waAlias.Valid {
		data.WhatsAppTriggerAlias = waAlias.String
	}

	// Artefatos filtrados por data.
	artClause, artArgs := buildTimeClause("created_at", filter)
	if rows, err := db.QueryContext(ctx, `
		SELECT id, title, kind, COALESCE(description, ''), COALESCE(version, 1), created_at
		FROM artifacts WHERE user_id = ?`+artClause+` ORDER BY created_at DESC
	`, append([]any{userID}, artArgs...)...); err == nil {
		defer rows.Close()
		for rows.Next() {
			var a domain.ExportedArtifact
			if rows.Scan(&a.ID, &a.Title, &a.Kind, &a.Description, &a.Version, &a.CreatedAt) == nil {
				data.Artifacts = append(data.Artifacts, a)
			}
		}
	}
}
