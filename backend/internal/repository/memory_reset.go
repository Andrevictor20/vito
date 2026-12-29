package repository

import (
	"context"
	"fmt"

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
}

// ResetByUser apaga todas as memórias pessoais do usuário em uma única transação,
// preservando bot_memories, conversas, agenda, tarefas, finanças e dados de outros usuários.
func (r *MemoryHierarchyRepository) ResetByUser(ctx context.Context, userID string) (MemoryResetCounts, error) {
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

		return tx.Commit()
	})
	if err != nil {
		return MemoryResetCounts{}, err
	}
	return counts, nil
}
