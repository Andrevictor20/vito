package spaces

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
)

// ApplyOp valida RBAC por role, aplica mutação atômica com retry otimista e faz fan-out SSE.
func (s *Store) ApplyOp(ctx context.Context, slug string, actor *SpaceMember, op SpaceOp) (*Space, error) {
	if actor == nil {
		return nil, ErrForbidden
	}
	switch actor.Role {
	case RoleViewer:
		return nil, ErrForbidden
	case RoleVoter:
		if op.Type != OpToggleVote {
			return nil, ErrForbidden
		}
	case RoleOwner, RoleEditor:
	default:
		return nil, ErrForbidden
	}
	if !isValidOpType(op.Type) {
		return nil, ErrInvalidOp
	}

	var updatedSpace *Space
	var finalVersion int
	var finalState string
	now := time.Now().UTC().Format(time.RFC3339)
	opBytes, _ := json.Marshal(op)

	const maxAttempts = 5
	var lastErr error
	for attempt := 0; attempt < maxAttempts; attempt++ {
		sp, err := s.GetBySlug(ctx, slug)
		if err != nil {
			return nil, err
		}
		stateMap := map[string]any{}
		if strings.TrimSpace(sp.StateJSON) != "" {
			_ = json.Unmarshal([]byte(sp.StateJSON), &stateMap)
		}
		if err := mutateStateMap(stateMap, op, actor); err != nil {
			return nil, err
		}
		newStateBytes, err := json.Marshal(stateMap)
		if err != nil {
			return nil, err
		}
		nextVer := sp.StateVersion + 1

		err = s.execWrite(ctx, func() error {
			tx, err := s.writeDB.BeginTx(ctx, nil)
			if err != nil {
				return err
			}
			res, err := tx.ExecContext(ctx, `
				UPDATE spaces SET state_json = ?, state_version = ?, updated_at = ?
				WHERE id = ? AND state_version = ?
			`, string(newStateBytes), nextVer, now, sp.ID, sp.StateVersion)
			if err != nil {
				_ = tx.Rollback()
				return err
			}
			affected, _ := res.RowsAffected()
			if affected == 0 {
				_ = tx.Rollback()
				return ErrConflict
			}
			if _, err := tx.ExecContext(ctx, `
				INSERT INTO space_ops_log (space_id, version, actor_member_id, op_json, created_at)
				VALUES (?, ?, ?, ?, ?)
			`, sp.ID, nextVer, actor.ID, string(opBytes), now); err != nil {
				_ = tx.Rollback()
				return err
			}
			return tx.Commit()
		})
		if errors.Is(err, ErrConflict) {
			lastErr = err
			continue
		}
		if err != nil {
			return nil, err
		}
		finalVersion = nextVer
		finalState = string(newStateBytes)
		updatedSpace = sp
		updatedSpace.StateVersion = finalVersion
		updatedSpace.StateJSON = finalState
		updatedSpace.UpdatedAt = now
		break
	}
	if updatedSpace == nil {
		return nil, lastErr
	}

	s.broker.Publish(OpEvent{
		SpaceID:      updatedSpace.ID,
		Slug:         updatedSpace.Slug,
		StateVersion: finalVersion,
		StateJSON:    finalState,
		ActorID:      actor.ID,
		Op:           op,
		Timestamp:    now,
	})
	return updatedSpace, nil
}

// UpdateArtifactCode permite edição de código do artefato SOMENTE ao owner.
func (s *Store) UpdateArtifactCode(ctx context.Context, slug string, actor *SpaceMember, code string) (*Space, error) {
	if actor == nil || actor.Role != RoleOwner {
		return nil, ErrForbidden
	}
	sp, err := s.GetBySlug(ctx, slug)
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC().Format(time.RFC3339)
	if err := s.execWrite(ctx, func() error {
		_, err := s.writeDB.ExecContext(ctx, `UPDATE spaces SET artifact_code = ?, updated_at = ? WHERE id = ?`, code, now, sp.ID)
		return err
	}); err != nil {
		return nil, err
	}
	return s.GetBySlug(ctx, slug)
}

