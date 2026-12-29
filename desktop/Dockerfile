# Build multi-stage a partir da raiz do repositório:
#   docker build -f desktop/Dockerfile .
#
# Estágio 1: Build da aplicação React SPA (desktop)
FROM --platform=$BUILDPLATFORM node:22-alpine AS desktop-builder
WORKDIR /src/desktop
COPY desktop/package*.json ./
RUN npm ci
COPY desktop/ .
RUN npm run build

# Estágio 2: Build da landing estática (Astro)
FROM --platform=$BUILDPLATFORM node:22-alpine AS landing-builder
WORKDIR /src/landing
COPY landing/package*.json ./
RUN npm ci
COPY landing/ .
RUN npm run build

# Estágio 3: Nginx SLIM (zero Node em produção). A variante completa
# (nginx:1.27-alpine) traz 31,6 MB de base (arm64) contra 5,8 MB da slim.
FROM nginx:1.27.5-alpine-slim

COPY --from=landing-builder /src/landing/dist /usr/share/nginx/html
COPY --from=desktop-builder /src/desktop/dist /usr/share/nginx/html/app
COPY desktop/nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
