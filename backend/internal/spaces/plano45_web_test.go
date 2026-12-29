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

func TestRenderHostHTML_CustomArtifactFullscreenClean(t *testing.T) {
	sp := &Space{
		ID:           "art-1",
		Slug:         "calc-app",
		OwnerID:      "u1",
		Kind:         KindCustomArtifact,
		Title:        "Calculadora",
		Visibility:   VisLinkGuest,
		ArtifactCode: `<!doctype html><html><body><h1>App</h1></body></html>`,
		StateJSON:    `{}`,
		StateVersion: 1,
	}
	out := RenderHostHTML(sp, false)
	for _, want := range []string{`sandbox="allow-scripts allow-forms"`, `window.VitoSpace`, `&lt;h1&gt;App&lt;/h1&gt;`} {
		if !strings.Contains(out, want) {
			t.Errorf("CustomArtifact deveria conter %q", want)
		}
	}
	for _, unwanted := range []string{`SEM INSTALAR`, `COLABORAÇÃO COMPARTILHADA`, `guestEmail`, `vito-frame-bar`, `allow-same-origin`} {
		if strings.Contains(out, unwanted) {
			t.Errorf("CustomArtifact não deveria conter poluição %q", unwanted)
		}
	}
}

func TestRenderHostHTML_TripNoWhiteBoxAndDarkColorScheme(t *testing.T) {
	sp := &Space{
		ID:           "sp-trip",
		Slug:         "plano-viagem-campos",
		OwnerID:      "u1",
		Kind:         KindTrip,
		Title:        "Plano Viagem Campos",
		Visibility:   VisLinkGuest,
		StateJSON:    `{"items":[{"id":"1","title":"Reservar pousada","done":false}]}`,
		StateVersion: 1,
	}
	out := RenderHostHTML(sp, false)
	for _, want := range []string{
		`&lt;meta name=&#34;color-scheme&#34; content=&#34;light dark&#34;&gt;`,
		`color-scheme:light dark`,
		`background:var(--surf)`,
		`vito-brand-pill`,
		`vito-actions-row`,
		`data-theme="graphite"`,
		`data-theme-set="graphite"`,
		`vito:theme`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("RenderHostHTML(Trip) deveria conter %q", want)
		}
	}
	if strings.Contains(WebDesignSystemCSS, "text-transform: uppercase") {
		t.Errorf("WebDesignSystemCSS não deveria usar text-transform: uppercase no DS v6")
	}
}
