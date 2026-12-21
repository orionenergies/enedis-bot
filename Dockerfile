# L'image Playwright embarque Chromium. La version doit rester identique
# à "playwright" dans package.json (1.66.0).
FROM mcr.microsoft.com/playwright:v1.66.0-jammy AS build
WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM mcr.microsoft.com/playwright:v1.66.0-jammy
WORKDIR /app
# Ghostscript : Enedis refuse les pièces > 7 Mo, certains PDF Make dépassent ce seuil.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ghostscript \
  && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=8080 \
    HEADLESS=true \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
    SCREENSHOT_DIR=/tmp/screenshots
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
USER pwuser
EXPOSE 8080
CMD ["node", "dist/server.js"]
