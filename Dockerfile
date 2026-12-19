# A toolbox for this repo's scripts: Node, and Chromium for rendering the
# banners. The SVGs embed their own fonts, so renders match from any machine.
# The repo itself is bind-mounted at /work (see compose.yaml), so outputs land
# in your working tree; only the npm packages live in the image, at
# /node_modules, where Node finds them walking up from /work/scripts.
#
#   docker compose build
#   docker compose run --rm tools npm run build
#   docker compose run --rm tools npm run banners

# Node major version: keep in step with .nvmrc, which CI reads
ARG NODE_VERSION=24
FROM node:${NODE_VERSION}-trixie-slim

# Chromium, plus DejaVu for symbols like ➜ and ⌘ that the embedded fonts lack
RUN apt-get update \
 && apt-get install -y --no-install-recommends chromium fonts-dejavu-core ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /
COPY package.json package-lock.json ./
RUN npm install -g --no-audit --no-fund npm@latest \
 && npm ci --no-audit --no-fund && npm cache clean --force

# banners.mjs reads these; Chromium's sandbox needs privileges containers
# don't get, and the pages it renders are our own SVGs
ENV CHROME=/usr/bin/chromium \
    CHROME_FLAGS=--no-sandbox

WORKDIR /work
USER node
CMD ["npm", "run", "build"]
