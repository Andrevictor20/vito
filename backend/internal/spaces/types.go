package spaces

import "errors"

const (
	KindBooking        = "booking"
	KindPoll           = "poll"
	KindTrip           = "trip"
	KindGoal           = "goal"
	KindCustomArtifact = "custom_artifact"

	VisPrivate   = "private"
	VisLinkGuest = "link_guest"
	VisPublic    = "public"

	RoleOwner  = "owner"
	RoleEditor = "editor"
	RoleVoter  = "voter"
	RoleViewer = "viewer"

	OpSet        = "set"
	OpPush       = "push"
	OpRemove     = "remove"
	OpToggleVote = "toggle_vote"
	OpUpsertItem = "upsert_item"
)

var (
	ErrNotFound     = errors.New("colaboração não encontrada")
	ErrForbidden    = errors.New("permissão insuficiente para esta ação")
	ErrConflict     = errors.New("conflito de versão; tente novamente")
	ErrRateLimited  = errors.New("limite de requisições atingido")
	ErrInvalidOp    = errors.New("operação inválida")
	ErrInvalidInput = errors.New("entrada inválida")
)

// Space representa uma colaboração ou artefato salvo (incluindo legados da migration 008).
type Space struct {
	ID           string         `json:"id"`
	Slug         string         `json:"slug"`
	OwnerID      string         `json:"owner_id"`
	Kind         string         `json:"kind"`
	Title        string         `json:"title"`
	Visibility   string         `json:"visibility"`
	ArtifactCode string         `json:"artifact_code,omitempty"`
	StateJSON    string         `json:"state_json"`
	StateVersion int            `json:"state_version"`
	UpdatedAt    string         `json:"updated_at"`
	Members      []SpaceMember  `json:"members,omitempty"`
}

// SpaceMember representa um participante (usuário Vito ou convidado web sem conta).
type SpaceMember struct {
	ID         string `json:"id"`
	SpaceID    string `json:"space_id"`
	UserID     string `json:"user_id,omitempty"`
	GuestName  string `json:"guest_name,omitempty"`
	GuestEmail string `json:"guest_email,omitempty"`
	Role       string `json:"role"`
	JoinedAt   string `json:"joined_at"`
}

// SpaceOp descreve uma mutação atômica enviada via window.VitoSpace.dispatch(op).
type SpaceOp struct {
	Type   string `json:"type"` // set | push | remove | toggle_vote | upsert_item
	Path   string `json:"path"`
	ItemID string `json:"item_id,omitempty"`
	Value  any    `json:"value,omitempty"`
}

// OpEvent é transmitido via SSE para todos os clientes conectados ao espaço.
type OpEvent struct {
	SpaceID      string `json:"space_id"`
	Slug         string `json:"slug"`
	StateVersion int    `json:"state_version"`
	StateJSON    string `json:"state_json"`
	ActorID      string `json:"actor_id"`
	Op           SpaceOp `json:"op"`
	Timestamp    string `json:"timestamp"`
}

// AskResponse é o retorno sandboxed do micro-agente da Colaboração.
type AskResponse struct {
	Reply             string `json:"reply"`
	WrappedPromptUsed string `json:"-"`
	CanEditArtifact   bool   `json:"can_edit_artifact"`
	ProposedBlockID   string `json:"proposed_block_id,omitempty"`
}
