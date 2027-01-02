# Debian (glibc) base — NOT Alpine. The @libsql (Turso) prebuilt native binary
# needs the glibc symbol `fcntl64`, which Alpine's musl libc does not provide,
# so on Alpine it fails to load ("Error relocating .../index.node: fcntl64:
# symbol not found") during `next build` AND at runtime. On glibc, detect-libc
# selects the linux-x64-gnu binary, which loads correctly.
FROM node:20-slim AS base

# Install dependencies only when needed
FROM base AS deps
WORKDIR /app
# openssl + ca-certificates: required by Prisma. python3/make/g++: fallback so
# any native module without a prebuilt binary (e.g. better-sqlite3) can compile.
RUN apt-get update && apt-get install -y --no-install-recommends \
      openssl ca-certificates python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

# Install dependencies based on the preferred package manager
COPY package.json package-lock.json* ./
RUN npm ci

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Generate prisma client before building
RUN npx prisma generate
RUN npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app
# bsdutils is Debian-essential (already present); it is named here because the
# Gemini-Abo login flow (src/lib/llm/gemini-cli-login-flow.ts) depends on ITS
# `script` binary: agy only accepts a pasted authorization code on a terminal,
# so the flow runs it under a pseudo-terminal. poppler-utils (pdfinfo, pdftoppm,
# pdftotext) draws a PDF's pages for the ChatGPT subscription, whose CLI reads
# pictures only (src/lib/llm/codex-payload.ts).
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates curl bsdutils poppler-utils \
    && rm -rf /var/lib/apt/lists/*

# Antigravity CLI (Gemini-Abo third provider): gemini-cli-agent.ts spawns
# `agy` headlessly against the owner's subscription login. The classic Gemini
# CLI stopped serving individual accounts on 2026-06-18; agy is its successor.
# Installed via Google's official installer (drops the binary in
# ~/.local/bin), then moved onto the global PATH for the runtime user.
# Always the newest version, and a new one can change how it signs in (1.6.6
# did): the last line says so in the build's output, where „Mit Google
# anmelden“ would only fail later.
RUN curl -fsSL https://antigravity.google/cli/install.sh | bash \
    && mv /root/.local/bin/agy /usr/local/bin/agy \
    && agy --version \
    && { agy login --help 2>&1 | grep -q -- --no-browser \
         || echo "WARNING: this agy has no 'login --no-browser' (src/lib/llm/gemini-cli-login-flow.ts)"; }

# Codex CLI (the ChatGPT subscription): src/lib/llm/codex-process.ts runs
# `codex exec` on the owner's sign-in. Pinned, unlike agy: which of its tools are
# switched off was measured on this version (src/lib/llm/codex-config.ts), and a
# newer one may bring a tool nobody switched off. How to raise it:
# docs/llm-providers.md §1.5.
ARG CODEX_VERSION=0.180.0
RUN npm install -g --no-audit --no-fund @openai/codex@${CODEX_VERSION} \
    && npm cache clean --force \
    && codex --version

ENV NODE_ENV production
ENV NEXT_TELEMETRY_DISABLED 1

RUN groupadd --system --gid 1001 nodejs \
    && useradd --system --uid 1001 --gid nodejs nextjs

# --chown so the runtime user owns public/ — otherwise a source file with tight
# perms (e.g. 600) is unreadable as `nextjs` at runtime and Next serves it 500,
# which for /manifest.json breaks PWA install + the service-worker precache.
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Set the correct permission for prerender cache
RUN mkdir .next
RUN chown nextjs:nodejs .next

# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/advanced-features/output-file-tracing
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Copy prisma directory for runtime usage if needed
COPY --from=builder --chown=nextjs:nodejs /app/prisma ./prisma

# The runtime user has no home directory of its own; give subprocesses a
# writable one. `agy` is what needs it: it keeps its settings, state and log
# under $HOME/.gemini, and the per-call isolated HOME it gets is an mkdtemp
# under /tmp as well (see gemini-cli-agent.ts).
ENV HOME=/tmp

USER nextjs

EXPOSE 3000

ENV PORT 3000
# set hostname to localhost
ENV HOSTNAME "0.0.0.0"

# server.js is created by next build from the standalone output
# https://nextjs.org/docs/pages/api-reference/next-config-js/output
CMD ["node", "server.js"]
