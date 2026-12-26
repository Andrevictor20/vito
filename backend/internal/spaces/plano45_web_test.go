package spaces

import (
	"strings"
	"testing"
)

func TestRenderHostHTML_Plano45DesignSystemAndOpenGraph(t *testing.T) {
	sp := &Space{
		ID:           "sp-1",
		Slug:         "jantar-sexta",
		OwnerID:      "u1",
		Kind:         KindPoll,
		Title:        "Jantar de Sexta",
		Visibility:   VisLinkGuest,
		StateJSON:    `{"options":["Pizzaria","Japonês"],"votes":{"Pizzaria":["u1"]},"scheduled_at":"2026-12-30T23:00:00Z"}`,
		StateVersion: 2,
	}
	html := RenderHostHTML(sp, false)
	for _, want := range []string{
		`prefers-color-scheme: dark`,
		`--page: #efefef`,
		`og:title`,
		`Perguntar ao Vito`,
		`guestEmail`,
		`Geist`,
	} {
		if !strings.Contains(html, want) {
			t.Errorf("RenderHostHTML deveria conter %q", want)
		}
	}

	ics := RenderICS(sp)
	if !strings.Contains(ics, "DTSTART:20261230T230000Z") {
		t.Errorf("RenderICS deveria usar scheduled_at do state_json, obteve:\n%s", ics)
	}
}
