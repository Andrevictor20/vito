package crypto

import "strings"

const DefaultKeyVersion = "v1"

// EncryptVersioned cifra plaintext prefixando com "<keyID>:" para suportar
// rotação segura de chaves no cofre sem desconectar usuários ativos.
func EncryptVersioned(plaintext, keyID, key string) (string, error) {
	id := strings.TrimSpace(keyID)
	if id == "" {
		id = DefaultKeyVersion
	}
	ct, err := Encrypt(plaintext, key)
	if err != nil {
		return "", err
	}
	return id + ":" + ct, nil
}

// KeyVersion extrai o prefixo key_id de um ciphertext versionado (vazio se legado).
func KeyVersion(encoded string) (keyID, payload string) {
	idx := strings.IndexByte(encoded, ':')
	if idx <= 0 || idx > 16 {
		return "", encoded
	}
	return encoded[:idx], encoded[idx+1:]
}

// DecryptVersioned decifra ciphertexts versionados ("v1:<b64>") usando o mapa de chaves
// ou recorre à fallbackKey para ciphertexts legados sem prefixo.
func DecryptVersioned(encoded string, keys map[string]string, fallbackKey string) (string, error) {
	keyID, payload := KeyVersion(encoded)
	if keyID != "" && keys != nil {
		if k, ok := keys[keyID]; ok && k != "" {
			return Decrypt(payload, k)
		}
	}
	if fallbackKey != "" {
		return Decrypt(payload, fallbackKey)
	}
	return "", ErrDecryptionFailed
}
