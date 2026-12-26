package adkengine

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestJSONPruner_ReducesGmailAndNotionAtLeast60Percent(t *testing.T) {
	gmailRaw := json.RawMessage(`{
		"id": "msg_1",
		"subject": "Fatura Stripe",
		"snippet": "Sua fatura venceu",
		"historyId": "99887766",
		"internalDate": "1735150000000",
		"sizeEstimate": 45201,
		"labelIds": ["INBOX", "IMPORTANT", "CATEGORY_UPDATES"],
		"mimeType": "multipart/alternative",
		"headers": [
			{"name": "Received", "value": "from mail.stripe.com by mx.google.com with ESMTPS id abcdefghijklmnopqrstuvwxyz1234567890"},
			{"name": "DKIM-Signature", "value": "v=1; a=rsa-sha256; c=relaxed/relaxed; d=stripe.com; s=2026; bh=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=; b=BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=="},
			{"name": "X-Google-SMTP-Source", "value": "AGHT+IEabcdefghijklmnopqrstuvwxyz0123456789abcdefghijklmnopqrstuvwxyz"}
		],
		"body_data": "UEhPVERBVEEgUEhPVERBVEEgUEhPVERBVEEgUEhPVERBVEE=",
		"raw": ""
	}`)

	pruned := PruneToolPayload("gmail", gmailRaw)
	ratio := float64(len(pruned)) / float64(len(gmailRaw))
	if ratio > 0.40 {
		t.Fatalf("poda Gmail deve reduzir >= 60%% (ficou %.1f%%): %s", ratio*100, string(pruned))
	}
	if !strings.Contains(string(pruned), "Fatura Stripe") {
		t.Fatalf("poda removeu campo útil: %s", string(pruned))
	}

	notionRaw := json.RawMessage(`{
		"object": "page",
		"id": "pg_1",
		"title": "Ata de Produto",
		"archived": false,
		"in_trash": false,
		"public_url": null,
		"has_children": true,
		"cover": {"type": "external", "external": {"url": "https://cdn.example.com/huge-cover-image-banner.png"}},
		"created_by": {"object": "user", "id": "u_1234567890", "avatar_url": "https://cdn.example.com/avatar.png"},
		"last_edited_by": {"object": "user", "id": "u_9876543210", "avatar_url": "https://cdn.example.com/avatar2.png"},
		"annotations": {"bold": false, "italic": false, "strikethrough": false, "underline": false, "code": false, "color": "default"},
		"rich_text_meta": {"length": 420, "hash": "abcdef1234567890abcdef1234567890"}
	}`)
	prunedNotion := PruneToolPayload("notion", notionRaw)
	ratioN := float64(len(prunedNotion)) / float64(len(notionRaw))
	if ratioN > 0.40 {
		t.Fatalf("poda Notion deve reduzir >= 60%% (ficou %.1f%%): %s", ratioN*100, string(prunedNotion))
	}
}

func TestCallbacksVito2_ForcedToolkitApproveFirstAndSelfHealing(t *testing.T) {
	// Bloqueio de toolkit fora do escopo travado
	d1 := EvaluateBeforeToolV2("notion", "linear", "create_issue", false)
	if d1.Allowed || !strings.Contains(d1.SyntheticText, "notion") {
		t.Fatalf("esperava bloqueio fora do forced_toolkit: %+v", d1)
	}

	// approve_first emite proposta sem executar
	d2 := EvaluateBeforeToolV2("gmail", "gmail", "send_email", true)
	if d2.Allowed || !d2.EmitApproval || d2.SyntheticText != "Aguardando aprovação do usuário" {
		t.Fatalf("esperava emissão de aprovação: %+v", d2)
	}

	// Progresso vivo
	d3 := EvaluateBeforeToolV2("googlecalendar", "googlecalendar", "list_events", false)
	if !d3.Allowed || d3.ProgressLabel != "Checando Google Agenda..." {
		t.Fatalf("esperava progresso vivo: %+v", d3)
	}

	// Self-healing em 404
	aft := ProcessAfterToolV2("notion", 404, json.RawMessage(`{"error":"not found"}`))
	if !aft.InvalidateEntity || aft.ToolkitUsed != "notion" {
		t.Fatalf("esperava invalidação de entidade em 404: %+v", aft)
	}
}
