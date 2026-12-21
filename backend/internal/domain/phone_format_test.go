package domain

import "testing"

func TestFormatBRPhone(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"", ""},
		{"   ", ""},
		{"11987654321", "(11) 98765-4321"},
		{"1133334444", "(11) 3333-4444"},
		{"5511987654321", "(11) 98765-4321"},
		{"+5511987654321", "(11) 98765-4321"},
		{"+55 (11) 3333-4444", "(11) 3333-4444"},
		{"011987654321", "(11) 98765-4321"},
		{"5511987654321@s.whatsapp.net", "(11) 98765-4321"},
		{"5511987654321:33@s.whatsapp.net", "(11) 98765-4321"},
		{"+14155550199", "+14155550199"},
		{"447911123456", "+447911123456"},
		{"João", "João"},
	}

	for _, tc := range cases {
		if got := FormatBRPhone(tc.in); got != tc.want {
			t.Errorf("FormatBRPhone(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}
