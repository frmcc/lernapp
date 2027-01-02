# Lernen — deine eigene Lern-App auf deinem eigenen Server

Du lädst Vorlesungsfolien hoch, die App zerlegt sie in Konzepte und Fakten, fragt dich in kurzen
täglichen Runden ab, eine KI bewertet jede Antwort, und alles wird auf deine Klausurtermine hin
geplant. Die KI läuft über **dein** Google-Abo (Antigravity), über **dein** ChatGPT-Abo (Codex), über beide im Wechsel oder,
wenn du willst, über deinen eigenen bezahlten API-Schlüssel von Google. Die Daten liegen auf **deinem** Server.

## So bekommst du sie

Du brauchst drei Dinge: einen Server bei Contabo (Cloud VPS mit 8 GB RAM, Ubuntu 24.04, rund 5 bis 7 € im
Monat), ein Abo für die KI der App (**Google AI Pro** oder **ChatGPT**; ein Google-Konto brauchst du zum Anmelden in jedem Fall) und einen Computer mit einem KI-Programm, das für dich
arbeitet: **Codex**, **Antigravity** oder **Claude Code**. Den Server musst du noch nicht haben, die KI führt dich auch
durch das Mieten.

1. Öffne das Terminal. **Unter Windows** zuerst PowerShell als Administrator öffnen, `wsl --install` eintippen, neu starten und dann
   „Ubuntu“ aus dem Startmenü öffnen: Alles Weitere passiert dort.
2. Installiere eins der drei Programme, falls du noch keins hast:

   | Programm | Installieren | Starten |
   |---|---|---|
   | Antigravity (mit deinem Google-Konto) | `curl -fsSL https://antigravity.google/cli/install.sh \| bash` | `agy` |
   | Codex (mit deinem ChatGPT-Konto) | `curl -fsSL https://chatgpt.com/codex/install.sh \| sh` | `codex` |
   | Claude Code (mit deinem Claude-Konto) | `curl -fsSL https://claude.ai/install.sh \| bash` | `claude` |

3. Hol dir dieses Repository und geh in seinen Ordner. Fehlt `git`: unter Ubuntu `sudo apt-get install -y git`, auf dem Mac
   `xcode-select --install`.

   ```bash
   git clone https://github.com/frmcc/lernapp.git ~/lernapp && cd ~/lernapp
   ```

4. Starte dort das Programm und sag:

   > Ich will diesen Server haben. Lies SETUP.md und richte ihn Schritt für Schritt mit mir ein.

   In English: *I want to set this up. Read SETUP.md and guide me through it step by step.*

Die KI erledigt alles, was sie darf, und sagt dir genau, was du selbst tun musst: den Server mieten,
dich bei Google anmelden, Passwörter eintippen. Passwörter gehören nie in den Chat. Pause gemacht? Öffne den Ordner wieder
und sag: „Mach bei der Einrichtung weiter.“ Sie sieht selbst, was schon fertig ist.

Danach meldest du dich in der App mit deinem Google-Konto an. Deine PDFs, Bilder und Antworten liegen auf deinem Server.

## For agents and developers

A spaced-repetition study app: Next.js 16 · React 19 · Prisma 7 (better-sqlite3 locally,
libsql-server on the rented server) · NextAuth v4 · Tailwind v4 · Gemini (the owner's subscription
through the Antigravity CLI, or the paid API) or OpenAI (the owner's ChatGPT subscription through the Codex CLI). The UI is German; every string and prompt also
exists in English.

- `SETUP.md` — a new server, step by step; `node scripts/setup-status.mjs` names the next step.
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
