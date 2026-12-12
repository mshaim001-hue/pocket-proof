FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY scanner/schema.ts ./scanner/
COPY mcp-server/demo.ts mcp-server/http.ts mcp-server/start.ts mcp-server/tools.ts mcp-server/vault.ts ./mcp-server/
COPY web/app.js web/index.html web/icon.svg web/style.css ./web/
ENV NODE_ENV=production PORT=4317 PUBLIC_DEMO=1
EXPOSE 4317
USER node
# This image is demo-only even with an accidental PUBLIC_DEMO override.
CMD ["sh","-c","export PUBLIC_DEMO=1; exec node mcp-server/start.ts"]
