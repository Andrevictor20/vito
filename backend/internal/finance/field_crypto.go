package finance

import (
	"strings"

	"github.com/andrevmp/vito/backend/internal/platform/crypto"
)

const financeEncPrefix = "enc:v1:"

// encryptFinanceField cifra campos textuais sensíveis (AES-256-GCM) antes de
// persistir no SQLite. Quando a chave está vazia (ex.: testes locais sem
// DATA_ENCRYPTION_KEY), preserva o valor original sem quebrar compatibilidade.
func encryptFinanceField(encKey, plain string) string {
	if encKey == "" || plain == "" || strings.HasPrefix(plain, financeEncPrefix) {
		return plain
	}
	cipherText, err := crypto.Encrypt(plain, encKey)
	if err != nil || cipherText == "" {
		return plain
	}
	return financeEncPrefix + cipherText
}

// decryptFinanceField decifra campos marcados com `enc:v1:`. Dados legados em
// texto claro são devolvidos diretamente (migração transparente).
func decryptFinanceField(encKey, raw string) string {
	if !strings.HasPrefix(raw, financeEncPrefix) || encKey == "" {
		return raw
	}
	plain, err := crypto.Decrypt(strings.TrimPrefix(raw, financeEncPrefix), encKey)
	if err != nil {
		return raw
	}
	return plain
}
