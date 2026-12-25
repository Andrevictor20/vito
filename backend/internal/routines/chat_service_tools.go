package routines

import "google.golang.org/adk/v2/tool"

// buildSelfConfigTools expõe as 8 operações de BotSelfConfigToolset como functiontools ADK tipadas no chat do bot.
func (s *BotChatService) buildSelfConfigTools(userID, botID string) []tool.Tool {
	adapter := &botSelfConfigAdapter{chatSvc: s, userID: userID, botID: botID}
	ts := NewBotSelfConfigToolset(adapter)
	candidates := []func() (tool.Tool, error){
		func() (tool.Tool, error) {
			return newTypedBotSelfTool[botSelfEmptyArgs](ts, userID, botID, "run_now", "run_now", "Executa o bot agora mesmo de forma real.")
		},
		func() (tool.Tool, error) {
			return newTypedBotSelfTool[botSelfEmptyArgs](ts, userID, botID, "explain_last_gaps", "explain_last_gaps", "Explica o que o bot não conseguiu verificar na última execução.")
		},
		func() (tool.Tool, error) {
			return newTypedBotSelfTool[botSelfGoalArgs](ts, userID, botID, "propose_update_goal", "propose_update_goal", "Propõe alterar a função principal do bot (exige confirmação do usuário).")
		},
		func() (tool.Tool, error) {
			return newTypedBotSelfTool[botSelfScheduleArgs](ts, userID, botID, "propose_update_schedule", "propose_update_schedule", "Propõe alterar o horário ou frequência de execução do bot.")
		},
		func() (tool.Tool, error) {
			return newTypedBotSelfTool[botSelfActionArgs](ts, userID, botID, "propose_add_action", "propose_add_action", "Propõe adicionar uma nova ação ao bot.")
		},
		func() (tool.Tool, error) {
			return newTypedBotSelfTool[botSelfSkillArgs](ts, userID, botID, "propose_add_skill", "propose_add_skill", "Propõe adicionar um pacote de habilidade ao bot.")
		},
		func() (tool.Tool, error) {
			return newTypedBotSelfTool[botSelfMemoryArgs](ts, userID, botID, "save_bot_memory", "save_bot_memory", "Salva uma preferência ou instrução permanente na memória isolada deste bot.")
		},
		func() (tool.Tool, error) {
			return newTypedBotSelfTool[botSelfPauseArgs](ts, userID, botID, "propose_pause_bot", "propose_pause_bot", "Propõe pausar este bot.")
		},
	}
	var out []tool.Tool
	for _, build := range candidates {
		if ft, err := build(); err == nil && ft != nil {
			out = append(out, ft)
		}
	}
	return out
}
