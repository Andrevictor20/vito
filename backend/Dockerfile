# ==============================================================================
# Dockerfile — Vito Backend (Multi-Arquitetura: linux/amd64, linux/arm64)
# ==============================================================================
# O builder roda sempre na plataforma do runner ($BUILDPLATFORM) e cross-compila
# via GOOS/GOARCH — nenhuma instrução é emulada por QEMU. A imagem final contém
# apenas o binário estático + CA certs: tzdata vem embutido no binário
# (backend/internal/platform/timeutil importa "time/tzdata").
# ==============================================================================

# Stage 1: Build
FROM --platform=$BUILDPLATFORM golang:1.26.10-alpine AS builder

ARG TARGETOS
ARG TARGETARCH

WORKDIR /app

# GOTOOLCHAIN=local + base na MESMA versão do go.mod (1.26.10): nenhum download
# de toolchain dentro do builder (antes, golang:alpine flutuante podia baixar
# ~200 MB de toolchain a cada build). CGO desligado = binário estático.
ENV GOTOOLCHAIN=local \
    CGO_ENABLED=0

RUN apk add --no-cache ca-certificates git upx

COPY go.mod go.sum ./
RUN go mod download

COPY . .

# Compilação estática multi-arquitetura nativa (sem QEMU), com -trimpath para
# caminhos determinísticos e -buildvcs=false para não embutir metadados do git.
RUN if [ -n "$TARGETARCH" ]; then \
        GOOS=${TARGETOS:-linux} GOARCH=$TARGETARCH \
            go build -trimpath -buildvcs=false -ldflags="-w -s" -o /app/vito-server ./cmd/server; \
    else \
        go build -trimpath -buildvcs=false -ldflags="-w -s" -o /app/vito-server ./cmd/server; \
    fi \
    && upx --best --lzma /app/vito-server

# Stage 2: Runtime Minimalista Non-Root (UID 10001)
FROM alpine:3.22 AS runner

# tzdata NÃO é instalado: os fusos vêm embutidos via time/tzdata (~3,2 MB a menos).
RUN apk add --no-cache ca-certificates \
    && addgroup -S -g 10001 vito \
    && adduser -S -u 10001 -G vito vito \
    && mkdir -p /app/data /app/backups /app/models \
    && chown -R vito:vito /app \
    && chmod 0700 /app/data /app/backups

WORKDIR /app

COPY --from=builder --chown=vito:vito /app/vito-server /app/vito-server
COPY --from=builder --chown=vito:vito /app/configs/models/vito_minilaya.bin /app/models/vito_minilaya.bin

USER vito

EXPOSE 8080 8180

ENV PORT=8080 \
    APP_ENV=production \
    DB_PATH=/app/data/vito.db \
    MINILAYA_MODEL_PATH=/app/models/vito_minilaya.bin

# start-period maior: o boot (SQLite + whatsmeow) não é instantâneo; timeout
# curto para o wget não pendurar o healthcheck do compose.
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=6 \
    CMD wget -qO- --timeout=4 http://localhost:${PORT:-8080}/healthz || exit 1

ENTRYPOINT ["/app/vito-server"]
