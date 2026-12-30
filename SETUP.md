# SETUP — your own server, step by step

**For the agent (Claude Code, Codex) that was told „Ich will diesen Server haben“, „richte mir
das ein“ or something like it.** The person in front of you wants their own instance of this
app: their server, their database, their Gemini subscription. Lead them through the steps below
in order. They may never have rented a server: speak German, plain words, one step at a time,
and say what a step is for before you do it.

**Who does what.** You run the commands. The person does what only they may do: rent and pay,
sign in, type passwords, create the Google client, paste secrets into `.env`. Never ask for a
password, key or token in the chat, and never print a value from `.env`. The request to set up
the server covers the commands in this file, once each; every later deploy needs their word
again (`AGENTS.md`).

**Honest state.** App, HTTPS, image build and clock have run like this on a real Contabo server
since 2026-11-25. Creating the database on an empty server (step 6) and keeping files on its
disk have so far been tested only offline. So read each command's output before the next step,
and if one fails, find the cause instead of working around it.

Start with step 0 and tick off what already exists: every step can be repeated without harm.

---

## 0 · What is needed

| what | cost | who |
|---|---|---|
| a server: Contabo „Cloud VPS“ with at least 4 vCPU, 8 GB RAM, 75 GB disk, **Ubuntu 24.04** | about €5–7 a month (November 2026) | the person orders it and sets the root password |
| a Google account with **Google AI Pro** or higher: the Antigravity CLI (`agy`) runs on it | the subscription | the person |
| a computer with macOS, Linux or Windows + WSL (Ubuntu) | — | — |
| optional: a domain of their own | about €10 a year | the person |

Without a domain the app is reached under the free name `<IP with dashes>.sslip.io`. That works,
but the name contains the server's address: a new server later means a new name on every device
and in the Google client. Ask once which they want.

On Windows everything happens **inside WSL**, with the repository in the WSL home folder, not
under `/mnt/c`.

## 1 · This computer

Needs `git`, `ssh`, `perl`, `curl` and **Node 22** (Prisma 7 accepts 20.19+, 22.12+ and 24+). Get the
repository with `git clone`, never as a ZIP: the deploy reads the file list from git.

```bash
npm ci
npx prisma generate
node scripts/new-env.mjs
cp -n .env.server.example .env.server
```

`new-env.mjs` creates `.env` and generates the secrets a computer can roll itself. It prints
names, never values.

## 2 · The key to the server

The person needs the server's IP address (Contabo's mail or customer area) and its root password.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/srs_server_ed25519 -N ""
```

This one the person runs in their own terminal, because it asks for the root password:

```bash
ssh-copy-id -i ~/.ssh/srs_server_ed25519.pub root@<IP>
```

Then check; it must answer without asking for a password:

```bash
ssh -i ~/.ssh/srs_server_ed25519 -o BatchMode=yes root@<IP> 'cat /etc/os-release | head -2'
```

Step 5 switches password login off. From then on this key file is the only way in (besides
Contabo's web console): the person should keep a copy of it in a safe place.

## 3 · The name

Fill in `.env.server`: `VPS_HOST=<IP>` and `PUBLIC_ORIGIN=https://<name>`.

- No domain: `<name>` is the IP with dashes plus `.sslip.io`, so `203.0.113.7` becomes
  `203-0-113-7.sslip.io`. Nothing else to do.
- Own domain: two DNS records of type A, `<name>` and `db.<name>`, both to the IP. No proxy in
  front (at Cloudflare: „DNS only“). If the server also has an AAAA record, it must be right too.

Both names must answer with the server's IP before step 6:

```bash
node -e 'for (const n of process.argv.slice(1)) require("dns").promises.lookup(n).then(r => console.log(n, r.address), e => console.log(n, e.code))' <name> db.<name>
```

## 4 · Sign-in with Google

The app has no passwords of its own; it uses „Sign in with Google“ through a client that belongs
to the person. In the browser, signed in as them, at `https://console.cloud.google.com`:

1. Create a project (any name). No billing account is needed for this.
2. „Google Auth Platform“ (formerly „OAuth consent screen“): app name, their e-mail, audience
   **External**. Leave it in **Testing** and add every Google address that may use the app under
   „Test users“: anyone else is turned away by Google.
3. „Clients“ → „Create client“ → type **Web application**. Authorised redirect URI, exactly:
   `https://<name>/api/auth/callback/google`
