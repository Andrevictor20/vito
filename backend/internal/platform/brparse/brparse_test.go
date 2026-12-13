package brparse

import (
	"fmt"
	"strings"
	"testing"
)

func buildValidBankBoleto47(bankCurrency, free25, factor4, amount10 string) string {
	// Barcode 44 = bankCurrency(4) + dv(1) + factor(4) + amount(10) + free25(25)
	withoutDV := bankCurrency + factor4 + amount10 + free25
	generalDV := mod11Bank(withoutDV)

	c1Body := bankCurrency + free25[0:5]
	c2Body := free25[5:15]
	c3Body := free25[15:25]

	return fmt.Sprintf(
		"%s%d%s%d%s%d%d%s%s",
		c1Body, mod10(c1Body),
		c2Body, mod10(c2Body),
		c3Body, mod10(c3Body),
		generalDV,
		factor4, amount10,
	)
}

func buildValidUtilityBoleto48(segment string, currencyID byte, amount11 string, free25 string) string {
	// Barcode 44 = '8' + segment(1) + currencyID(1) + dvGeral(1) + amount11(11) + free25(29)
	withoutDV := "8" + segment + string(currencyID) + amount11 + free25
	useMod10 := currencyID == '6' || currencyID == '7'
	var genDV int
	if useMod10 {
		genDV = mod10(withoutDV)
	} else {
		genDV = mod11Utility(withoutDV)
	}
	barcode := "8" + segment + string(currencyID) + fmt.Sprintf("%d", genDV) + amount11 + free25
	var out strings.Builder
	for i := 0; i < 4; i++ {
		blk := barcode[i*11 : (i+1)*11]
		var dv int
		if useMod10 {
			dv = mod10(blk)
		} else {
			dv = mod11Utility(blk)
		}
		out.WriteString(blk)
		out.WriteByte(byte('0' + dv))
	}
	return out.String()
}

func TestMLY07_BoletoBancarioAndConcessionariaValidation(t *testing.T) {
	bankLine := buildValidBankBoleto47("2379", "3812860000000003000000040", "1300", "0000078000")
	formatted := fmt.Sprintf("Segue o boleto do condomínio: %s.%s %s.%s %s.%s %s %s",
		bankLine[0:5], bankLine[5:10],
		bankLine[10:15], bankLine[15:21],
		bankLine[21:26], bankLine[26:32],
		bankLine[32:33], bankLine[33:47],
	)

	boletos := ParseBoletos(formatted)
	if len(boletos) != 1 {
		t.Fatalf("esperava 1 boleto extraído, obteve %d", len(boletos))
	}
	b := boletos[0]
	if !b.Valid || b.Type != "bancario" || b.BankCode != "237" {
		t.Errorf("boleto bancário inválido: %+v", b)
	}
	if b.AmountCents != 78000 || b.Amount != 780.00 || b.DueDate == nil {
		t.Errorf("valor/vencimento incorreto: %+v", b)
	}

	// Adulterar 1 dígito deve invalidar
	corruptBank := bankLine[:9] + string(byte('0'+((int(bankLine[9]-'0')+1)%10))) + bankLine[10:]
	if _, ok := ParseBoletoLine(corruptBank); ok {
		t.Errorf("boleto bancário com DV adulterado deveria ser rejeitado")
	}

	utilLine := buildValidUtilityBoleto48("3", '6', "00000014590", "01234567890123456789012345678")
	uInfo, ok := ParseBoletoLine(utilLine)
	if !ok || !uInfo.Valid || uInfo.Type != "concessionaria" {
		t.Fatalf("boleto concessionária válido falhou: ok=%v info=%+v", ok, uInfo)
	}
	if uInfo.AmountCents != 14590 || uInfo.Amount != 145.90 {
		t.Errorf("valor concessionária incorreto: %+v", uInfo)
	}

	corruptUtil := utilLine[:47] + string(byte('0'+((int(utilLine[47]-'0')+1)%10)))
	if _, ok := ParseBoletoLine(corruptUtil); ok {
		t.Errorf("concessionária com DV adulterado deveria ser rejeitada")
	}
}

func TestMLY07_TrackingAndFlightRefs(t *testing.T) {
	msg := "Seu pedido saiu para entrega: AA123456789BR e transportadora BR240987654321Z. Check-in LATAM localizador K9X4P2 liberado!"
	tracks := ParseTrackingCodes(msg)
	if len(tracks) != 2 {
		t.Fatalf("esperava 2 códigos de rastreio, obteve %+v", tracks)
	}
	flights := ParseFlightRefs(msg)
	if len(flights) != 1 || flights[0].Locator != "K9X4P2" || flights[0].Airline != "LATAM" {
		t.Fatalf("localizador aéreo incorreto: %+v", flights)
	}
}
