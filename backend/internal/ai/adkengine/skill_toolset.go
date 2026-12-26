package adkengine

import (
	"fmt"
	"strings"

	"github.com/andrevmp/vito/backend/internal/ai/skills"
)

// SkillToolset expõe load_skill e load_skill_resource sobre o Registry L1/L2/L3.
type SkillToolset struct {
	registry *skills.Registry
}

// NewSkillToolset cria o SkillToolset unificando integrações nativas Go e Composio.
func NewSkillToolset(reg *skills.Registry) *SkillToolset {
	if reg == nil {
		reg = skills.DefaultRegistry()
	}
	return &SkillToolset{registry: reg}
}

// Registry retorna o registry subjacente.
func (s *SkillToolset) Registry() *skills.Registry {
	return s.registry
}

// BuildL1PromptBlock gera o índice estático Nível 1 cacheável.
func (s *SkillToolset) BuildL1PromptBlock(connected []string) string {
	return s.registry.BuildL1Index(connected)
}

// LoadSkill executa load_skill(toolkit) retornando Nível 2.
func (s *SkillToolset) LoadSkill(toolkit string) (string, error) {
	tk := strings.ToLower(strings.TrimSpace(toolkit))
	if tk == "" {
		return "", fmt.Errorf("toolkit obrigatório")
	}
	return s.registry.LoadSkill(tk)
}

// LoadSkillResource executa load_skill_resource(toolkit, resource_name) retornando Nível 3.
func (s *SkillToolset) LoadSkillResource(toolkit, resourceName string) (string, error) {
	tk := strings.ToLower(strings.TrimSpace(toolkit))
	res := strings.ToLower(strings.TrimSpace(resourceName))
	if tk == "" || res == "" {
		return "", fmt.Errorf("toolkit e resource_name obrigatórios")
	}
	return s.registry.LoadResource(tk, res)
}
