package gworkspace

import (
	"regexp"
	"strings"
)

var boldMarkerRe = regexp.MustCompile(`\*\*(.+?)\*\*`)

// MarkdownToDocsRequests converte Markdown simples (#/##/###, listas, parágrafos e **negrito**)
// em requests de batchUpdate da Google Docs API v1 a partir do índice inicial informado.
func MarkdownToDocsRequests(markdown string, startIndex int) []map[string]any {
	if startIndex < 1 {
		startIndex = 1
	}
	normalized := strings.ReplaceAll(strings.TrimSpace(markdown), "\r\n", "\n")
	if normalized == "" {
		return nil
	}

	lines := strings.Split(normalized, "\n")
	var requests []map[string]any
	cursor := startIndex

	for _, rawLine := range lines {
		line := strings.TrimSpace(rawLine)
		if line == "" {
			continue
		}

		namedStyle := "NORMAL_TEXT"
		isBullet := false
		switch {
		case strings.HasPrefix(line, "### "):
			namedStyle = "HEADING_3"
			line = strings.TrimSpace(strings.TrimPrefix(line, "### "))
		case strings.HasPrefix(line, "## "):
			namedStyle = "HEADING_2"
			line = strings.TrimSpace(strings.TrimPrefix(line, "## "))
		case strings.HasPrefix(line, "# "):
			namedStyle = "HEADING_1"
			line = strings.TrimSpace(strings.TrimPrefix(line, "# "))
		case strings.HasPrefix(line, "- ") || strings.HasPrefix(line, "* "):
			isBullet = true
			line = strings.TrimSpace(line[2:])
		}

		cleanText, boldRanges := stripBoldSpans(line)
		fullLine := cleanText + "\n"
		lineStart := cursor
		lineEnd := cursor + utf16Len(fullLine)

		requests = append(requests, map[string]any{
			"insertText": map[string]any{
				"location": map[string]any{"index": lineStart},
				"text":     fullLine,
			},
		})

		if namedStyle != "NORMAL_TEXT" {
			requests = append(requests, map[string]any{
				"updateParagraphStyle": map[string]any{
					"range": map[string]any{
						"startIndex": lineStart,
						"endIndex":   lineEnd,
					},
					"paragraphStyle": map[string]any{"namedStyleType": namedStyle},
					"fields":         "namedStyleType",
				},
			})
		}

		if isBullet {
			requests = append(requests, map[string]any{
				"createParagraphBullets": map[string]any{
					"range": map[string]any{
						"startIndex": lineStart,
						"endIndex":   lineEnd,
					},
					"bulletPreset": "BULLET_DISC_CIRCLE_SQUARE",
				},
			})
		}

		for _, br := range boldRanges {
			requests = append(requests, map[string]any{
				"updateTextStyle": map[string]any{
					"range": map[string]any{
						"startIndex": lineStart + br[0],
						"endIndex":   lineStart + br[1],
					},
					"textStyle": map[string]any{"bold": true},
					"fields":    "bold",
				},
			})
		}

		cursor = lineEnd
	}
	return requests
}

func stripBoldSpans(line string) (string, [][2]int) {
	matches := boldMarkerRe.FindAllStringSubmatchIndex(line, -1)
	if len(matches) == 0 {
		return line, nil
	}
	var out strings.Builder
	var ranges [][2]int
	last := 0
	for _, m := range matches {
		out.WriteString(line[last:m[0]])
		start := utf16Len(out.String())
		inner := line[m[2]:m[3]]
		out.WriteString(inner)
		end := utf16Len(out.String())
		if end > start {
			ranges = append(ranges, [2]int{start, end})
		}
		last = m[1]
	}
	out.WriteString(line[last:])
	return out.String(), ranges
}

func utf16Len(s string) int {
	n := 0
	for _, r := range s {
		if r > 0xFFFF {
			n += 2
		} else {
			n++
		}
	}
	return n
}
