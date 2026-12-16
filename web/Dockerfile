# Norn web image (design §13.2): the SPA, built with Node, served by Caddy. This one image is
# both the static file server and the reverse proxy to the API, with automatic HTTPS.
# Build from the repo root:  docker build -f web/Dockerfile -t norn-web .

FROM node:24-alpine AS build
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /web/dist /srv

ARG NORN_VERSION=dev
LABEL org.opencontainers.image.source="https://github.com/MechamJonathan/norn" \
      org.opencontainers.image.revision=$NORN_VERSION \
      org.opencontainers.image.description="Norn web (SPA + Caddy)"
