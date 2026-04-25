# syntax=docker/dockerfile:1.7

FROM node:22.13.1-alpine3.21 AS builder
WORKDIR /app

# Install dependencies with clean, reproducible install
COPY package.json package-lock.json ./
COPY .env .env
RUN npm install --no-audit --no-fund

# Build application
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27.4-alpine3.21-perl AS production

# Copy hardened nginx configuration
COPY docker/nginx/default.conf /etc/nginx/conf.d/default.conf

# Copy build output
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
