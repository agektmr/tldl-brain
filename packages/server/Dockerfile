FROM node:24-alpine AS runner

RUN npm install -g pnpm@9

WORKDIR /app

# Copy package files for production install
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/server/package.json ./packages/server/

# Install production dependencies only
RUN pnpm install --frozen-lockfile --prod

# Copy pre-built dist folders from the host
COPY packages/shared/dist ./packages/shared/dist
COPY packages/server/dist ./packages/server/dist
COPY packages/server/public ./packages/server/public

# Set environment
ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

# Run from packages/server directory so ./public resolves correctly
WORKDIR /app/packages/server
CMD ["node", "dist/index.js"]
