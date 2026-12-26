package sandbox

import (
	"testing"

	"github.com/andrevmp/vito/backend/internal/spaces"
)

func TestCollaborationDefaultsSuggestsMissingFields(t *testing.T) {
	state, sug := CollaborationDefaults(spaces.KindPoll, "Jantar da turma", nil, nil)
	if len(sug) == 0 {
		t.Fatalf("expected suggestions for poll without options")
	}
	if state["status"] != "open" {
		t.Fatalf("expected default poll status=open, got %v", state["status"])
	}

	stateWithOpts, sugWithOpts := CollaborationDefaults(spaces.KindPoll, "Jantar", []string{"Pizza", "Japa"}, nil)
	if len(sugWithOpts) != 0 {
		t.Fatalf("expected no missing-field suggestions when options provided, got %v", sugWithOpts)
	}
	opts, ok := stateWithOpts["options"].([]string)
	if !ok || len(opts) != 2 {
		t.Fatalf("expected 2 options stored, got %#v", stateWithOpts["options"])
	}

	tripState, tripSug := CollaborationDefaults(spaces.KindTrip, "Viagem pra praia", nil, nil)
	if len(tripSug) < 2 {
		t.Fatalf("expected trip suggestions for missing date/destination, got %v", tripSug)
	}
	if _, ok := tripState["items"]; !ok {
		t.Fatalf("expected items array initialized for trip")
	}
}
