package crypto

import "testing"

func TestEncryptDecryptVersioned_RotationAndLegacyFallback(t *testing.T) {
	ctV1, err := EncryptVersioned("oauth-secret", "v1", "key-one-super-secret")
	if err != nil {
		t.Fatalf("EncryptVersioned v1 failed: %v", err)
	}
	id, _ := KeyVersion(ctV1)
	if id != "v1" {
		t.Fatalf("expected key version v1, got %q", id)
	}

	keyring := map[string]string{
		"v1": "key-one-super-secret",
		"v2": "key-two-super-secret",
	}
	plain, err := DecryptVersioned(ctV1, keyring, keyring["v2"])
	if err != nil || plain != "oauth-secret" {
		t.Fatalf("DecryptVersioned v1 failed: plain=%q err=%v", plain, err)
	}

	legacyCT, err := Encrypt("legacy-token", "key-one-super-secret")
	if err != nil {
		t.Fatalf("Encrypt legacy failed: %v", err)
	}
	plainLegacy, err := DecryptVersioned(legacyCT, keyring, "key-one-super-secret")
	if err != nil || plainLegacy != "legacy-token" {
		t.Fatalf("DecryptVersioned legacy failed: plain=%q err=%v", plainLegacy, err)
	}
}
