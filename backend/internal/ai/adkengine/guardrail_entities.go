package adkengine

import (
	"encoding/json"

	"github.com/andrevmp/vito/backend/internal/domain"
)

// ExtractedToolEntities agrupa entidades tipadas extraídas de ToolExecutionResult.Data.
type ExtractedToolEntities struct {
	ActionPerformed    string
	Event              *domain.Event
	Conflict           *domain.ConflictInfo
	Todo               *domain.Todo
	Trigger            *domain.Trigger
	Pending            *domain.PendingItem
	Booking            *domain.BookingType
	BookingURL         string
	BookingShortURL    string
	Meeting            *domain.MeetingWithDetails
	MeetingURL         string
	MeetingShortURL    string
	MeetingWhatsAppURL string
}

// Merge combina entidades recém-extraídas preservando campos já coletados no turno.
func (e *ExtractedToolEntities) Merge(other ExtractedToolEntities) {
	if other.ActionPerformed != "" {
		e.ActionPerformed = other.ActionPerformed
	}
	if other.Event != nil {
		e.Event = other.Event
	}
	if other.Conflict != nil {
		e.Conflict = other.Conflict
	}
	if other.Todo != nil {
		e.Todo = other.Todo
	}
	if other.Trigger != nil {
		e.Trigger = other.Trigger
	}
	if other.Pending != nil {
		e.Pending = other.Pending
	}
	if other.Booking != nil {
		e.Booking = other.Booking
	}
	if other.BookingURL != "" {
		e.BookingURL = other.BookingURL
	}
	if other.BookingShortURL != "" {
		e.BookingShortURL = other.BookingShortURL
	}
	if other.Meeting != nil {
		e.Meeting = other.Meeting
	}
	if other.MeetingURL != "" {
		e.MeetingURL = other.MeetingURL
	}
	if other.MeetingShortURL != "" {
		e.MeetingShortURL = other.MeetingShortURL
	}
	if other.MeetingWhatsAppURL != "" {
		e.MeetingWhatsAppURL = other.MeetingWhatsAppURL
	}
}

// ApplyToResponse preenche os campos estruturados da resposta unificada do chat.
func (e ExtractedToolEntities) ApplyToResponse(resp *domain.UnifiedAssistantResponse) {
	if resp == nil {
		return
	}
	if e.ActionPerformed != "" {
		resp.ActionPerformed = e.ActionPerformed
	}
	if e.Event != nil {
		resp.Event = e.Event
	}
	if e.Conflict != nil {
		resp.Conflict = e.Conflict
	}
	if e.Todo != nil {
		resp.Todo = e.Todo
	}
	if e.Trigger != nil {
		resp.Trigger = e.Trigger
	}
	if e.Pending != nil {
		resp.Pending = e.Pending
	}
	if e.Booking != nil {
		resp.Booking = e.Booking
	}
	if e.BookingURL != "" {
		resp.BookingURL = e.BookingURL
	}
	if e.BookingShortURL != "" {
		resp.BookingShortURL = e.BookingShortURL
	}
	if e.Meeting != nil {
		resp.Meeting = e.Meeting
	}
	if e.MeetingURL != "" {
		resp.MeetingURL = e.MeetingURL
	}
	if e.MeetingShortURL != "" {
		resp.MeetingShortURL = e.MeetingShortURL
	}
	if e.MeetingWhatsAppURL != "" {
		resp.MeetingWhatsAppURL = e.MeetingWhatsAppURL
	}
}

// ExtractToolEntities converte res.Data de qualquer toolset nas entidades tipadas do chat.
func ExtractToolEntities(operation string, data any) ExtractedToolEntities {
	out := ExtractedToolEntities{ActionPerformed: operation}
	if data == nil {
		return out
	}

	switch v := data.(type) {
	case *domain.Todo:
		out.Todo = v
		return out
	case domain.Todo:
		c := v
		out.Todo = &c
		return out
	case *domain.Event:
		out.Event = v
		return out
	case domain.Event:
		c := v
		out.Event = &c
		return out
	case *domain.Trigger:
		out.Trigger = v
		return out
	case domain.Trigger:
		c := v
		out.Trigger = &c
		return out
	case *domain.PendingItem:
		out.Pending = v
		return out
	case domain.PendingItem:
		c := v
		out.Pending = &c
		return out
	case *domain.BookingType:
		out.Booking = v
		return out
	case domain.BookingType:
		c := v
		out.Booking = &c
		return out
	case *domain.MeetingWithDetails:
		out.Meeting = v
		return out
	case *domain.ConflictInfo:
		out.Conflict = v
		return out
	}

	raw, err := json.Marshal(data)
	if err != nil {
		return out
	}
	var m map[string]json.RawMessage
	if err := json.Unmarshal(raw, &m); err != nil {
		return out
	}

	if b, ok := m["booking"]; ok {
		var bk domain.BookingType
		if json.Unmarshal(b, &bk) == nil && bk.ID != "" {
			out.Booking = &bk
		}
		if u, ok := m["booking_url"]; ok {
			_ = json.Unmarshal(u, &out.BookingURL)
		}
		if su, ok := m["booking_short_url"]; ok {
			_ = json.Unmarshal(su, &out.BookingShortURL)
		}
	}
	if eRaw, ok := m["event"]; ok {
		var ev domain.Event
		if json.Unmarshal(eRaw, &ev) == nil && ev.ID != "" {
			out.Event = &ev
		}
	}
	if cRaw, ok := m["conflict"]; ok {
		var cf domain.ConflictInfo
		if json.Unmarshal(cRaw, &cf) == nil && cf.HasConflict {
			out.Conflict = &cf
		}
	}
	if mRaw, ok := m["meeting"]; ok {
		var mt domain.MeetingWithDetails
		if json.Unmarshal(mRaw, &mt) == nil && mt.ID != "" {
			out.Meeting = &mt
		}
		if u, ok := m["meeting_url"]; ok {
			_ = json.Unmarshal(u, &out.MeetingURL)
		}
		if su, ok := m["meeting_short_url"]; ok {
			_ = json.Unmarshal(su, &out.MeetingShortURL)
		}
		if wu, ok := m["meeting_whatsapp_url"]; ok {
			_ = json.Unmarshal(wu, &out.MeetingWhatsAppURL)
		}
	}
	if pRaw, ok := m["pending"]; ok {
		var pd domain.PendingItem
		if json.Unmarshal(pRaw, &pd) == nil && pd.ID != "" {
			out.Pending = &pd
		}
	}

	switch operation {
	case "create_todo", "update_todo", "complete_todo":
		if out.Todo == nil {
			var td domain.Todo
			if json.Unmarshal(raw, &td) == nil && td.ID != "" {
				out.Todo = &td
			}
		}
	case "create_event", "update_event":
		if out.Event == nil {
			var ev domain.Event
			if json.Unmarshal(raw, &ev) == nil && ev.ID != "" {
				out.Event = &ev
			}
		}
	case "create_bot", "create_trigger":
		if out.Trigger == nil {
			var tr domain.Trigger
			if json.Unmarshal(raw, &tr) == nil && tr.ID != "" {
				out.Trigger = &tr
			}
		}
	case "create_booking_link":
		if out.Booking == nil {
			var bk domain.BookingType
			if json.Unmarshal(raw, &bk) == nil && bk.ID != "" {
				out.Booking = &bk
			}
		}
	}
	return out
}
