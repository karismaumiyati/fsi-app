FROM node:22-alpine
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-workspace.yaml ./
COPY apps/backend/package.json ./apps/backend/package.json
COPY packages ./packages
RUN pnpm install --frozen-lockfile=false
COPY . .
EXPOSE 3000

