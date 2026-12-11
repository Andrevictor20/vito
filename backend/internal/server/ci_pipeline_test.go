package server

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCIPipeline_BackendDockerfileCI(t *testing.T) {
	path := filepath.Join("..", "..", "Dockerfile.ci")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("falha ao ler backend/Dockerfile.ci: %v", err)
	}
	content := string(raw)

	if !strings.Contains(content, "alpine:3.22") {
		t.Fatal("backend/Dockerfile.ci deve usar base alpine:3.22")
	}
	if !strings.Contains(content, "10001") || !strings.Contains(content, "USER vito") {
		t.Fatal("backend/Dockerfile.ci deve configurar usuário non-root vito (UID 10001)")
	}
	if !strings.Contains(content, "COPY --chown=vito:vito --chmod=0755 vito-server /app/vito-server") {
		t.Fatal("backend/Dockerfile.ci deve copiar o binário pré-compilado vito-server")
	}
	if strings.Contains(content, "golang:") || strings.Contains(content, "upx") {
		t.Fatal("backend/Dockerfile.ci não deve compilar Go nem rodar UPX dentro do container")
	}
}

func TestCIPipeline_DesktopDockerfileCI(t *testing.T) {
	path := filepath.Join("..", "..", "..", "desktop", "Dockerfile.ci")
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("falha ao ler desktop/Dockerfile.ci: %v", err)
	}
	content := string(raw)

	if !strings.Contains(content, "nginx:1.27.5-alpine-slim") {
		t.Fatal("desktop/Dockerfile.ci deve usar base nginx:1.27.5-alpine-slim")
	}
	if !strings.Contains(content, "COPY dist /usr/share/nginx/html") {
		t.Fatal("desktop/Dockerfile.ci deve copiar dist pré-gerado pelo runner")
	}
	if strings.Contains(content, "FROM node:") || strings.Contains(content, "RUN npm ci") {
		t.Fatal("desktop/Dockerfile.ci não deve repetir npm ci / build Node dentro do container")
	}
}

func TestCIPipeline_WorkflowCompileOnceAndFastDeploy(t *testing.T) {
	ciPath := filepath.Join("..", "..", "..", ".github", "workflows", "ci.yml")
	raw, err := os.ReadFile(ciPath)
	if err != nil {
		t.Fatalf("falha ao ler .github/workflows/ci.yml: %v", err)
	}
	content := string(raw)

	required := []string{
		"GOOS=linux GOARCH=arm64",
		"go-build-arm64-",
		"docker compose up -d -t 5",
		"file: ./backend/Dockerfile.ci",
		"file: ./desktop/Dockerfile.ci",
		"provenance: false",
		"sbom: false",
		"chown -R 10001:10001 /app/data",
		"docker logs",
	}
	for _, needle := range required {
		if !strings.Contains(content, needle) {
			t.Fatalf("ci.yml deve conter %q", needle)
		}
	}

	forbidden := []string{
		"mode=max",
		"docker stop -t 5 vito-backend",
	}
	for _, needle := range forbidden {
		if strings.Contains(content, needle) {
			t.Fatalf("ci.yml não deve conter %q", needle)
		}
	}
}
