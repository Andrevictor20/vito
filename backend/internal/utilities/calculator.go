package utilities

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// EvaluateExpression avalia com segurança expressões matemáticas e funções financeiras/datas em Go puro.
func EvaluateExpression(expr string) (float64, string, error) {
	trimmed := strings.TrimSpace(expr)
	if trimmed == "" {
		return 0, "", fmt.Errorf("expressão vazia")
	}
	if len(trimmed) > 400 {
		return 0, "", fmt.Errorf("expressão muito longa")
	}

	p := &exprParser{input: trimmed}
	val, err := p.parseExpr()
	if err != nil {
		return 0, "", err
	}
	p.skipSpaces()
	if p.pos < len(p.input) {
		return 0, "", fmt.Errorf("caractere inesperado %q na posição %d", string(p.input[p.pos]), p.pos)
	}
	if math.IsNaN(val) || math.IsInf(val, 0) {
		return 0, "", fmt.Errorf("resultado numérico inválido (infinito ou indefinido)")
	}
	return val, formatCalcResult(val), nil
}

type exprParser struct {
	input string
	pos   int
}

func (p *exprParser) skipSpaces() {
	for p.pos < len(p.input) && unicode.IsSpace(rune(p.input[p.pos])) {
		p.pos++
	}
}

func (p *exprParser) peek() byte {
	p.skipSpaces()
	if p.pos >= len(p.input) {
		return 0
	}
	return p.input[p.pos]
}

func (p *exprParser) parseExpr() (float64, error) {
	left, err := p.parseTerm()
	if err != nil {
		return 0, err
	}
	for {
		op := p.peek()
		if op != '+' && op != '-' {
			break
		}
		p.pos++
		right, err := p.parseTerm()
		if err != nil {
			return 0, err
		}
		if op == '+' {
			left += right
		} else {
			left -= right
		}
	}
	return left, nil
}

func (p *exprParser) parseTerm() (float64, error) {
	left, err := p.parsePower()
	if err != nil {
		return 0, err
	}
	for {
		op := p.peek()
		if op != '*' && op != '/' && op != '%' {
			break
		}
		p.pos++
		right, err := p.parsePower()
		if err != nil {
			return 0, err
		}
		switch op {
		case '*':
			left *= right
		case '/':
			if right == 0 {
				return 0, fmt.Errorf("divisão por zero")
			}
			left /= right
		case '%':
			if right == 0 {
				return 0, fmt.Errorf("módulo por zero")
			}
			left = math.Mod(left, right)
		}
	}
	return left, nil
}

func (p *exprParser) parsePower() (float64, error) {
	base, err := p.parseUnary()
	if err != nil {
		return 0, err
	}
	if p.peek() == '^' {
		p.pos++
		exp, err := p.parsePower()
		if err != nil {
			return 0, err
		}
		if math.Abs(exp) > 1000 {
			return 0, fmt.Errorf("expoente fora do limite permitido")
		}
		return math.Pow(base, exp), nil
	}
	return base, nil
}

func (p *exprParser) parseUnary() (float64, error) {
	switch p.peek() {
	case '+':
		p.pos++
		return p.parseUnary()
	case '-':
		p.pos++
		v, err := p.parseUnary()
		return -v, err
	default:
		return p.parsePrimary()
	}
}

func (p *exprParser) parsePrimary() (float64, error) {
	ch := p.peek()
	if ch == '(' {
		p.pos++
		v, err := p.parseExpr()
		if err != nil {
			return 0, err
		}
		if p.peek() != ')' {
			return 0, fmt.Errorf("parêntese de fechamento esperado")
		}
		p.pos++
		return v, nil
	}

	if unicode.IsLetter(rune(ch)) {
		return p.parseFunctionOrConst()
	}

	start := p.pos
	hasDot := false
	for p.pos < len(p.input) {
		c := p.input[p.pos]
		if c >= '0' && c <= '9' {
			p.pos++
		} else if c == '.' && !hasDot {
			hasDot = true
			p.pos++
		} else {
			break
		}
	}
	if start == p.pos {
		return 0, fmt.Errorf("número ou função esperada na posição %d", p.pos)
	}
	numStr := p.input[start:p.pos]
	val, err := strconv.ParseFloat(numStr, 64)
	if err != nil {
		return 0, fmt.Errorf("número inválido %q: %w", numStr, err)
	}
	if p.peek() == '%' {
		// Só consome '%' como sufixo percentual quando não houver operando logo após (ou antes de operador/fim).
		nextPos := p.pos + 1
		for nextPos < len(p.input) && unicode.IsSpace(rune(p.input[nextPos])) {
			nextPos++
		}
		if nextPos >= len(p.input) || strings.ContainsRune("+-*/^)", rune(p.input[nextPos])) {
			p.pos++
			val /= 100.0
		}
	}
	return val, nil
}

