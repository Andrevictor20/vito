package adkengine

import (
	"testing"

	"github.com/andrevmp/vito/backend/internal/domain"
)

func TestInferUntrustedTaintSource(t *testing.T) {
	cases := []struct {
		toolset string
		op      string
		want    bool
	}{
		{"web_reader", "web_reader", true},
		{"web_search", "web_search", true},
		{"browser_automation", "browser_open", true},
		{"whatsapp", "search_messages", true},
		{"whatsapp", "recent_chats", true},
		{"gmail", "list_messages", true},
		{"outlook", "read_email", true},
		{"telegram", "list_messages", true},
		{"slack", "get_channel_history", true},
		{"connected_apps_hub", "invoke_actions", true},
		{"finance", "get_summary", false},
		{"calendar", "list_events", false},
		{"gmail", "send_email", false},
	}

	for _, tc := range cases {
		_, got := inferUntrustedTaintSource(tc.toolset, tc.op)
		if got != tc.want {
			t.Errorf("inferUntrustedTaintSource(%q, %q) = %v, want %v", tc.toolset, tc.op, got, tc.want)
		}
	}
}

func TestIsSentinelSensitiveWrite(t *testing.T) {
	cases := []struct {
		toolset string
		op      string
		isWrite bool
		params  string
		want    bool
	}{
		{string(domain.ToolsetWhatsApp), "send_message", true, `{}`, true},
		{string(domain.ToolsetGmail), "send_email", true, `{}`, true},
		{string(domain.ToolsetSlack), "slack_post_message", true, `{}`, true},
		{string(domain.ToolsetFinance), "upsert_spending_limit", true, `{}`, true},
		{string(domain.ToolsetFinance), "create_budget", true, `{}`, true},
		{string(domain.ToolsetFinance), "create_goal", true, `{}`, true},
		{string(domain.ToolsetConnectedAppsHub), "invoke_actions", false, `{"calls":[{"action_id":"composio:COMPOSIO_MULTI_EXECUTE_TOOL"}]}`, true},
		{string(domain.ToolsetFinance), "get_summary", false, `{}`, false},
		{string(domain.ToolsetCalendar), "list_events", false, `{}`, false},
	}

	for _, tc := range cases {
		got := isSentinelSensitiveWrite(tc.toolset, tc.op, tc.isWrite, []byte(tc.params))
		if got != tc.want {
			t.Errorf("isSentinelSensitiveWrite(%q, %q, %v, %s) = %v, want %v", tc.toolset, tc.op, tc.isWrite, tc.params, got, tc.want)
		}
	}
}
