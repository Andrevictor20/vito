package network

import (
	"errors"
	"time"
)

const (
	TierWork        = "work"
	TierFriend      = "friend"
	TierInnerCircle = "inner_circle"

	StatusPending  = "pending"
	StatusAccepted = "accepted"
	StatusDeclined = "declined"
	StatusBlocked  = "blocked"

	DiscoverHandleOnly   = "handle_only"
	DiscoverContactsHash = "contacts_hash"
	DiscoverLinkOnly     = "link_only"

	DeclineCooldown = 30 * 24 * time.Hour
)

var (
	ErrInvalidHandle   = errors.New("handle inválido: use 3 a 24 caracteres [a-z0-9_]")
	ErrReservedHandle  = errors.New("handle reservado pelo sistema ou integração")
	ErrHandleTaken     = errors.New("handle já está em uso")
	ErrNotFound        = errors.New("registro não encontrado")
	ErrForbidden       = errors.New("ação não permitida")
	ErrDeclineCooldown = errors.New("convite em cooldown de 30 dias após recusa")
	ErrSelfConnection  = errors.New("não é possível conectar consigo mesmo")
	ErrInviteInvalid   = errors.New("convite inválido ou expirado")
	ErrBlocked         = errors.New("conexão indisponível")
)

// ConnectionPolicy define as regras de privacidade assimétricas de uma conexão.
type ConnectionPolicy struct {
	WorkHoursOnly    bool `json:"work_hours_only"`
	RequireApproval  bool `json:"require_approval"`
	AllowSpaces      bool `json:"allow_spaces"`
	AllowSharedLists bool `json:"allow_shared_lists"`
	AutoApprove      bool `json:"auto_approve"`
}

// DefaultPolicyForTier retorna a política padrão para o preset de confiança.
func DefaultPolicyForTier(tier string) ConnectionPolicy {
	switch tier {
	case TierWork:
		return ConnectionPolicy{
			WorkHoursOnly:   true,
			RequireApproval: true,
			AllowSpaces:     true,
		}
	case TierInnerCircle:
		return ConnectionPolicy{
			WorkHoursOnly:    false,
			RequireApproval:  false,
			AllowSpaces:      true,
			AllowSharedLists: true,
			AutoApprove:      true,
		}
	default:
		return ConnectionPolicy{
			WorkHoursOnly:   false,
			RequireApproval: true,
			AllowSpaces:     true,
		}
	}
}

// IsValidTier valida se o tier pertence aos 3 presets suportados.
func IsValidTier(tier string) bool {
	return tier == TierWork || tier == TierFriend || tier == TierInnerCircle
}

// UserProfile representa o perfil público/privado @handle na Rede Vito.
type UserProfile struct {
	UserID               string `json:"user_id"`
	Handle               string `json:"handle"`
	HandleNormalized     string `json:"handle_normalized"`
	DisplayName          string `json:"display_name"`
	AvatarURL            string `json:"avatar_url,omitempty"`
	DiscoverableBy       string `json:"discoverable_by"`
	PublicBookingEnabled bool   `json:"public_booking_enabled"`
	UpdatedAt            string `json:"updated_at"`
}

// ConnectionView projeta uma conexão sob a perspectiva do usuário autenticado.
type ConnectionView struct {
	ID            string           `json:"id"`
	PeerUserID    string           `json:"peer_user_id"`
	PeerHandle    string           `json:"peer_handle"`
	PeerName      string           `json:"peer_name"`
	PeerAvatarURL string           `json:"peer_avatar_url,omitempty"`
	InitiatedByMe bool             `json:"initiated_by_me"`
	Status        string           `json:"status"`
	MyTier        string           `json:"my_tier"`
	MyPolicy      ConnectionPolicy `json:"my_policy"`
	CreatedAt     string           `json:"created_at"`
	UpdatedAt     string           `json:"updated_at"`
}

// FriendInvite representa o retorno de criação de link/QR de amizade.
type FriendInvite struct {
	Token       string `json:"token"`
	DefaultTier string `json:"default_tier"`
	MaxUses     int    `json:"max_uses"`
	ExpiresAt   string `json:"expires_at"`
}

// PublicProfileView expõe apenas metadados seguros em vito.app/@handle.
type PublicProfileView struct {
	Handle               string `json:"handle"`
	DisplayName          string `json:"display_name"`
	AvatarURL            string `json:"avatar_url,omitempty"`
	PublicBookingEnabled bool   `json:"public_booking_enabled"`
}
