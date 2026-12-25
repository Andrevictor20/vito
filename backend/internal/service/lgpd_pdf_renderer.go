package service

import (
	"bytes"
	"fmt"
	"strings"
	"time"

	"github.com/go-pdf/fpdf"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// Paleta do Vito Design System (tema claro — leitura/impressão).
var (
	vitoInk   = [3]int{10, 10, 10}    // #0a0a0a
	vitoMuted = [3]int{102, 102, 102} // #666666
	vitoSurf  = [3]int{244, 244, 244} // #f4f4f4
	vitoLine  = [3]int{229, 229, 229} // #e5e5e5
	vitoBtn   = [3]int{236, 236, 236} // #ececec
)

type vitoPDFWriter struct {
	pdf *fpdf.Fpdf
	tr  func(string) string
}

func (w *vitoPDFWriter) t(s string) string {
	return w.tr(sanitizePDFText(s))
}

func sanitizePDFText(s string) string {
	s = strings.ReplaceAll(s, "\r\n", " ")
	s = strings.ReplaceAll(s, "\n", " ")
	s = strings.ReplaceAll(s, "\t", " ")
	return strings.TrimSpace(s)
}

func truncateText(s string, max int) string {
	s = sanitizePDFText(s)
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return string(r[:max-1]) + "…"
}

func formatBRL(v float64) string {
	neg := v < 0
	if neg {
		v = -v
	}
	intPart := int64(v)
	fracPart := int((v - float64(intPart))*100 + 0.5)
	if fracPart >= 100 {
		intPart++
		fracPart -= 100
	}
	s := fmt.Sprintf("%d", intPart)
	var grouped strings.Builder
	for i, ch := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			grouped.WriteByte('.')
		}
		grouped.WriteRune(ch)
	}
	out := fmt.Sprintf("R$ %s,%02d", grouped.String(), fracPart)
	if neg {
		return "-" + out
	}
	return out
}

func formatDateBR(t time.Time) string {
	if t.IsZero() {
		return "—"
	}
	return t.Local().Format("02/01/2006")
}

func formatDateTimeBR(t time.Time) string {
	if t.IsZero() {
		return "—"
	}
	return t.Local().Format("02/01/2006 15:04")
}

func (w *vitoPDFWriter) ensureSpace(h float64) {
	_, pageH := w.pdf.GetPageSize()
	if w.pdf.GetY()+h > pageH-22 {
		w.pdf.AddPage()
	}
}

func (w *vitoPDFWriter) sectionTitle(title, subtitle string) {
	w.ensureSpace(22)
	w.pdf.Ln(4)
	w.pdf.SetFont("Helvetica", "B", 13)
	w.pdf.SetTextColor(vitoInk[0], vitoInk[1], vitoInk[2])
	w.pdf.CellFormat(0, 7, w.t(title), "", 1, "L", false, 0, "")
	if subtitle != "" {
		w.pdf.SetFont("Helvetica", "", 8.5)
		w.pdf.SetTextColor(vitoMuted[0], vitoMuted[1], vitoMuted[2])
		w.pdf.CellFormat(0, 4.5, w.t(subtitle), "", 1, "L", false, 0, "")
	}
	w.pdf.SetDrawColor(vitoLine[0], vitoLine[1], vitoLine[2])
	w.pdf.SetLineWidth(0.3)
	y := w.pdf.GetY() + 1.5
	w.pdf.Line(15, y, 195, y)
	w.pdf.Ln(4)
}

func (w *vitoPDFWriter) emptyNote(msg string) {
	w.ensureSpace(10)
	w.pdf.SetFillColor(vitoSurf[0], vitoSurf[1], vitoSurf[2])
	w.pdf.SetTextColor(vitoMuted[0], vitoMuted[1], vitoMuted[2])
	w.pdf.SetFont("Helvetica", "I", 9)
	w.pdf.CellFormat(180, 9, w.t("  "+msg), "", 1, "L", true, 0, "")
	w.pdf.Ln(2)
}

func (w *vitoPDFWriter) kvRow(label, value string) {
	w.ensureSpace(7)
	w.pdf.SetFont("Helvetica", "B", 9)
	w.pdf.SetTextColor(vitoMuted[0], vitoMuted[1], vitoMuted[2])
	w.pdf.CellFormat(50, 6, w.t(label), "", 0, "L", false, 0, "")
	w.pdf.SetFont("Helvetica", "", 9)
	w.pdf.SetTextColor(vitoInk[0], vitoInk[1], vitoInk[2])
	w.pdf.MultiCell(130, 6, w.t(value), "", "L", false)
}

