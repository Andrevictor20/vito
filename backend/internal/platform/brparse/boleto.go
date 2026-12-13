package brparse

import (
	"regexp"
	"strconv"
	"strings"
	"time"
)

// BoletoInfo representa um boleto bancário (47 dígitos) ou de concessionária (48 dígitos) validado.
type BoletoInfo struct {
	Type          string     `json:"type"` // "bancario" | "concessionaria"
	DigitableLine string     `json:"digitable_line"`
	Barcode       string     `json:"barcode"`
	BankCode      string     `json:"bank_code,omitempty"`
	AmountCents   int64      `json:"amount_cents"`
	Amount        float64    `json:"amount"`
	DueDate       *time.Time `json:"due_date,omitempty"`
	Valid         bool       `json:"valid"`
}

var reDigitSequence = regexp.MustCompile(`(?:\d[\d.\-\s]{45,60}\d)`)

// ParseBoletos extrai e valida todos os boletos (47 ou 48 dígitos) presentes em um texto livre.
func ParseBoletos(text string) []BoletoInfo {
	if strings.TrimSpace(text) == "" {
		return nil
	}
	matches := reDigitSequence.FindAllString(text, -1)
	seen := make(map[string]bool)
	var out []BoletoInfo
	for _, m := range matches {
		digits := onlyDigits(m)
		if len(digits) != 47 && len(digits) != 48 {
			continue
		}
		if seen[digits] {
			continue
		}
		if info, ok := ParseBoletoLine(digits); ok {
			seen[digits] = true
			out = append(out, info)
		}
	}
	return out
}

// ParseBoletoLine valida uma linha digitável (47 ou 48 dígitos) usando módulo 10 e módulo 11.
func ParseBoletoLine(raw string) (BoletoInfo, bool) {
	digits := onlyDigits(raw)
	switch len(digits) {
	case 47:
		return parseBankBoleto47(digits)
	case 48:
		return parseUtilityBoleto48(digits)
	default:
		return BoletoInfo{}, false
	}
}

func parseBankBoleto47(d string) (BoletoInfo, bool) {
	// Validação módulo 10 dos 3 campos da linha digitável
	if mod10(d[0:9]) != int(d[9]-'0') {
		return BoletoInfo{}, false
	}
	if mod10(d[10:20]) != int(d[20]-'0') {
		return BoletoInfo{}, false
	}
	if mod10(d[21:31]) != int(d[31]-'0') {
		return BoletoInfo{}, false
	}

	// Reconstrução do código de barras (44 dígitos) e validação do DV geral (módulo 11)
	barcode := d[0:4] + d[32:33] + d[33:47] + d[4:9] + d[10:20] + d[21:31]
	withoutDV := barcode[0:4] + barcode[5:44]
	if mod11Bank(withoutDV) != int(barcode[4]-'0') {
		return BoletoInfo{}, false
	}

	cents, _ := strconv.ParseInt(d[37:47], 10, 64)
	factor, _ := strconv.Atoi(d[33:37])
	due := resolveFebrabanDueDate(factor, time.Now())

	return BoletoInfo{
		Type:          "bancario",
		DigitableLine: d,
		Barcode:       barcode,
		BankCode:      d[0:3],
		AmountCents:   cents,
		Amount:        float64(cents) / 100.0,
		DueDate:       due,
		Valid:         true,
	}, true
}

func parseUtilityBoleto48(d string) (BoletoInfo, bool) {
	if d[0] != '8' {
		return BoletoInfo{}, false
	}
	currencyID := d[2]
	var useMod10 bool
	switch currencyID {
	case '6', '7':
		useMod10 = true
	case '8', '9':
		useMod10 = false
	default:
		return BoletoInfo{}, false
	}

	var barcodeBuilder strings.Builder
	for i := 0; i < 4; i++ {
		block := d[i*12 : i*12+11]
		dv := int(d[i*12+11] - '0')
		if useMod10 {
			if mod10(block) != dv {
				return BoletoInfo{}, false
			}
		} else {
			if mod11Utility(block) != dv {
				return BoletoInfo{}, false
			}
		}
		barcodeBuilder.WriteString(block)
	}
	barcode := barcodeBuilder.String()

	// Valida DV geral do código de barras (posição 3)
	withoutDV := barcode[0:3] + barcode[4:44]
	generalDV := int(barcode[3] - '0')
	if useMod10 {
		if mod10(withoutDV) != generalDV {
			return BoletoInfo{}, false
		}
	} else {
		if mod11Utility(withoutDV) != generalDV {
			return BoletoInfo{}, false
		}
	}

	var cents int64
	if currencyID == '6' || currencyID == '8' {
		cents, _ = strconv.ParseInt(barcode[4:15], 10, 64)
	}

	return BoletoInfo{
		Type:          "concessionaria",
		DigitableLine: d,
		Barcode:       barcode,
		AmountCents:   cents,
		Amount:        float64(cents) / 100.0,
		Valid:         true,
	}, true
}

func mod10(num string) int {
	sum := 0
	mult := 2
	for i := len(num) - 1; i >= 0; i-- {
		p := int(num[i]-'0') * mult
		if p >= 10 {
			p = (p / 10) + (p % 10)
		}
		sum += p
		if mult == 2 {
			mult = 1
		} else {
			mult = 2
		}
	}
	return (10 - (sum % 10)) % 10
}

func mod11Bank(num string) int {
	sum := 0
	weight := 2
	for i := len(num) - 1; i >= 0; i-- {
		sum += int(num[i]-'0') * weight
		weight++
		if weight > 9 {
			weight = 2
		}
	}
	dv := 11 - (sum % 11)
	if dv == 0 || dv == 10 || dv == 11 {
		return 1
	}
	return dv
}

func mod11Utility(num string) int {
	sum := 0
	weight := 2
	for i := len(num) - 1; i >= 0; i-- {
		sum += int(num[i]-'0') * weight
		weight++
		if weight > 9 {
			weight = 2
		}
	}
	rem := sum % 11
	if rem == 0 || rem == 1 {
		return 0
	}
	if rem == 10 {
		return 1
	}
	return 11 - rem
}

func resolveFebrabanDueDate(factor int, ref time.Time) *time.Time {
	if factor <= 0 {
		return nil
	}
	base1997 := time.Date(1997, 10, 7, 0, 0, 0, 0, time.UTC)
	rollover2025 := time.Date(2025, 2, 22, 0, 0, 0, 0, time.UTC)
	if !ref.Before(rollover2025) && factor >= 1000 {
		d := rollover2025.AddDate(0, 0, factor-1000)
		return &d
	}
	d := base1997.AddDate(0, 0, factor)
	return &d
}

func onlyDigits(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return b.String()
}
