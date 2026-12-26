package adkengine

import (
	"strings"
	"testing"
)

func TestSkillToolset_ProgressiveDisclosureAndCacheStability(t *testing.T) {
	ts := NewSkillToolset(nil)

	idx1 := ts.BuildL1PromptBlock([]string{"notion", "linear", "gmail"})
	idx2 := ts.BuildL1PromptBlock([]string{"gmail", "linear", "notion"})
	if idx1 != idx2 {
		t.Fatalf("índice L1 deve ser byte-a-byte determinístico:\n%s\n---\n%s", idx1, idx2)
	}
	if !strings.Contains(idx1, "linear:") || !strings.Contains(idx1, "NÃO usar para notas pessoais") {
		t.Fatalf("índice L1 deveria incluir regra de exclusão do linear: %s", idx1)
	}

	l2, err := ts.LoadSkill("linear")
	if err != nil || !strings.Contains(l2, "workspace_entities") {
		t.Fatalf("load_skill(linear) inesperado: err=%v doc=%s", err, l2)
	}

	l3, err := ts.LoadSkillResource("gmail", "query_syntax")
	if err != nil || !strings.Contains(l3, "newer_than:") {
		t.Fatalf("load_skill_resource(gmail, query_syntax) inesperado: err=%v doc=%s", err, l3)
	}

	if _, err := ts.LoadSkill("inexistente"); err == nil {
		t.Fatal("esperava erro para skill inexistente")
	}
}
