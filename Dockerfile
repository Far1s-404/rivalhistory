# RivalHistory all-in-one image: Next.js app + monitoring worker + Playwright Chromium.
# Local dev needs no Docker (see README); this is the production path.
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/.next ./.next
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/next.config.ts ./next.config.ts
COPY --from=build /app/db ./db
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/worker ./worker
COPY --from=build /app/lib ./lib
COPY --from=build /app/components ./components
COPY --from=build /app/app ./app
COPY --from=build /app/public ./public
COPY --from=build /app/tsconfig.json ./tsconfig.json
COPY --from=build /app/instrumentation.ts ./instrumentation.ts
# Playwright Chromium + system deps for the capture worker
RUN npx playwright install --with-deps chromium
EXPOSE 3000
# Default: web + in-process worker (instrumentation hook). For a separate worker
# process, override the command with: npm run worker
CMD ["sh", "-c", "npm run db:migrate && npm run start"]
