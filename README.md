# Lernen — deine eigene Lern-App auf deinem eigenen Server

Du lädst Vorlesungsfolien hoch, die App zerlegt sie in Konzepte und Fakten, fragt dich in kurzen
täglichen Runden ab, eine KI bewertet jede Antwort, und alles wird auf deine Klausurtermine hin
geplant. Die KI läuft über **dein** Google-Abo (Antigravity) oder, wenn du willst, über deinen eigenen
bezahlten API-Schlüssel. Die Daten liegen auf **deinem** Server.

## So bekommst du sie

Du brauchst einen Server bei Contabo (rund 5 bis 7 € im Monat, Ubuntu 24.04, 8 GB RAM) und ein
Google-Konto mit Google AI Pro. Dann:

1. Hol dir dieses Repository mit `git clone` auf deinen Computer.
2. Öffne den Ordner mit Claude Code oder Codex.
3. Sag:

> Ich will diesen Server haben. Lies SETUP.md und richte ihn mit mir ein.

Der Agent führt dich durch alles. Du selbst machst nur, was nur du darfst: den Server mieten,
dich bei Google anmelden, Passwörter eintippen. Passwörter gehören nie in den Chat.

## For agents and developers

A spaced-repetition study app: Next.js 16 · React 19 · Prisma 7 (better-sqlite3 locally,
libsql-server on the rented server) · NextAuth v4 · Tailwind v4 · Gemini (the owner's subscription
through the Antigravity CLI, or the paid API). The UI is German; every string and prompt also
exists in English.

- `SETUP.md` — a new server, step by step.
- `AGENTS.md` — the rules that bite and where to read next (loaded by coding agents).
- `docs/flat-rate-server.md` — the running server: commands, database, files, backups.
- `docs/INDEX.md` — domains, where a new file goes, where each fact lives.
- `docs/glossary.md` — the German UI words.

```bash
npm ci
scripts/dev-local.sh      # http://localhost:3002, isolated DB, guest@local.test is admin
npm run typecheck
npm test                  # the deploy preflight: behaviour suites and contract guards
node tests/run.mjs --list # every suite and its alias
```

Every suite is offline and LLM-free (`tests/AGENTS.md`). `.env` holds live credentials: never
commit, copy or print it. The owner deploys, or an agent on the owner's explicit word in that chat.

This repository was split off from another project on 2026-12-30 without its history. „Owner“ and
quoted decisions in older comments and docs are that project's author.
