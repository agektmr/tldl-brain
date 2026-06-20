FROM node:24-slim AS runner

# Install Puppeteer dependencies
RUN apt-get update && apt-get install -y \
    chromium \
    fonts-liberation \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libgbm1 \
    libnspr4 \
    libnss3 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxrandr2 \
    libxss1 \
    xdg-utils \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

RUN npm install -g pnpm@9

# Tell Puppeteer to use system Chromium
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

WORKDIR /app

# Copy package files for production install
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY packages/jobs/package.json ./packages/jobs/

# Install production dependencies
RUN pnpm install --frozen-lockfile --prod

# Copy pre-built dist folders from the host
COPY packages/shared/dist ./packages/shared/dist
COPY packages/jobs/dist ./packages/jobs/dist

# Set environment
ENV NODE_ENV=production

# Default to summarizer; override with CMD for podcaster
CMD ["node", "packages/jobs/dist/summarizer.js"]
