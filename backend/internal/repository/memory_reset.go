package repository

import (
	"context"
	"fmt"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/database"
)

// MemoryResetCounts resume quantos registros de memória foram removidos por camada.
type MemoryResetCounts struct {
	Facts           int64 `json:"facts"`
	Episodes        int64 `json:"episodes"`
	Themes          int64 `json:"themes"`
	RuntimeMemories int64 `json:"runtime_memories"`
	ProfileKeys     int64 `json:"profile_keys"`
	Entities        int64 `json:"entities"`
	RoutingPrefs    int64 `json:"routing_prefs"`
	FinanceRules    int64 `json:"finance_rules"`
	FeedPrefs       int64 `json:"feed_prefs"`
	PeopleReset     int64 `json:"people_reset"`
}

// ResetByUser apaga todas as memórias pessoais do usuário em uma única transação,
// preservando regras aprendidas, bot_memories, conversas, agenda, tarefas, finanças e dados de outros usuários.
func (r *MemoryHierarchyRepository) ResetByUser(ctx context.Context, userID string) (MemoryResetCounts, error) {
	return r.ResetByUserWithOptions(ctx, userID, false)
}

// ResetByUserWithOptions apaga todas as memórias pessoais do usuário em uma única transação.
// Quando includeLearnedRules é true, também limpa user_routing_prefs, finance_rules, feed_preferences
// e reseta tone_profile/vip_score em people (preservando os contatos e demais dados).
func (r *MemoryHierarchyRepository) ResetByUserWithOptions(ctx context.Context, userID string, includeLearnedRules bool) (MemoryResetCounts, error) {
	var counts MemoryResetCounts
	if userID == "" {
		return counts, fmt.Errorf("user_id obrigatório para resetar memórias")
	}

	err := database.ExecuteQueuedWrite(ctx, func() error {
		tx, err := r.db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		defer func() { _ = tx.Rollback() }()

		execCount := func(query string, args ...any) (int64, error) {
			res, err := tx.ExecContext(ctx, query, args...)
			if err != nil {
				return 0, err
			}
			aff, _ := res.RowsAffected()
			return aff, nil
		}

		// Ordem segura de FKs (filhos antes dos pais).
		if _, err := execCount(
			`DELETE FROM memory_episode_facts WHERE episode_id IN (SELECT id FROM memory_episodes WHERE user_id = ?) OR memory_id IN (SELECT id FROM user_memories WHERE user_id = ?)`,
			userID, userID,
		); err != nil {
			return fmt.Errorf("reset memory_episode_facts: %w", err)
		}

		if _, err := execCount(`DELETE FROM memory_embeddings WHERE user_id = ?`, userID); err != nil {
			return fmt.Errorf("reset memory_embeddings: %w", err)
		}

		if counts.RuntimeMemories, err = execCount(`DELETE FROM memories WHERE user_id = ?`, userID); err != nil {
			return fmt.Errorf("reset memories: %w", err)
		}

		if _, err := execCount(`DELETE FROM user_memories_fts WHERE user_id = ?`, userID); err != nil {
			return fmt.Errorf("reset user_memories_fts: %w", err)
		}

		if counts.Facts, err = execCount(`DELETE FROM user_memories WHERE user_id = ?`, userID); err != nil {
			return fmt.Errorf("reset user_memories: %w", err)
		}

		if counts.Episodes, err = execCount(`DELETE FROM memory_episodes WHERE user_id = ?`, userID); err != nil {
			return fmt.Errorf("reset memory_episodes: %w", err)
		}

		if counts.Themes, err = execCount(`DELETE FROM memory_thematic_summaries WHERE user_id = ?`, userID); err != nil {
			return fmt.Errorf("reset memory_thematic_summaries: %w", err)
		}

		if counts.ProfileKeys, err = execCount(`DELETE FROM user_core_profile WHERE user_id = ?`, userID); err != nil {
			return fmt.Errorf("reset user_core_profile: %w", err)
		}

		if counts.Entities, err = execCount(`DELETE FROM user_entities WHERE user_id = ?`, userID); err != nil {
			return fmt.Errorf("reset user_entities: %w", err)
		}

		if includeLearnedRules {
			if counts.RoutingPrefs, err = execCount(`DELETE FROM user_routing_prefs WHERE user_id = ?`, userID); err != nil {
				return fmt.Errorf("reset user_routing_prefs: %w", err)
			}
			if counts.FinanceRules, err = execCount(`DELETE FROM finance_rules WHERE user_id = ?`, userID); err != nil {
				return fmt.Errorf("reset finance_rules: %w", err)
			}
			if counts.FeedPrefs, err = execCount(`DELETE FROM feed_preferences WHERE user_id = ?`, userID); err != nil {
				return fmt.Errorf("reset feed_preferences: %w", err)
			}
			nowStr := time.Now().UTC().Format(time.RFC3339)
			if counts.PeopleReset, err = execCount(
				`UPDATE people SET tone_profile = NULL, vip_score = 0, updated_at = ? WHERE user_id = ? AND (tone_profile IS NOT NULL OR vip_score != 0)`,
				nowStr, userID,
			); err != nil {
				return fmt.Errorf("reset people learned fields: %w", err)
			}
		}

		return tx.Commit()
	})
	if err != nil {
		return MemoryResetCounts{}, err
	}
	return counts, nil
}
