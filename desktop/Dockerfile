# Estágio 1: Build da aplicação React SPA (roda na plataforma do runner e serve
# para as duas arquiteturas — o Vite não emite binário nativo por alvo).
FROM --platform=$BUILDPLATFORM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Estágio 2: Nginx SLIM. A variante completa (nginx:1.27-alpine) traz 31,6 MB de
# base (arm64) contra 5,8 MB da slim — e o nginx.conf só usa proxy_pass/gzip,
# módulos presentes no slim. Corta ~26 MB de cada pull no Raspberry Pi.
FROM nginx:1.27.5-alpine-slim

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
