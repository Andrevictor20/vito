package handler

import "time"

// SlowDelegateNoticeThreshold is the wait duration after which a brief spoken
// filler should be emitted while delegating a slow tool or backend turn.
const SlowDelegateNoticeThreshold = 1500 * time.Millisecond

// SlowDelegateFillerText is the natural PT-BR notice spoken when delegation runs slow.
const SlowDelegateFillerText = "Só um segundo, tô conferindo aqui..."

// ShouldEmitSlowDelegateNotice reports whether a delegation wait has reached
// the threshold to play SlowDelegateFillerText.
func ShouldEmitSlowDelegateNotice(elapsed time.Duration) bool {
	return elapsed >= SlowDelegateNoticeThreshold
}

// BuildGeminiLive2CadenceDirective returns a concise PT-BR instruction tuning
// Gemini Live 2 for natural pauses/VAD, instant barge-in readiness, and short spoken turns.
func BuildGeminiLive2CadenceDirective() string {
	return "Cadência de voz (Live): respeite pausas naturais do usuário antes de responder (VAD paciente), interrompa sua fala imediatamente se houver barge-in e mantenha turnos falados curtos, diretos e naturais, sem markdown ou listas longas."
}
