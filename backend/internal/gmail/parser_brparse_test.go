package gmail

import (
	"fmt"
	"math"
	"testing"
)

func buildValidTestBoleto47(cents int64) string {
	// Monta código de barras de 44 dígitos e calcula DV geral (mod 11) + DVs dos 3 campos (mod 10)
	bank := "001"
	curr := "9"
	factor := "1000"
	amount := fmt.Sprintf("%010d", cents)
	free := "1234567890123456789012345" // 25 dígitos

	withoutDV := bank + curr + factor + amount + free // 43 dígitos
	weights := []int{2, 3, 4, 5, 6, 7, 8, 9}
	sum := 0
	for i := len(withoutDV) - 1; i >= 0; i-- {
		sum += int(withoutDV[i]-'0') * weights[(len(withoutDV)-1-i)%len(weights)]
	}
	dv := 11 - (sum % 11)
	if dv == 0 || dv == 10 || dv == 11 {
		dv = 1
	}

	mod10Digit := func(s string) string {
		tot := 0
		mult := 2
		for i := len(s) - 1; i >= 0; i-- {
			p := int(s[i]-'0') * mult
			if p > 9 {
				p = (p / 10) + (p % 10)
			}
			tot += p
			if mult == 2 {
				mult = 1
			} else {
				mult = 2
			}
		}
		d := (10 - (tot % 10)) % 10
		return fmt.Sprintf("%d", d)
	}

	c1 := bank + curr + free[0:5]
	c2 := free[5:15]
	c3 := free[15:25]
	return c1 + mod10Digit(c1) + c2 + mod10Digit(c2) + c3 + mod10Digit(c3) + fmt.Sprintf("%d", dv) + factor + amount
}

func TestParseBill_UsesBRParseForValidBoleto(t *testing.T) {
	line := buildValidTestBoleto47(15490)
	body := "Olá, segue seu boleto bancário para pagamento:\nLinha digitável: " + line

	bill := parseBill("msg-1", "Fatura de Internet", "Provedor <cobranca@isp.com.br>", body)
	if bill == nil {
		t.Fatalf("esperava boleto extraído")
	}
	if bill.Barcode != line {
		t.Fatalf("esperava barcode=%s, obteve %s", line, bill.Barcode)
	}
	if math.Abs(bill.AmountBRL-154.90) > 0.001 {
		t.Fatalf("esperava valor 154.90 extraído via brparse, obteve %.2f", bill.AmountBRL)
	}
	if bill.DueDate == nil {
		t.Fatalf("esperava DueDate preenchida via brparse")
	}
}
