package service

import (
	"fmt"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func (w *vitoPDFWriter) renderCover(bundle *domain.LGPDExportBundle) {
	// Faixa superior minimalista no estilo Vito
	w.pdf.SetFillColor(vitoInk[0], vitoInk[1], vitoInk[2])
	w.pdf.RoundedRect(15, 16, 180, 42, 4, "1234", "F")

	w.pdf.SetXY(23, 24)
	w.pdf.SetFont("Helvetica", "B", 10)
	w.pdf.SetTextColor(210, 210, 210)
	w.pdf.CellFormat(164, 5, w.t("vito · relatório de privacidade e portabilidade (lgpd)"), "", 1, "L", false, 0, "")

	w.pdf.SetXY(23, 32)
	w.pdf.SetFont("Helvetica", "B", 24)
	w.pdf.SetTextColor(255, 255, 255)
	w.pdf.CellFormat(164, 10, w.t("Meus dados"), "", 1, "L", false, 0, "")

	w.pdf.SetXY(23, 44)
	w.pdf.SetFont("Helvetica", "", 10)
	w.pdf.SetTextColor(215, 215, 215)
	owner := "Titular autenticado"
	if bundle.Data.User != nil {
		if bundle.Data.User.Name != "" && bundle.Data.User.Email != "" {
			owner = bundle.Data.User.Name + " · " + bundle.Data.User.Email
		} else if bundle.Data.User.Email != "" {
			owner = bundle.Data.User.Email
		}
	}
	w.pdf.CellFormat(164, 6, w.t(owner), "", 1, "L", false, 0, "")

	// Caixa de metadados da emissão
	w.pdf.SetY(65)
	w.pdf.SetFillColor(vitoSurf[0], vitoSurf[1], vitoSurf[2])
	w.pdf.RoundedRect(15, 65, 180, 24, 3, "1234", "F")

	w.pdf.SetXY(20, 69)
	w.pdf.SetFont("Helvetica", "B", 8.5)
	w.pdf.SetTextColor(vitoMuted[0], vitoMuted[1], vitoMuted[2])
	w.pdf.CellFormat(85, 4.5, w.t("Período selecionado"), "", 0, "L", false, 0, "")
	w.pdf.CellFormat(85, 4.5, w.t("Emitido em"), "", 1, "L", false, 0, "")

	w.pdf.SetXY(20, 74)
	w.pdf.SetFont("Helvetica", "B", 10)
	w.pdf.SetTextColor(vitoInk[0], vitoInk[1], vitoInk[2])
	periodLabel := bundle.Filter.Label
	if periodLabel == "" {
		periodLabel = "Todo o histórico desde o início"
	}
	w.pdf.CellFormat(85, 5.5, w.t(periodLabel), "", 0, "L", false, 0, "")
	w.pdf.CellFormat(85, 5.5, w.t(formatDateTimeBR(bundle.ExportedAt)), "", 1, "L", false, 0, "")

	w.pdf.SetXY(20, 81)
	w.pdf.SetFont("Helvetica", "", 8)
	w.pdf.SetTextColor(vitoMuted[0], vitoMuted[1], vitoMuted[2])
	w.pdf.CellFormat(170, 4.5, w.t("ID da solicitação: "+bundle.RequestID), "", 1, "L", false, 0, "")
	w.pdf.SetY(95)
}

func (w *vitoPDFWriter) renderExecutiveSummary(bundle *domain.LGPDExportBundle) {
	d := &bundle.Data
	w.sectionTitle("Resumo executivo", "Visão geral dos registros incluídos neste documento")

	var totalBalance float64
	for _, a := range d.FinanceAccounts {
		totalBalance += a.Balance
	}
	kpis := [][2]string{
		{"Saldo em contas", formatBRL(totalBalance)},
		{"Transações", fmt.Sprintf("%d", len(d.FinanceTransactions))},
		{"Eventos", fmt.Sprintf("%d", len(d.Events))},
		{"Tarefas", fmt.Sprintf("%d", len(d.Todos))},
		{"Memórias", fmt.Sprintf("%d", len(d.Memories))},
		{"Bots", fmt.Sprintf("%d", len(d.Bots))},
		{"Mensagens chat", fmt.Sprintf("%d", d.ChatMessagesCount)},
		{"Notificações", fmt.Sprintf("%d", len(d.Notifications))},
	}
	w.kpiGrid(kpis)
}

func (w *vitoPDFWriter) renderAccountSection(d *domain.LGPDExportData) {
	w.sectionTitle("Conta, assinatura e privacidade", "Estado atual da conta e preferências")
	if d.User != nil {
		w.kvRow("Nome", d.User.Name)
		w.kvRow("E-mail", d.User.Email)
		w.kvRow("Criada em", formatDateTimeBR(d.User.CreatedAt))
	}
	if d.Subscription != nil {
		w.kvRow("Plano", fmt.Sprintf("%s (%s) · %s", d.Subscription.Plan, d.Subscription.BillingCycle, d.Subscription.Status))
	}
	if d.PrivacySettings != nil {
		w.kvRow("Processamento de IA", boolLabel(d.PrivacySettings.AIProcessingEnabled))
		w.kvRow("Diagnósticos / Analytics", boolLabel(d.PrivacySettings.AnalyticsEnabled))
	}
	if d.BriefingSettings != nil {
		w.kvRow("Briefing matinal", fmt.Sprintf("%s · %s", boolLabel(d.BriefingSettings.Enabled), d.BriefingSettings.ScheduledTime))
	}
	if d.WhatsAppTriggerAlias != "" {
		w.kvRow("Gatilho WhatsApp", d.WhatsAppTriggerAlias)
	}
	w.pdf.SetFillColor(vitoBtn[0], vitoBtn[1], vitoBtn[2])
	w.pdf.SetTextColor(vitoMuted[0], vitoMuted[1], vitoMuted[2])
	w.pdf.SetFont("Helvetica", "", 8)
	w.ensureSpace(9)
	w.pdf.Ln(1.5)
	w.pdf.CellFormat(180, 6.5, w.t("  Por segurança, senhas, tokens OAuth, chaves BYOK/API e códigos OTP não são exportados."), "", 1, "L", true, 0, "")
}

func (w *vitoPDFWriter) renderFinanceSection(d *domain.LGPDExportData) {
	w.sectionTitle("Finanças", "Contas e patrimônio (estado atual) + movimentações do período")
	if len(d.FinanceAccounts) == 0 && len(d.FinanceTransactions) == 0 && len(d.FinanceInvestments) == 0 && len(d.FinanceGoals) == 0 {
		w.emptyNote("Sem registros financeiros neste período.")
		return
	}
	for _, a := range d.FinanceAccounts {
		w.cardRow(a.InstitutionName+" · "+a.Name, formatBRL(a.Balance), a.AccountType+" · "+a.CurrencyCode)
	}
	for _, g := range d.FinanceGoals {
		w.cardRow("Meta/Orçamento: "+g.Title, formatBRL(g.CurrentAmount)+" / "+formatBRL(g.TargetAmount), g.Kind+" · "+g.DeadlineDate)
	}
	for _, inv := range d.FinanceInvestments {
		w.cardRow("Investimento: "+inv.Name, formatBRL(inv.Balance), inv.InstitutionName+" · "+inv.AssetType)
	}
	for _, l := range d.FinanceLoans {
		w.cardRow("Empréstimo: "+l.ProductName, formatBRL(l.OutstandingBalance), l.InstitutionName+" · venc. "+l.DueDate)
	}
	for _, b := range d.FinanceCreditBills {
		w.cardRow("Fatura de cartão ("+b.DueDate+")", formatBRL(b.TotalAmount), "Status: "+b.Status+" · mín. "+formatBRL(b.MinimumPayment))
	}
	for _, p := range d.FinancePayableBills {
		w.cardRow("Conta a pagar: "+p.Title, formatBRL(p.Amount), p.IssuerName+" · venc. "+p.DueDate+" · "+p.Status)
	}
	if len(d.FinanceTransactions) > 0 {
		w.ensureSpace(10)
		w.pdf.SetFont("Helvetica", "B", 9.5)
		w.pdf.SetTextColor(vitoInk[0], vitoInk[1], vitoInk[2])
		w.pdf.CellFormat(0, 6, w.t(fmt.Sprintf("Transações do período (%d)", len(d.FinanceTransactions))), "", 1, "L", false, 0, "")
		for _, tx := range d.FinanceTransactions {
			name := tx.CleanMerchantName
			if name == "" {
				name = tx.Description
			}
			sub := formatDateBR(tx.OccurredAt)
			if tx.Category != "" {
				sub += " · " + tx.Category
			}
			if tx.PaymentMethod != "" {
				sub += " · " + tx.PaymentMethod
			}
			w.cardRow(name, formatBRL(tx.Amount), sub)
		}
	}
}

func (w *vitoPDFWriter) renderAgendaSection(d *domain.LGPDExportData) {
	w.sectionTitle("Agenda e reuniões", "Eventos, enquetes de horário e agendamentos no período")
	if len(d.Events) == 0 && len(d.Meetings) == 0 && len(d.BookingAppointments) == 0 {
		w.emptyNote("Sem eventos ou reuniões neste período.")
		return
	}
	for _, e := range d.Events {
		sub := formatDateTimeBR(e.StartAt)
		if e.Location != "" {
			sub += " · " + e.Location
		}
		if e.Description != "" {
			sub += " · " + e.Description
		}
		w.cardRow(e.Title, e.Category, sub)
	}
	for _, m := range d.Meetings {
		w.cardRow("Reunião: "+m.Title, m.Status, fmt.Sprintf("%d min · %s · %s", m.DurationMinutes, m.Mode, formatDateBR(m.CreatedAt)))
	}
	for _, bk := range d.BookingAppointments {
		w.cardRow("Agendamento: "+bk.GuestName, bk.Status, bk.GuestEmail+" · "+formatDateTimeBR(bk.StartAt))
	}
}

func (w *vitoPDFWriter) renderTodosAndBotsSection(d *domain.LGPDExportData) {
	w.sectionTitle("Tarefas e bots", "Tarefas criadas no período e automações configuradas")
	if len(d.Todos) == 0 && len(d.Bots) == 0 {
		w.emptyNote("Sem tarefas ou bots neste período.")
		return
	}
	for _, td := range d.Todos {
		sub := "Criada em " + formatDateBR(td.CreatedAt)
		if td.Category != "" {
			sub += " · " + td.Category
		}
		w.cardRow(td.Title, string(td.Status), sub)
	}
	for _, st := range d.TodoSubtasks {
		state := "pendente"
		if st.Completed {
			state = "concluída"
		}
		w.cardRow("Subtarefa: "+st.Title, state, formatDateBR(st.CreatedAt))
	}
	for _, b := range d.Bots {
		w.cardRow("Bot: "+b.Title, string(b.Status), b.Goal)
	}
}

func (w *vitoPDFWriter) renderMemoryAndEntitiesSection(d *domain.LGPDExportData) {
	w.sectionTitle("Memórias e perfil executivo", "Fatos aprendidos, perfil core e entidades")
	if len(d.Memories) == 0 && len(d.CoreProfile) == 0 && len(d.Entities) == 0 {
		w.emptyNote("Sem memórias ou entidades neste período.")
		return
	}
	for _, cp := range d.CoreProfile {
		w.cardRow("Perfil: "+cp.Key, "", cp.Value)
	}
	for _, ent := range d.Entities {
		w.cardRow("Entidade: "+ent.Name, ent.Relation, "Atualizado em "+formatDateBR(ent.UpdatedAt))
	}
	for _, m := range d.Memories {
		w.cardRow(m.Content, m.Category, formatDateBR(m.CreatedAt))
	}
}

func (w *vitoPDFWriter) renderConversationsSection(d *domain.LGPDExportData) {
	w.sectionTitle("Conversas e WhatsApp", "Mensagens trocadas no período selecionado")
	if len(d.ChatMessages) == 0 && len(d.ConversationTurns) == 0 && len(d.WhatsAppMessages) == 0 {
		w.emptyNote("Sem conversas registradas neste período.")
		return
	}
	for _, cm := range d.ChatMessages {
		w.cardRow(cm.Sender+": "+truncateText(cm.Text, 75), formatDateTimeBR(cm.CreatedAt), cm.ActionPerformed)
	}
	for _, tu := range d.ConversationTurns {
		w.cardRow(tu.Channel+" · "+tu.Role, formatDateTimeBR(tu.CreatedAt), truncateText(tu.Content, 115))
	}
	for _, wm := range d.WhatsAppMessages {
		label := wm.ChatLabel
		if label == "" {
			label = wm.Sender
		}
		text := wm.Text
		if text == "" {
			text = wm.MediaText
		}
		w.cardRow("WhatsApp · "+label, formatDateTimeBR(wm.CreatedAt), truncateText(text, 115))
	}
}

func (w *vitoPDFWriter) renderOtherAndComplianceSection(d *domain.LGPDExportData) {
	w.sectionTitle("Artefatos, contatos, suporte e histórico LGPD", "Demais registros vinculados à conta")
	if len(d.Artifacts) == 0 && len(d.SyncedContacts) == 0 && len(d.SupportRequests) == 0 && len(d.AIContentReports) == 0 && len(d.ComplianceRequests) == 0 && len(d.Notifications) == 0 {
		w.emptyNote("Sem registros adicionais neste período.")
		return
	}
	for _, a := range d.Artifacts {
		w.cardRow("Artefato: "+a.Title, a.Kind, fmt.Sprintf("v%d · %s", a.Version, formatDateBR(a.CreatedAt)))
	}
	for _, n := range d.Notifications {
		w.cardRow("Notificação: "+n.Title, n.SourceDomain, formatDateTimeBR(n.CreatedAt))
	}
	for _, c := range d.SyncedContacts {
		name := c.SavedName
		if name == "" {
			name = c.ProfileName
		}
		w.cardRow("Contato: "+name, c.Source, c.Phone)
	}
	for _, sr := range d.SupportRequests {
		w.cardRow("Suporte: "+sr.Subject, sr.Status, truncateText(sr.Message, 110))
	}
	for _, rep := range d.AIContentReports {
		w.cardRow("Denúncia de IA", formatDateBR(rep.CreatedAt), rep.Reason)
	}
	for _, cr := range d.ComplianceRequests {
		w.cardRow("Solicitação LGPD: "+string(cr.Kind), cr.Status, formatDateTimeBR(cr.RequestedAt))
	}
}

func boolLabel(v bool) string {
	if v {
		return "Ativado"
	}
	return "Desativado"
}
