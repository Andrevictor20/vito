package routines

import (
	"context"
	"encoding/json"
	"strings"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func (h *RoutineHandler) buildBotResponse(ctx context.Context, userID string, b *domain.Bot, connMap map[string]bool, includeDetails bool) BotResponse {
	return h.buildBotResponseWithData(
		ctx,
		userID,
		b,
		connMap,
		includeDetails,
		h.loadPendingForBot(ctx, userID, b.ThreadID),
		h.loadLogsForBot(ctx, b.ID, 10),
	)
}

func (h *RoutineHandler) buildBotResponseWithData(
	ctx context.Context,
	userID string,
	b *domain.Bot,
	connMap map[string]bool,
	includeDetails bool,
	pending []BotPendingConfirmationDTO,
	logs []BotRunLogDTO,
) BotResponse {
	if pending == nil {
		pending = []BotPendingConfirmationDTO{}
	}
	if logs == nil {
		logs = []BotRunLogDTO{}
	}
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
		Pending:             pending,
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
					have := make(map[string]bool, len(b.Actions))
					for _, a := range b.Actions {
						have[a.ActionKey] = true
					}
					for _, actKey := range manifest.Actions {
						if !have[actKey] {
							dto.UpgradeNewActions = append(dto.UpgradeNewActions, actKey)
						}
					}
				}
			}
		}
		resp.Skills = append(resp.Skills, dto)
	}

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
	switch domain.ToolsetName(toolsetName) {
	case domain.ToolsetConnectedAppsHub:
		if operation == "invoke_actions" {
			return "hub_write"
		}
		return "hub_read"
	case domain.ToolsetTelegram:
		if operation == "send_message" {
			return "tgsend"
		}
		return "tgnotify"
	case domain.ToolsetMapsCommute:
		if operation == "leave_alert" {
			return "leave"
		}
		return "route"
	case domain.ToolsetFinance:
		if operation == "upsert_spending_limit" {
			return "fin_write"
		}
		return "spend"
	}
	return ""
}

func (h *RoutineHandler) loadPendingForBot(ctx context.Context, userID, threadID string) []BotPendingConfirmationDTO {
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

func (h *RoutineHandler) loadLogsForBot(ctx context.Context, botID string, limit int) []BotRunLogDTO {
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

func (h *RoutineHandler) loadPendingByThreadIDs(ctx context.Context, userID string, threadIDs []string) map[string][]BotPendingConfirmationDTO {
	res := make(map[string][]BotPendingConfirmationDTO, len(threadIDs))
	if h.db == nil || len(threadIDs) == 0 {
		return res
	}
	placeholders := make([]string, len(threadIDs))
	args := make([]any, 0, len(threadIDs)+1)
	args = append(args, userID)
	for i, tid := range threadIDs {
		placeholders[i] = "?"
		args = append(args, tid)
	}
	query := `
		SELECT thread_id, id, toolset_name, operation, COALESCE(preview_json, '{}'), created_at
		FROM pending_confirmations
		WHERE user_id = ? AND thread_id IN (` + strings.Join(placeholders, ",") + `) AND status = 'SUSPENDED'
		ORDER BY created_at DESC
	`
	rows, err := h.db.QueryContext(ctx, query, args...)
	if err != nil {
		return res
	}
	defer rows.Close()
	for rows.Next() {
		var threadID, id, toolset, op, previewJSON, createdAt string
		if err := rows.Scan(&threadID, &id, &toolset, &op, &previewJSON, &createdAt); err != nil {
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
		res[threadID] = append(res[threadID], BotPendingConfirmationDTO{
			ConfirmationID: id,
			ActionKey:      actionKey,
			AppKey:         spec.AppKey,
			Label:          label,
			Summary:        summary,
			AlwaysAsk:      spec.AlwaysAsk || domain.IsAlwaysAskAction(actionKey),
			CreatedAt:      createdAt,
		})
	}
	return res
}

func (h *RoutineHandler) loadLatestLogsByBotIDs(ctx context.Context, botIDs []string, limitPerBot int) map[string][]BotRunLogDTO {
	res := make(map[string][]BotRunLogDTO, len(botIDs))
	if h.db == nil || len(botIDs) == 0 || limitPerBot <= 0 {
		return res
	}
	placeholders := make([]string, len(botIDs))
	args := make([]any, 0, len(botIDs)+1)
	for i, id := range botIDs {
		placeholders[i] = "?"
		args = append(args, id)
	}
	args = append(args, limitPerBot)
	query := `
		SELECT id, trigger_id, triggered_at, message, COALESCE(payload, '')
		FROM (
			SELECT id, trigger_id, triggered_at, message, COALESCE(payload, '') AS payload,
				ROW_NUMBER() OVER (PARTITION BY trigger_id ORDER BY triggered_at DESC) AS rn
			FROM trigger_logs
			WHERE trigger_id IN (` + strings.Join(placeholders, ",") + `)
		)
		WHERE rn <= ?
		ORDER BY trigger_id ASC, triggered_at DESC
	`
	rows, err := h.db.QueryContext(ctx, query, args...)
	if err != nil {
		return res
	}
	defer rows.Close()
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
			res[l.BotID] = append(res[l.BotID], l)
		}
	}
	return res
}
