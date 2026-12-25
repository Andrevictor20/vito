package routines

import (
	"context"
	"encoding/json"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func (h *BotHandler) buildBotResponse(ctx context.Context, userID string, b *domain.Bot, connMap map[string]bool, includeDetails bool) BotResponse {
	resp := BotResponse{
		ID:                  b.ID,
		UserID:              b.UserID,
		Title:               b.Title,
		Goal:                b.Goal,
		Rules:               b.Rules,
		Category:            b.Category,
		Icon:                b.Icon,
		Color:               b.Color,
		SkinJSON:            b.SkinJSON,
		TemplateKey:         b.TemplateKey,
		Status:              b.Status,
		Frequency:           b.Frequency,
		ScheduledTime:       b.ScheduledTime,
		DaysOfWeek:          b.DaysOfWeek,
		QuietOnlyOnChange:   b.QuietOnlyOnChange,
		ThreadID:            b.ThreadID,
		ConsecutiveFailures: b.ConsecutiveFailures,
		ModelPref:           b.ModelPref,
		EffortPref:          b.EffortPref,
		LastRunStatus:       b.LastRunStatus,
		LastError:           b.LastError,
		LastCheckedAt:       b.LastCheckedAt,
		NextCheckAt:         b.NextCheckAt,
		CreatedAt:           b.CreatedAt,
		UpdatedAt:           b.UpdatedAt,
		Actions:             make([]BotActionDTO, 0, len(b.Actions)),
		Skills:              make([]BotSkillDTO, 0, len(b.Skills)),
		Pending:             h.loadPendingForBot(ctx, userID, b.ThreadID),
		Apps:                make([]BotAppStatusDTO, 0),
	}
	if resp.Rules == nil {
		resp.Rules = []string{}
	}

	appSeen := make(map[string]bool)
	for _, a := range b.Actions {
		spec := domain.ActionCatalog[a.ActionKey]
		connected := spec.AppKey == "" || spec.AppKey == "vito" || spec.AppKey == "web" || spec.AppKey == "fin" || connMap[spec.AppKey]
		resp.Actions = append(resp.Actions, BotActionDTO{
			ID:           a.ID,
			BotID:        a.BotID,
			ActionKey:    a.ActionKey,
			AppKey:       spec.AppKey,
			Label:        spec.Label,
			IsWrite:      spec.IsWrite,
			AlwaysAsk:    spec.AlwaysAsk || domain.IsAlwaysAskAction(a.ActionKey),
			Policy:       a.Policy,
			AppConnected: connected,
			ConfigJSON:   a.ConfigJSON,
		})
		resp.ActionsSummary.Total++
		if !connected {
			resp.ActionsSummary.Locked++
		} else if a.Policy == domain.ActionPolicyAuto {
			resp.ActionsSummary.Auto++
		} else if a.Policy == domain.ActionPolicyAsk {
			resp.ActionsSummary.Ask++
		}
		if spec.AppKey != "" && !appSeen[spec.AppKey] {
			appSeen[spec.AppKey] = true
			resp.Apps = append(resp.Apps, BotAppStatusDTO{
				AppKey:    spec.AppKey,
				Name:      appDisplayName(spec.AppKey),
				Connected: connected,
			})
		}
	}

	for _, sk := range b.Skills {
		dto := BotSkillDTO{
			ID:       sk.ID,
			BotID:    sk.BotID,
			SkillKey: sk.SkillKey,
			Name:     sk.SkillKey,
			Version:  sk.Version,
		}
		if h.catalog != nil {
			if manifest, ok := h.catalog.Skill(sk.SkillKey); ok {
				dto.Name = manifest.Name
				dto.Icon = manifest.Icon
				dto.Description = manifest.Description
				dto.When = manifest.When
				dto.Steps = manifest.Steps
				dto.Actions = manifest.Actions
				dto.LatestVersion = manifest.Version
				if manifest.Version > sk.Version {
					dto.HasUpgrade = true
					dto.UpgradeNewActions, _ = h.botRepo.PendingSkillUpgradeActions(ctx, b.ID, userID, manifest)
				}
			}
		}
		resp.Skills = append(resp.Skills, dto)
	}

	logs := h.loadLogsForBot(ctx, b.ID, 10)
	if len(logs) > 0 {
		rep := logs[0].Report
		if rep == nil {
			rep = &domain.BotRunReport{Summary: logs[0].Message}
		}
		EnrichBotRunReport(b, rep, logs[1:])
		logs[0].Report = rep
		resp.Last = &BotLastRunDTO{
			Summary:    logs[0].Message,
			At:         logs[0].TriggeredAt,
			Status:     b.LastRunStatus,
			Structured: rep.Structured,
		}
	}
	if includeDetails {
		resp.Memories = b.Memories
		if resp.Memories == nil {
			resp.Memories = []domain.BotMemory{}
		}
		resp.Logs = logs
	}
	return resp
}

func appDisplayName(appKey string) string {
	for _, s := range defaultAppSpecs {
		if s.AppKey == appKey {
			return s.Name
		}
	}
	return appKey
}

func resolveActionKey(toolsetName, operation string) string {
	for k, spec := range domain.ActionCatalog {
		if spec.Toolset != toolsetName {
			continue
		}
		for _, op := range spec.Operations {
			if op == operation {
				return k
			}
		}
	}
	return ""
}

func (h *BotHandler) loadPendingForBot(ctx context.Context, userID, threadID string) []BotPendingConfirmationDTO {
	if h.db == nil || threadID == "" {
		return []BotPendingConfirmationDTO{}
	}
	rows, err := h.db.QueryContext(ctx, `
		SELECT id, toolset_name, operation, COALESCE(preview_json, '{}'), created_at
		FROM pending_confirmations
		WHERE user_id = ? AND thread_id = ? AND status = 'SUSPENDED'
		ORDER BY created_at DESC
	`, userID, threadID)
	if err != nil {
		return []BotPendingConfirmationDTO{}
	}
	defer rows.Close()
	out := make([]BotPendingConfirmationDTO, 0)
	for rows.Next() {
		var id, toolset, op, previewJSON, createdAt string
		if err := rows.Scan(&id, &toolset, &op, &previewJSON, &createdAt); err != nil {
			continue
		}
		actionKey := resolveActionKey(toolset, op)
		spec := domain.ActionCatalog[actionKey]
		label := spec.Label
		if label == "" {
			label = op
		}
		summary := label
		var preview map[string]any
		if json.Unmarshal([]byte(previewJSON), &preview) == nil {
			if s, ok := preview["summary"].(string); ok && s != "" {
				summary = s
			}
		}
		out = append(out, BotPendingConfirmationDTO{
			ConfirmationID: id,
			ActionKey:      actionKey,
			AppKey:         spec.AppKey,
			Label:          label,
			Summary:        summary,
			AlwaysAsk:      spec.AlwaysAsk || domain.IsAlwaysAskAction(actionKey),
			CreatedAt:      createdAt,
		})
	}
	return out
}

func (h *BotHandler) loadLogsForBot(ctx context.Context, botID string, limit int) []BotRunLogDTO {
	if h.db == nil {
		return []BotRunLogDTO{}
	}
	rows, err := h.db.QueryContext(ctx, `
		SELECT id, trigger_id, triggered_at, message, COALESCE(payload, '')
		FROM trigger_logs
		WHERE trigger_id = ?
		ORDER BY triggered_at DESC
		LIMIT ?
	`, botID, limit)
	if err != nil {
		return []BotRunLogDTO{}
	}
	defer rows.Close()
	out := make([]BotRunLogDTO, 0)
	for rows.Next() {
		var l BotRunLogDTO
		if err := rows.Scan(&l.ID, &l.BotID, &l.TriggeredAt, &l.Message, &l.Payload); err == nil {
			if l.Payload != "" {
				var rep domain.BotRunReport
				if json.Unmarshal([]byte(l.Payload), &rep) == nil && (rep.Summary != "" || len(rep.Verified) > 0 || len(rep.Did) > 0 || len(rep.Waiting) > 0 || len(rep.Cant) > 0) {
					l.Report = &rep
					l.ModelUsed = rep.ModelUsed
				}
			}
			out = append(out, l)
		}
	}
	return out
}
