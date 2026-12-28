package finance

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"time"
)

const (
	encryptedExportMagic = "VITOENC1"
	pbkdf2Iterations     = 100000
	saltSizeBytes        = 16
	keySizeBytes         = 32
)

// EncryptedFinancePayload agrupa os dados exportáveis sob soberania do usuário (LGPD).
type EncryptedFinancePayload struct {
	ExportedAt string              `json:"exported_at"`
	UserID     string              `json:"user_id"`
	Goals      []FinanceGoal       `json:"goals"`
	Alerts     []BudgetAlert       `json:"budget_alerts"`
	Pending    []PendingReviewItem `json:"pending_reviews"`
	CardPrefs  map[string]CardPref `json:"card_prefs"`
}

// ExportEncryptedBackup coleta os dados financeiros editáveis e retorna o blob AES-256-GCM.
// A senha nunca é armazenada no servidor.
func ExportEncryptedBackup(ctx context.Context, db *sql.DB, userID, password string) ([]byte, error) {
	if len(password) < 8 {
		return nil, fmt.Errorf("a senha do backup deve ter pelo menos 8 caracteres")
	}
	goals, _ := ListGoals(ctx, db, userID, time.Now().UTC())
	alerts, _ := ListBudgetAlerts(ctx, db, userID, time.Now().UTC())
	pending, _ := ListPendingReviews(ctx, db, userID, "pending")
	prefs, _ := ListCardPrefs(ctx, db, userID)

	payload := EncryptedFinancePayload{
		ExportedAt: time.Now().UTC().Format(time.RFC3339),
		UserID:     userID,
		Goals:      goals,
		Alerts:     alerts,
		Pending:    pending,
		CardPrefs:  prefs,
	}
	plain, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	return EncryptAES256GCM(plain, password)
}

// EncryptAES256GCM cifra plaintext usando AES-256-GCM com chave derivada via PBKDF2-HMAC-SHA256.
// Formato: MAGIC(8) | SALT(16) | NONCE(12) | CIPHERTEXT+TAG.
func EncryptAES256GCM(plaintext []byte, password string) ([]byte, error) {
	salt := make([]byte, saltSizeBytes)
	if _, err := io.ReadFull(rand.Reader, salt); err != nil {
		return nil, err
	}
	key := deriveKeyPBKDF2SHA256([]byte(password), salt, pbkdf2Iterations, keySizeBytes)
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, err
	}
	sealed := gcm.Seal(nil, nonce, plaintext, []byte(encryptedExportMagic))

	out := make([]byte, 0, len(encryptedExportMagic)+len(salt)+len(nonce)+len(sealed))
	out = append(out, []byte(encryptedExportMagic)...)
	out = append(out, salt...)
	out = append(out, nonce...)
	out = append(out, sealed...)
	return out, nil
}

// DecryptAES256GCM decifra um backup gerado por EncryptAES256GCM.
func DecryptAES256GCM(blob []byte, password string) ([]byte, error) {
	headerLen := len(encryptedExportMagic) + saltSizeBytes
	if len(blob) < headerLen+12 {
		return nil, fmt.Errorf("backup criptografado inválido ou truncado")
	}
	if string(blob[:len(encryptedExportMagic)]) != encryptedExportMagic {
		return nil, fmt.Errorf("cabeçalho de backup inválido")
	}
	salt := blob[len(encryptedExportMagic):headerLen]
	key := deriveKeyPBKDF2SHA256([]byte(password), salt, pbkdf2Iterations, keySizeBytes)
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonceEnd := headerLen + gcm.NonceSize()
	if len(blob) < nonceEnd {
		return nil, fmt.Errorf("nonce inválido")
	}
	nonce := blob[headerLen:nonceEnd]
	ciphertext := blob[nonceEnd:]
	plain, err := gcm.Open(nil, nonce, ciphertext, []byte(encryptedExportMagic))
	if err != nil {
		return nil, fmt.Errorf("senha incorreta ou arquivo corrompido")
	}
	return plain, nil
}

// deriveKeyPBKDF2SHA256 implementa RFC 2898 PBKDF2-HMAC-SHA256 usando apenas stdlib Go.
func deriveKeyPBKDF2SHA256(password, salt []byte, iter, keyLen int) []byte {
	hashLen := sha256.Size
	numBlocks := (keyLen + hashLen - 1) / hashLen
	var dk []byte
	var buf [4]byte

	for block := 1; block <= numBlocks; block++ {
		mac := hmac.New(sha256.New, password)
		mac.Write(salt)
		binary.BigEndian.PutUint32(buf[:], uint32(block))
		mac.Write(buf[:])
		u := mac.Sum(nil)
		t := make([]byte, len(u))
		copy(t, u)
		for i := 2; i <= iter; i++ {
			mac.Reset()
			mac.Write(u)
			u = mac.Sum(nil)
			for j := range t {
				t[j] ^= u[j]
			}
		}
		dk = append(dk, t...)
	}
	return dk[:keyLen]
}
