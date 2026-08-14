FROM node:22-alpine
WORKDIR /workspace
RUN corepack enable
COPY package.json pnpm-workspace.yaml ./
COPY apps/frontend/package.json ./apps/frontend/package.json
COPY packages ./packages
RUN pnpm install --frozen-lockfile=false
COPY . .
EXPOSE 5173