func (p *exprParser) parseFunctionOrConst() (float64, error) {
	start := p.pos
	for p.pos < len(p.input) && (unicode.IsLetter(rune(p.input[p.pos])) || unicode.IsDigit(rune(p.input[p.pos])) || p.input[p.pos] == '_') {
		p.pos++
	}
	name := strings.ToLower(p.input[start:p.pos])
	switch name {
	case "pi":
		return math.Pi, nil
	case "e":
		return math.E, nil
	}

	if p.peek() != '(' {
		return 0, fmt.Errorf("identificador desconhecido %q", name)
	}
	p.pos++ // consome '('

	if name == "dias_entre" {
		rawArgs, err := p.readRawArgsUntilParen()
		if err != nil {
			return 0, err
		}
		parts := strings.Split(rawArgs, ",")
		if len(parts) != 2 {
			return 0, fmt.Errorf("dias_entre exige 2 datas (YYYY-MM-DD, YYYY-MM-DD)")
		}
		d1, err1 := time.Parse("2006-01-02", strings.TrimSpace(strings.Trim(parts[0], `"'`)))
		d2, err2 := time.Parse("2006-01-02", strings.TrimSpace(strings.Trim(parts[1], `"'`)))
		if err1 != nil || err2 != nil {
			return 0, fmt.Errorf("datas inválidas em dias_entre; use YYYY-MM-DD")
		}
		return math.Abs(d2.Sub(d1).Hours() / 24), nil
	}

	var args []float64
	if p.peek() != ')' {
		for {
			arg, err := p.parseExpr()
			if err != nil {
				return 0, err
			}
			args = append(args, arg)
			if p.peek() == ',' {
				p.pos++
				continue
			}
			break
		}
	}
	if p.peek() != ')' {
		return 0, fmt.Errorf("')' esperado após argumentos de %s", name)
	}
	p.pos++

	switch name {
	case "sqrt":
		if len(args) != 1 || args[0] < 0 {
			return 0, fmt.Errorf("sqrt exige 1 número não negativo")
		}
		return math.Sqrt(args[0]), nil
	case "abs":
		if len(args) != 1 {
			return 0, fmt.Errorf("abs exige 1 argumento")
		}
		return math.Abs(args[0]), nil
	case "round":
		if len(args) != 1 {
			return 0, fmt.Errorf("round exige 1 argumento")
		}
		return math.Round(args[0]), nil
	case "juros_compostos":
		if len(args) != 3 {
			return 0, fmt.Errorf("juros_compostos(principal, taxa, periodos) exige 3 argumentos")
		}
		return args[0] * math.Pow(1+args[1], args[2]), nil
	case "parcela":
		if len(args) != 3 || args[2] <= 0 {
			return 0, fmt.Errorf("parcela(valor, taxa, n) exige 3 argumentos com n > 0")
		}
		v, r, n := args[0], args[1], args[2]
		if r == 0 {
			return v / n, nil
		}
		return v * (r * math.Pow(1+r, n)) / (math.Pow(1+r, n) - 1), nil
	default:
		return 0, fmt.Errorf("função %q não suportada", name)
	}
}

func (p *exprParser) readRawArgsUntilParen() (string, error) {
	start := p.pos
	for p.pos < len(p.input) && p.input[p.pos] != ')' {
		p.pos++
	}
	if p.pos >= len(p.input) {
		return "", fmt.Errorf("')' esperado")
	}
	res := p.input[start:p.pos]
	p.pos++
	return res, nil
}

func formatCalcResult(v float64) string {
	if math.Abs(v-math.Round(v)) < 1e-9 {
		return strconv.FormatInt(int64(math.Round(v)), 10)
	}
	return strings.TrimRight(strings.TrimRight(fmt.Sprintf("%.6f", v), "0"), ".")
}
