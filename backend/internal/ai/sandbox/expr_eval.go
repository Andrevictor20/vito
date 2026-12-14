package sandbox

import (
	"context"
	"fmt"
	"math"
	"strconv"
	"strings"
	"unicode"
)

const maxExprDepth = 64

type tokenKind int

const (
	tokEOF tokenKind = iota
	tokNumber
	tokIdent
	tokOp
	tokLParen
	tokRParen
	tokComma
)

type exprToken struct {
	kind tokenKind
	val  string
	num  float64
}

func tokenizeExpr(input string) ([]exprToken, error) {
	var tokens []exprToken
	i := 0
	for i < len(input) {
		ch := rune(input[i])
		if unicode.IsSpace(ch) {
			i++
			continue
		}
		if unicode.IsDigit(ch) || ch == '.' {
			start := i
			hasDot := false
			for i < len(input) {
				c := rune(input[i])
				if unicode.IsDigit(c) {
					i++
				} else if c == '.' && !hasDot {
					hasDot = true
					i++
				} else {
					break
				}
			}
			v, err := strconv.ParseFloat(input[start:i], 64)
			if err != nil {
				return nil, fmt.Errorf("número inválido '%s': %w", input[start:i], err)
			}
			tokens = append(tokens, exprToken{kind: tokNumber, num: v})
			continue
		}
		if unicode.IsLetter(ch) || ch == '_' {
			start := i
			for i < len(input) && (unicode.IsLetter(rune(input[i])) || unicode.IsDigit(rune(input[i])) || input[i] == '_') {
				i++
			}
			tokens = append(tokens, exprToken{kind: tokIdent, val: strings.ToLower(input[start:i])})
			continue
		}
		switch ch {
		case '+', '-', '*', '/', '^':
			tokens = append(tokens, exprToken{kind: tokOp, val: string(ch)})
		case '(':
			tokens = append(tokens, exprToken{kind: tokLParen})
		case ')':
			tokens = append(tokens, exprToken{kind: tokRParen})
		case ',':
			tokens = append(tokens, exprToken{kind: tokComma})
		default:
			return nil, fmt.Errorf("caractere não permitido na expressão: %q", ch)
		}
		i++
	}
	tokens = append(tokens, exprToken{kind: tokEOF})
	return tokens, nil
}

type exprParser struct {
	ctx    context.Context
	tokens []exprToken
	pos    int
	depth  int
}

func evalMathExpr(ctx context.Context, expr string) (float64, error) {
	if strings.TrimSpace(expr) == "" {
		return 0, fmt.Errorf("expressão matemática vazia")
	}
	tokens, err := tokenizeExpr(expr)
	if err != nil {
		return 0, err
	}
	p := &exprParser{ctx: ctx, tokens: tokens}
	val, err := p.parseAddSub()
	if err != nil {
		return 0, err
	}
	if p.peek().kind != tokEOF {
		return 0, fmt.Errorf("token inesperado ao final da expressão")
	}
	if math.IsNaN(val) || math.IsInf(val, 0) {
		return 0, fmt.Errorf("resultado matemático indefinido ou infinito")
	}
	return val, nil
}

func (p *exprParser) peek() exprToken {
	if p.pos >= len(p.tokens) {
		return exprToken{kind: tokEOF}
	}
	return p.tokens[p.pos]
}

func (p *exprParser) next() exprToken {
	t := p.peek()
	if p.pos < len(p.tokens) {
		p.pos++
	}
	return t
}

func (p *exprParser) enter() error {
	if p.ctx != nil {
		select {
		case <-p.ctx.Done():
			return p.ctx.Err()
		default:
		}
	}
	p.depth++
	if p.depth > maxExprDepth {
		return fmt.Errorf("expressão excedeu a profundidade máxima permitida (%d)", maxExprDepth)
	}
	return nil
}

func (p *exprParser) leave() {
	p.depth--
}

func (p *exprParser) parseAddSub() (float64, error) {
	if err := p.enter(); err != nil {
		return 0, err
	}
	defer p.leave()

	left, err := p.parseMulDiv()
	if err != nil {
		return 0, err
	}
	for p.peek().kind == tokOp && (p.peek().val == "+" || p.peek().val == "-") {
		op := p.next().val
		right, err := p.parseMulDiv()
		if err != nil {
			return 0, err
		}
		if op == "+" {
			left += right
		} else {
			left -= right
		}
	}
	return left, nil
}