func (w *vitoPDFWriter) cardRow(left, right, sub string) {
	w.ensureSpace(14)
	startX := 15.0
	startY := w.pdf.GetY()
	boxH := 8.0
	if sub != "" {
		boxH = 12.5
	}
	w.pdf.SetFillColor(vitoSurf[0], vitoSurf[1], vitoSurf[2])
	w.pdf.RoundedRect(startX, startY, 180, boxH, 2.0, "1234", "F")

	w.pdf.SetXY(startX+3.5, startY+1.5)
	w.pdf.SetFont("Helvetica", "B", 9)
	w.pdf.SetTextColor(vitoInk[0], vitoInk[1], vitoInk[2])
	w.pdf.CellFormat(125, 4.8, w.t(truncateText(left, 82)), "", 0, "L", false, 0, "")
	if right != "" {
		w.pdf.SetFont("Helvetica", "B", 9)
		w.pdf.CellFormat(48, 4.8, w.t(truncateText(right, 30)), "", 0, "R", false, 0, "")
	}
	if sub != "" {
		w.pdf.SetXY(startX+3.5, startY+6.4)
		w.pdf.SetFont("Helvetica", "", 8)
		w.pdf.SetTextColor(vitoMuted[0], vitoMuted[1], vitoMuted[2])
		w.pdf.CellFormat(172, 4.5, w.t(truncateText(sub, 118)), "", 0, "L", false, 0, "")
	}
	w.pdf.SetY(startY + boxH + 1.8)
}

func (w *vitoPDFWriter) kpiGrid(items [][2]string) {
	cols := 4
	cardW := 42.75
	gap := 3.0
	cardH := 18.0
	for i := 0; i < len(items); i += cols {
		w.ensureSpace(cardH + 4)
		y := w.pdf.GetY()
		for c := 0; c < cols && i+c < len(items); c++ {
			x := 15.0 + float64(c)*(cardW+gap)
			w.pdf.SetFillColor(vitoSurf[0], vitoSurf[1], vitoSurf[2])
			w.pdf.RoundedRect(x, y, cardW, cardH, 2.5, "1234", "F")
			w.pdf.SetXY(x+3, y+3)
			w.pdf.SetFont("Helvetica", "", 7.5)
			w.pdf.SetTextColor(vitoMuted[0], vitoMuted[1], vitoMuted[2])
			w.pdf.CellFormat(cardW-6, 4.5, w.t(items[i+c][0]), "", 0, "L", false, 0, "")
			w.pdf.SetXY(x+3, y+8.2)
			w.pdf.SetFont("Helvetica", "B", 12)
			w.pdf.SetTextColor(vitoInk[0], vitoInk[1], vitoInk[2])
			w.pdf.CellFormat(cardW-6, 6.5, w.t(items[i+c][1]), "", 0, "L", false, 0, "")
		}
		w.pdf.SetY(y + cardH + gap)
	}
}

// RenderLGPDExportPDF gera um documento PDF estilizado no Vito Design System contendo os dados do usuário.
func RenderLGPDExportPDF(bundle *domain.LGPDExportBundle) ([]byte, error) {
	pdf := fpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(15, 16, 15)
	pdf.SetAutoPageBreak(true, 18)
	pdf.AliasNbPages("{nb}")

	tr := pdf.UnicodeTranslatorFromDescriptor("")
	w := &vitoPDFWriter{pdf: pdf, tr: tr}

	pdf.SetFooterFunc(func() {
		pdf.SetY(-12)
		pdf.SetDrawColor(vitoLine[0], vitoLine[1], vitoLine[2])
		pdf.SetLineWidth(0.2)
		pdf.Line(15, pdf.GetY(), 195, pdf.GetY())
		pdf.SetY(-10)
		pdf.SetFont("Helvetica", "", 7.5)
		pdf.SetTextColor(vitoMuted[0], vitoMuted[1], vitoMuted[2])
		pdf.CellFormat(135, 5, w.t("Vito · Relatório de Privacidade (LGPD) — Credenciais e segredos omitidos por segurança"), "", 0, "L", false, 0, "")
		pdf.CellFormat(45, 5, w.t(fmt.Sprintf("Página %d de {nb}", pdf.PageNo())), "", 0, "R", false, 0, "")
	})

	// Página 1: Capa + Resumo Executivo
	pdf.AddPage()
	w.renderCover(bundle)
	w.renderExecutiveSummary(bundle)

	// Seções por domínio
	w.renderAccountSection(&bundle.Data)
	w.renderFinanceSection(&bundle.Data)
	w.renderAgendaSection(&bundle.Data)
	w.renderTodosAndBotsSection(&bundle.Data)
	w.renderMemoryAndEntitiesSection(&bundle.Data)
	w.renderConversationsSection(&bundle.Data)
	w.renderOtherAndComplianceSection(&bundle.Data)

	var buf bytes.Buffer
	if err := pdf.Output(&buf); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
