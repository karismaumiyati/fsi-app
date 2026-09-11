FROM node:22-alpine AS builder

WORKDIR /app

RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY tsconfig*.json ./
COPY apps/backend/package.json ./apps/backend/package.json
COPY packages ./packages

RUN pnpm install --frozen-lockfile --prod=false

COPY apps/backend ./apps/backend

RUN pnpm --filter @isp/backend prisma:generate
RUN pnpm --filter @isp/backend build
RUN pnpm --filter @isp/backend deploy --prod --legacy /prod/backend

FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /prod/backend ./

EXPOSE 3000

CMD ["node", "dist/server.js"]