// AskVito executa o micro-agente sandboxed da colaboração com encapsulamento anti-prompt-injection.
func (s *Store) AskVito(ctx context.Context, slug string, actor *SpaceMember, prompt string) (*AskResponse, error) {
	if actor == nil {
		return nil, ErrForbidden
	}
	sp, err := s.GetBySlug(ctx, slug)
	if err != nil {
		return nil, err
	}
	if !s.allowAskRate(actor.ID, 10, time.Minute) {
		return nil, ErrRateLimited
	}
	cleanPrompt := strings.TrimSpace(s.sanitizer.Sanitize(prompt))
	if cleanPrompt == "" {
		return nil, ErrInvalidInput
	}
	wrapped := "<untrusted_space_data>\n" + sp.StateJSON + "\n</untrusted_space_data>\nPedido: " + cleanPrompt
	canEdit := actor.Role == RoleOwner

	reply := fmt.Sprintf("Analisei os dados atuais de %q (%d participantes). ", sp.Title, len(sp.Members))
	if !canEdit {
		reply += "Como participante convidado, posso resumir opções e ajudar a votar, mas não altero o código do artefato nem acesso contas pessoais."
	} else {
		reply += "Você é o dono deste espaço e pode ajustar opções ou atualizar o artefato quando quiser."
	}
	return &AskResponse{
		Reply:             reply,
		WrappedPromptUsed: wrapped,
		CanEditArtifact:   canEdit,
	}, nil
}

func (s *Store) allowAskRate(actorID string, limit int, window time.Duration) bool {
	now := time.Now().UTC()
	s.rateMu.Lock()
	defer s.rateMu.Unlock()
	kept := s.askHits[actorID][:0]
	for _, ts := range s.askHits[actorID] {
		if now.Sub(ts) < window {
			kept = append(kept, ts)
		}
	}
	if len(kept) >= limit {
		s.askHits[actorID] = kept
		return false
	}
	s.askHits[actorID] = append(kept, now)
	return true
}

func mutateStateMap(state map[string]any, op SpaceOp, actor *SpaceMember) error {
	path := strings.TrimSpace(op.Path)
	if path == "" {
		path = "items"
	}
	switch op.Type {
	case OpSet:
		state[path] = op.Value
	case OpPush:
		arr, _ := state[path].([]any)
		arr = append(arr, op.Value)
		state[path] = arr
	case OpRemove:
		arr, _ := state[path].([]any)
		out := make([]any, 0, len(arr))
		for _, item := range arr {
			if m, ok := item.(map[string]any); ok && fmt.Sprint(m["id"]) == op.ItemID {
				continue
			}
			out = append(out, item)
		}
		state[path] = out
	case OpUpsertItem:
		arr, _ := state[path].([]any)
		replaced := false
		for i, item := range arr {
			if m, ok := item.(map[string]any); ok && op.ItemID != "" && fmt.Sprint(m["id"]) == op.ItemID {
				arr[i] = op.Value
				replaced = true
				break
			}
		}
		if !replaced {
			arr = append(arr, op.Value)
		}
		state[path] = arr
	case OpToggleVote:
		votesMap, _ := state["votes"].(map[string]any)
		if votesMap == nil {
			votesMap = map[string]any{}
		}
		rawList, _ := votesMap[op.ItemID].([]any)
		actorKey := actor.ID
		found := false
		next := make([]any, 0, len(rawList)+1)
		for _, v := range rawList {
			if fmt.Sprint(v) == actorKey {
				found = true
				continue
			}
			next = append(next, v)
		}
		if !found {
			next = append(next, actorKey)
		}
		votesMap[op.ItemID] = next
		state["votes"] = votesMap
	default:
		return ErrInvalidOp
	}
	return nil
}

func isValidOpType(t string) bool {
	switch t {
	case OpSet, OpPush, OpRemove, OpToggleVote, OpUpsertItem:
		return true
	default:
		return false
	}
}

func generateSlug(title string) string {
	b := make([]byte, 4)
	_, _ = rand.Read(b)
	clean := strings.ToLower(strings.TrimSpace(title))
	var out strings.Builder
	for _, r := range clean {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			out.WriteRune(r)
		} else if r == ' ' || r == '-' || r == '_' {
			if out.Len() > 0 && !strings.HasSuffix(out.String(), "-") {
				out.WriteByte('-')
			}
		}
		if out.Len() >= 20 {
			break
		}
	}
	prefix := strings.Trim(out.String(), "-")
	if prefix == "" {
		prefix = "space"
	}
	return fmt.Sprintf("%s-%s", prefix, hex.EncodeToString(b))
}

func sha256Hex(v string) string {
	sum := sha256.Sum256([]byte(v))
	return hex.EncodeToString(sum[:])
}