4. The person copies client ID and client secret into `.env` themselves (`GOOGLE_CLIENT_ID`,
   `GOOGLE_CLIENT_SECRET`), in an editor, not through the chat.

Also in `.env`: `ADMIN_EMAILS` (who may open `/admin`), `GEMINI_SUBSCRIPTION_EMAILS` (who may
use the Gemini subscription) and `VAPID_EMAIL=mailto:<address>`. For one person all three are the
same address, the one they sign in with. Then:

```bash
node scripts/new-env.mjs --check
```

It names what is still empty. The two `TURSO_…` lines stay empty; step 6 fills them.

## 5 · Prepare the server

Installs Docker, 4 GB of swap, a firewall (SSH, 80, 443), automatic security updates and Berlin
time, and switches password login off. A few minutes, once.

```bash
VPS_BOOTSTRAP=1 ./deploy-vps.sh
```

## 6 · The database

Creates the key, starts the database on the server, proves that it refuses strangers, and writes
its address and token into `.env`.

```bash
VPS_DB=first ./deploy-vps.sh
```

It ends with „Bereit“. If it stops earlier, `.env` is unchanged: fix the cause and run it again
(`docs/flat-rate-server.md` › "The database" names the usual two).

## 7 · The app

First look at what would happen; it sends nothing:

```bash
DRY_RUN=1 ./deploy-vps.sh
```

Then the deploy: half an hour or more the first time (checks on this computer, the tables, the build on
the server). Run it in the background or in the person's terminal, because it is longer than most
tool time limits.

```bash
./deploy-vps.sh
```

If the build stops with „Error while requesting resource“ and an address at `fonts.gstatic.com`, only
the download of the font broke off: run the same command again. The app that ran before keeps running.

The checks before the build were written and run on macOS. If a suite fails on Linux or WSL
although nothing in the repository was changed, look at the failure; if it is only the platform,
tell the person so and, with their OK, deploy with `VPS_CHAINED=1 ./deploy-vps.sh`, which skips
typecheck and tests.

## 8 · The clock

Without it nothing happens at night, uploads stall half-way and no reminder arrives.

```bash
VPS_CLOCK=on ./deploy-vps.sh
```

## 9 · In the app (the person, in the browser)

1. Open `https://<name>` and sign in with Google.
2. Open `https://<name>/admin`, section „Konten“, their own row: billing „Kostenfrei“, and switch
   on **„Konzept-Lernen (v2)“**, **„Eigene Modelle“** and **„Nur Gemini-Abo (kein API-Fallback)“**.
3. Section „Modelle“, „Einstellungen für“ their own account: as „Standardmodell“ a Flash model
   with **„Gemini-Abo“** in its name. With any other model the app would want a paid API key.
4. Section „Gemini-Abo-Logins“ → **„Konto hinzufügen“**: the server starts the Antigravity CLI's
   sign-in and shows a Google address. Open it, choose the account with the subscription, copy
   the code back within a minute. This is where their own Antigravity login goes into their
   own server; it is stored encrypted in their database. It can be repeated for further accounts.
5. In the same section, check the login: it must answer.

## 10 · Does it work?

1. Upload a small PDF (under 20 MB) under „Material hochladen“. The first questions appear after
   some minutes; the rest is built in the background.
2. Answer a round.
3. Logs say who served it: on the server, `docker logs --since 1h srs-app-1 | grep GeminiCLI`
   shows „subscription, not billed“.
4. On the phone: open the address, add it to the home screen, allow notifications.
5. The next morning: `journalctl -t srs-db` on the server shows the first backup.

Finish by telling the person three things: the address of their app; that `.env` and the key file
belong into a password manager; and the weekly backup from `docs/flat-rate-server.md` ›
"Backups". Then write the date of this first real install into that document's opening paragraph.

---

## Afterwards

- **Change something:** tell Claude or Codex what should be different. `AGENTS.md` holds the rules.
- **Bring it live:** `./deploy-vps.sh`, on the person's word.
- **Term dates and days off** are in the code: `src/lib/concepts/concept-calendar.ts › TERM_WS2026`
  (winter term 2026/27).
- **Not set up here, and not needed:** NotebookLM videos (`docs/notebooklm-wrapper.md`), the
  Uni-Portal tab (one particular university's TraiNex), the evening chapter
  (`docs/daily-reading.md`), payments (Stripe). They stay invisible or off as long as their
  settings are empty and their switches in `/admin` are off.
- **Trying things without the server:** `scripts/dev-local.sh`, on `http://localhost:3002`, with a
  database of its own.