func (p *exprParser) parseMulDiv() (float64, error) {
	left, err := p.parsePow()
	if err != nil {
		return 0, err
	}
	for p.peek().kind == tokOp && (p.peek().val == "*" || p.peek().val == "/") {
		op := p.next().val
		right, err := p.parsePow()
		if err != nil {
			return 0, err
		}
		if op == "*" {
			left *= right
		} else {
			if right == 0 {
				return 0, fmt.Errorf("divisão por zero")
			}
			left /= right
		}
	}
	return left, nil
}

func (p *exprParser) parsePow() (float64, error) {
	base, err := p.parseUnary()
	if err != nil {
		return 0, err
	}
	if p.peek().kind == tokOp && p.peek().val == "^" {
		p.next()
		exp, err := p.parsePow()
		if err != nil {
			return 0, err
		}
		return math.Pow(base, exp), nil
	}
	return base, nil
}

func (p *exprParser) parseUnary() (float64, error) {
	if p.peek().kind == tokOp && (p.peek().val == "-" || p.peek().val == "+") {
		op := p.next().val
		val, err := p.parseUnary()
		if err != nil {
			return 0, err
		}
		if op == "-" {
			return -val, nil
		}
		return val, nil
	}
	return p.parsePrimary()
}

func (p *exprParser) parsePrimary() (float64, error) {
	t := p.next()
	switch t.kind {
	case tokNumber:
		return t.num, nil
	case tokLParen:
		val, err := p.parseAddSub()
		if err != nil {
			return 0, err
		}
		if p.next().kind != tokRParen {
			return 0, fmt.Errorf("parêntese não fechado")
		}
		return val, nil
	case tokIdent:
		if p.peek().kind != tokLParen {
			switch t.val {
			case "pi":
				return math.Pi, nil
			case "e":
				return math.E, nil
			default:
				return 0, fmt.Errorf("identificador desconhecido '%s'", t.val)
			}
		}
		p.next() // '('
		var args []float64
		if p.peek().kind != tokRParen {
			for {
				arg, err := p.parseAddSub()
				if err != nil {
					return 0, err
				}
				args = append(args, arg)
				if p.peek().kind == tokComma {
					p.next()
					continue
				}
				break
			}
		}
		if p.next().kind != tokRParen {
			return 0, fmt.Errorf("parêntese da função '%s' não fechado", t.val)
		}
		return callSandboxFunc(t.val, args)
	default:
		return 0, fmt.Errorf("expressão malformada")
	}
}

func callSandboxFunc(name string, args []float64) (float64, error) {
	switch name {
	case "abs":
		if len(args) != 1 {
			return 0, fmt.Errorf("abs espera 1 argumento")
		}
		return math.Abs(args[0]), nil
	case "sqrt":
		if len(args) != 1 || args[0] < 0 {
			return 0, fmt.Errorf("sqrt espera 1 argumento >= 0")
		}
		return math.Sqrt(args[0]), nil
	case "pow":
		if len(args) != 2 {
			return 0, fmt.Errorf("pow espera 2 argumentos")
		}
		return math.Pow(args[0], args[1]), nil
	case "round":
		if len(args) == 1 {
			return math.Round(args[0]), nil
		}
		if len(args) == 2 {
			scale := math.Pow(10, args[1])
			return math.Round(args[0]*scale) / scale, nil
		}
		return 0, fmt.Errorf("round espera 1 ou 2 argumentos")
	case "min":
		if len(args) == 0 {
			return 0, fmt.Errorf("min espera ao menos 1 argumento")
		}
		m := args[0]
		for _, a := range args[1:] {
			if a < m {
				m = a
			}
		}
		return m, nil
	case "max":
		if len(args) == 0 {
			return 0, fmt.Errorf("max espera ao menos 1 argumento")
		}
		m := args[0]
		for _, a := range args[1:] {
			if a > m {
				m = a
			}
		}
		return m, nil
	case "compound":
		// compound(principal, rate, periods) -> principal * (1 + rate)^periods
		if len(args) != 3 {
			return 0, fmt.Errorf("compound espera 3 argumentos: principal, taxa, períodos")
		}
		return args[0] * math.Pow(1+args[1], args[2]), nil
	case "pmt":
		// pmt(principal, rate, periods) -> parcela fixa Tabela Price
		if len(args) != 3 || args[2] <= 0 {
			return 0, fmt.Errorf("pmt espera 3 argumentos: principal, taxa, períodos (> 0)")
		}
		p, r, n := args[0], args[1], args[2]
		if r == 0 {
			return p / n, nil
		}
		factor := math.Pow(1+r, n)
		return p * (r * factor) / (factor - 1), nil
	default:
		return 0, fmt.Errorf("função não permitida no sandbox: '%s'", name)
	}
}
