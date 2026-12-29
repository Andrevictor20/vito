package database

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/andrevmp/vito/backend/internal/platform/httpx"
)

// R2UploaderConfig configura upload S3-compatível (AWS SigV4 puro Go, zero SDK pesado) para Cloudflare R2.
type R2UploaderConfig struct {
	AccountID       string
	Bucket          string
	AccessKeyID     string
	SecretAccessKey string
	Prefix          string
	Endpoint        string // opcional (usado em testes)
}

// R2Uploader envia snapshots `.db.enc` criptografados para o bucket Cloudflare R2 (ex.: vito-backups, retenção 30d).
type R2Uploader struct {
	cfg    R2UploaderConfig
	client *http.Client
}

// NewR2Uploader cria o uploader se todas as credenciais R2 estiverem presentes.
func NewR2Uploader(cfg R2UploaderConfig) *R2Uploader {
	cfg.AccountID = strings.TrimSpace(cfg.AccountID)
	cfg.Bucket = strings.TrimSpace(cfg.Bucket)
	cfg.AccessKeyID = strings.TrimSpace(cfg.AccessKeyID)
	cfg.SecretAccessKey = strings.TrimSpace(cfg.SecretAccessKey)
	cfg.Prefix = strings.Trim(strings.TrimSpace(cfg.Prefix), "/")
	if cfg.Prefix == "" {
		cfg.Prefix = "sqlite-backups"
	}
	return &R2Uploader{
		cfg:    cfg,
		client: httpx.ClientWithTimeout(60 * time.Second),
	}
}

// Configured informa se credenciais R2 suficientes foram fornecidas.
func (u *R2Uploader) Configured() bool {
	return u != nil &&
		(u.cfg.Endpoint != "" || u.cfg.AccountID != "") &&
		u.cfg.Bucket != "" &&
		u.cfg.AccessKeyID != "" &&
		u.cfg.SecretAccessKey != ""
}

// UploadFile realiza PUT assinado com AWS Signature V4 no Cloudflare R2.
func (u *R2Uploader) UploadFile(ctx context.Context, localPath string) error {
	if !u.Configured() {
		return fmt.Errorf("cloudflare R2 uploader não configurado")
	}
	body, err := os.ReadFile(localPath)
	if err != nil {
		return err
	}
	objectKey := u.cfg.Prefix + "/" + filepath.Base(localPath)
	host := u.cfg.AccountID + ".r2.cloudflarestorage.com"
	baseURL := "https://" + host
	if u.cfg.Endpoint != "" {
		baseURL = strings.TrimRight(u.cfg.Endpoint, "/")
		host = strings.TrimPrefix(strings.TrimPrefix(baseURL, "https://"), "http://")
	}
	canonicalURI := "/" + u.cfg.Bucket + "/" + objectKey
	targetURL := baseURL + canonicalURI

	now := time.Now().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	payloadHash := sha256HexBytes(body)

	req, err := http.NewRequestWithContext(ctx, http.MethodPut, targetURL, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Host = host
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("X-Amz-Content-Sha256", payloadHash)
	req.Header.Set("X-Amz-Date", amzDate)

	canonicalHeaders := fmt.Sprintf("host:%s\nx-amz-content-sha256:%s\nx-amz-date:%s\n", host, payloadHash, amzDate)
	signedHeaders := "host;x-amz-content-sha256;x-amz-date"
	canonicalRequest := strings.Join([]string{
		http.MethodPut,
		canonicalURI,
		"",
		canonicalHeaders,
		signedHeaders,
		payloadHash,
	}, "\n")

	region := "auto"
	service := "s3"
	credentialScope := fmt.Sprintf("%s/%s/%s/aws4_request", dateStamp, region, service)
	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		credentialScope,
		sha256HexBytes([]byte(canonicalRequest)),
	}, "\n")

	kDate := hmacSHA256([]byte("AWS4"+u.cfg.SecretAccessKey), dateStamp)
	kRegion := hmacSHA256(kDate, region)
	kService := hmacSHA256(kRegion, service)
	kSigning := hmacSHA256(kService, "aws4_request")
	signature := hex.EncodeToString(hmacSHA256(kSigning, stringToSign))

	req.Header.Set("Authorization", fmt.Sprintf(
		"AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s",
		u.cfg.AccessKeyID, credentialScope, signedHeaders, signature,
	))

	resp, err := u.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		msg, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf("R2 PUT falhou (%d): %s", resp.StatusCode, strings.TrimSpace(string(msg)))
	}
	return nil
}

func sha256HexBytes(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

func hmacSHA256(key []byte, data string) []byte {
	h := hmac.New(sha256.New, key)
	h.Write([]byte(data))
	return h.Sum(nil)
}
