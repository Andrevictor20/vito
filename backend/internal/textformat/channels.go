// Package textformat converte Markdown padrão para a sintaxe de canais como WhatsApp e Telegram.
package textformat

import (
	"regexp"
	"strings"
)

var (
	reFencedBlock = regexp.MustCompile("(?s)```.*?```")
	reInlineCode  = regexp.MustCompile("`[^`\n]+`")
	reHeading     = regexp.MustCompile(`(?m)^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$`)
	reBoldStars   = regexp.MustCompile(`\*\*([^*\n]+?)\*\*`)
	reBoldUnder   = regexp.MustCompile(`__([^_\n]+?)__`)
	reStrike      = regexp.MustCompile(`~~([^~\n]+?)~~`)
	reLink        = regexp.MustCompile(`\[([^\]\n]+)\]\((https?://[^\s)]+)\)`)
	reBullet      = regexp.MustCompile(`(?m)^([ \t]*)[-*][ \t]+`)
	reMultiNL     = regexp.MustCompile(`\n{3,}`)
)

func transformOutsideCode(input string, fn func(string) string) string {
	if input == "" {
		return ""
	}
	var out strings.Builder
	fenced := reFencedBlock.FindAllStringIndex(input, -1)
	if len(fenced) == 0 {
		return transformOutsideInlineCode(input, fn)
	}
	last := 0
	for _, m := range fenced {
		if m[0] > last {
			out.WriteString(transformOutsideInlineCode(input[last:m[0]], fn))
		}
		out.WriteString(input[m[0]:m[1]])
		last = m[1]
	}
	if last < len(input) {
		out.WriteString(transformOutsideInlineCode(input[last:], fn))
	}
	return out.String()
}

func transformOutsideInlineCode(segment string, fn func(string) string) string {
	spans := reInlineCode.FindAllStringIndex(segment, -1)
	if len(spans) == 0 {
		return fn(segment)
	}
	var out strings.Builder
	last := 0
	for _, m := range spans {
		if m[0] > last {
			out.WriteString(fn(segment[last:m[0]]))
		}
		out.WriteString(segment[m[0]:m[1]])
		last = m[1]
	}
	if last < len(segment) {
		out.WriteString(fn(segment[last:]))
	}
	return out.String()
}

// FormatWhatsApp converte Markdown padrão para a sintaxe suportada pelo WhatsApp.
func FormatWhatsApp(input string) string {
	out := transformOutsideCode(input, func(s string) string {
		s = reHeading.ReplaceAllString(s, "*$1*")
		s = reBoldStars.ReplaceAllString(s, "*$1*")
		s = reBoldUnder.ReplaceAllString(s, "*$1*")
		s = reStrike.ReplaceAllString(s, "~$1~")
		s = reLink.ReplaceAllStringFunc(s, func(match string) string {
			parts := reLink.FindStringSubmatch(match)
			if len(parts) != 3 {
				return match
			}
			label := strings.TrimSpace(parts[1])
			url := strings.TrimSpace(parts[2])
			if label == "" || label == url {
				return url
			}
			return label + " (" + url + ")"
		})
		s = reBullet.ReplaceAllString(s, "${1}• ")
		return s
	})
	return strings.TrimSpace(reMultiNL.ReplaceAllString(out, "\n\n"))
}

// FormatTelegram converte Markdown padrão para o dialeto legado "Markdown" da Telegram Bot API.
func FormatTelegram(input string) string {
	out := transformOutsideCode(input, func(s string) string {
		s = reHeading.ReplaceAllString(s, "*$1*")
		s = reBoldStars.ReplaceAllString(s, "*$1*")
		s = reBoldUnder.ReplaceAllString(s, "*$1*")
		s = reStrike.ReplaceAllString(s, "$1")
		s = reBullet.ReplaceAllString(s, "${1}• ")
		return s
	})
	return strings.TrimSpace(reMultiNL.ReplaceAllString(out, "\n\n"))
}
