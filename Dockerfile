# Self-host Kopees with Docker. Two images from one Dockerfile:
#   docker build --target api    -t kopees-api .
#   docker build --target studio -t kopees-studio --build-arg VITE_API_URL=https://api.example.com .
# Or simply: docker compose up --build   (see docker-compose.yml and docs/SELF_HOSTING.md)

# ── Build everything ───────────────────────────────────────────────────
FROM node:22-slim AS build
WORKDIR /app
COPY . .
RUN npm ci
# Studio talks to this API URL. Empty means same-origin (reverse proxy in front of both).
ARG VITE_API_URL=""
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

# ── API: Node server (flows, events, Studio bridge, /mcp) ─────────────────
FROM node:22-slim AS api
WORKDIR /app
ENV NODE_ENV=production PORT=8787 REQUIRE_AUTH=1
COPY --from=build /app /app
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/api/dist/server.js"]

# ── Studio: static files served by nginx ──────────────────────────────
FROM nginx:1.27-alpine AS studio
COPY docker/nginx-studio.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/studio/dist /usr/share/nginx/html
EXPOSE 80
