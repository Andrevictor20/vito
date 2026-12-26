package adkengine

import (
	"encoding/json"
	"strings"
)

// PruneToolPayload remove deterministicamente campos ruidosos/nulos de payloads JSON
// de ferramentas (Gmail headers MIME, metadados verbosos do Notion, avatares, vazios)
// antes de gravar no histórico do LLM, reduzindo 60%–80% dos tokens.
func PruneToolPayload(toolkit string, raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return raw
	}
	var parsed any
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return raw
	}
	tk := strings.ToLower(strings.TrimSpace(toolkit))
	pruned := pruneValue(tk, parsed, 0)
	if pruned == nil {
		return json.RawMessage(`{}`)
	}
	out, err := json.Marshal(pruned)
	if err != nil {
		return raw
	}
	return out
}

func pruneValue(toolkit string, v any, depth int) any {
	if depth > 12 {
		return nil
	}
	switch x := v.(type) {
	case nil:
		return nil
	case string:
		s := strings.TrimSpace(x)
		if s == "" {
			return nil
		}
		if len(s) > 1200 {
			return s[:1200] + "…"
		}
		return x
	case []any:
		out := make([]any, 0, len(x))
		for _, item := range x {
			if p := pruneValue(toolkit, item, depth+1); p != nil {
				out = append(out, p)
			}
		}
		if len(out) == 0 {
			return nil
		}
		return out
	case map[string]any:
		out := make(map[string]any, len(x))
		for k, val := range x {
			if shouldDropKey(toolkit, k) {
				continue
			}
			if p := pruneValue(toolkit, val, depth+1); p != nil {
				out[k] = p
			}
		}
		if len(out) == 0 {
			return nil
		}
		return out
	default:
		return x
	}
}

func shouldDropKey(toolkit, key string) bool {
	k := strings.ToLower(strings.TrimSpace(key))
	switch k {
	case "avatar_url", "profile_image_url", "icon_url", "photo_url", "cover",
		"etag", "historyid", "internaldate", "sizeestimate", "raw",
		"created_by", "last_edited_by", "parent_object", "request_id", "next_cursor":
		return true
	}
	if toolkit == "gmail" {
		switch k {
		case "mimeType", "mimetype", "headers", "body_data", "parts_meta", "labelids", "label_ids", "thread_raw":
			return true
		}
	}
	if toolkit == "notion" {
		switch k {
		case "object", "archived", "in_trash", "public_url", "annotations", "href", "plain_text_raw", "rich_text_meta", "has_children":
			return true
		}
	}
	return false
}
