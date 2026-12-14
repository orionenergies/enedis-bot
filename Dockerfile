# Image Playwright officielle (Chromium inclus) — adaptée à Cloud Run
FROM mcr.microsoft.com/playwright:v1.66.0-jammy

WORKDIR /app

ENV NODE_ENV=production
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
ENV PORT=8080

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

COPY tsconfig.json ./
COPY src ./src
RUN npm install --include=dev typescript && npx tsc -p tsconfig.json && npm prune --omit=dev

EXPOSE 8080

# Cloud Run envoie SIGTERM ; Playwright doit pouvoir fermer proprement
CMD ["node", "dist/server.js"]
