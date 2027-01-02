# SETUP — your own server, step by step

**For the coding agent (Codex, Antigravity, Claude Code or any other) that was told „Ich will diesen
Server haben“, „richte mir das ein“, “I want to set this up step by step” or something like it.** The
person in front of you wants their own instance of this app: their server, their database, their files on
that server, their Google or ChatGPT subscription. Lead them through the steps below, in order.

**How to lead.** They may never have rented a server or opened a terminal.

- Speak the language they write in (German if unsure), plain words, one step at a time: say in a sentence or
  two what the step is for, do your part, show what came out, then ask for theirs and wait for it.
- Where you stand is never a guess: `node scripts/setup-status.mjs` checks this computer, the server and the
  app, changes nothing, and names the next step. Run it as soon as step 1 has given them Node, after every
  step, and first thing when they come back after a break or with another agent.
- Give one thing to click or type at a time, exactly as it stands on their screen, and say what they should see then.

**Who does what.** You run the commands. The person does what only they may do: rent and pay,
sign in, type passwords, create the Google client, paste secrets into `.env`. Never ask for a
password, key or token in the chat, never open `.env` yourself and never print a value from it. The request
to set up the server covers the commands in this file, once each; every later deploy needs their word
again (`AGENTS.md`).

**Your own sandbox.** Codex and Antigravity may run commands without network, or without access to `~/.ssh`.
These steps need both. If a command fails for that reason, ask for the permission it needs and run the same
command again; never rewrite a step to get around it. What you cannot run, the person runs in their
own terminal, in the folder of the repository.

**Honest state.** App, HTTPS, image build and clock have run like this on a real Contabo server
since 2026-11-25. On 2026-12-31 steps 3 and 6 to 8 were run from an empty checkout against an empty Ubuntu 24.04
machine: the database was created, the tables were written, the image was built, the app answered over HTTPS and forwarded to
Google, clock and nightly backup ran. Not yet seen by anyone: step 5 on a fresh Contabo server, a certificate
for a brand-new name, the last click of the two Google sign-ins (steps 4 and 9),
and the sign-in with ChatGPT (step 9), which was built against a stand-in for OpenAI's server. So read each command's
output before the next step, and if one fails, find the cause instead of working around it.

Every step can be repeated without harm.

---

## 0 · What is needed

| what | cost | who |
|---|---|---|
| a server: Contabo „Cloud VPS“, the plan with **8 GB RAM** and at least 75 GB disk, **Ubuntu 24.04** | about €5–7 a month (2026; the order page has the current price) | the person orders it and sets the root password |
| a Google account, to sign in to the app | free | the person |
| the app's AI, chosen in step 9, changeable later: **Google AI Pro** or higher on a Google account (runs on the Antigravity CLI, `agy`; a free trial works with a smaller quota), **or** a **ChatGPT** subscription (runs on the Codex CLI; Plus or higher, the free plan is too small for lectures), or both of them in turn, **or** a paid Gemini API key | the subscription, or by use | the person |
| a computer with macOS, Linux or Windows with WSL (step 1) | — | — |
| optional: a domain of their own | about €10 a year | the person |

**Ordering at Contabo** (`contabo.com` › Cloud VPS). Plan names and core counts change; the 8 GB are what counts, the app is
built on the server and does not fit into less. This was proven on 4 vCPU. They choose: a region in the EU; the image
**Ubuntu 24.04** without any panel or extra software; a root password, which they note down; no add-ons.
A short term may carry a one-time setup fee. The server's IP address comes by e-mail; that can take
a while. Until then steps 1 and 4 (with a domain of their own) can be done.

Without a domain the app is reached under the free name `<IP with dashes>.sslip.io`. That works,
but the name contains the server's address: a new server later means a new name on every device
and in the Google client. Ask once which they want; who has no domain yet does not need one.

## 1 · This computer

**Windows only, first:** everything happens inside **WSL** (a Ubuntu inside Windows), and so do you. The person
opens PowerShell as administrator, types `wsl --install`, restarts, opens „Ubuntu“ from the start menu and
chooses a user name and a password there (nothing shows while typing it). The repository lies in the Ubuntu home folder, never under
`/mnt/c`. If you are running in Windows yourself, they start an agent inside Ubuntu and say the same sentence there:

| agent | install (macOS, Linux, Ubuntu in WSL) | start, in the folder of the repository |
|---|---|---|
| Antigravity CLI (runs on the same Google subscription as the app, and shares its quota) | `curl -fsSL https://antigravity.google/cli/install.sh \| bash` | `agy` |
| Codex CLI (ChatGPT account) | `curl -fsSL https://chatgpt.com/codex/install.sh \| sh` | `codex` |
| Claude Code (Claude account) | `curl -fsSL https://claude.ai/install.sh \| bash` | `claude` |

One of them is enough; „command not found“ right after installing means: open a new terminal.

**Tools.** `git`, `ssh`, `perl`, `curl` and **Node 22** (Prisma 7 accepts 20.19+, 22.12+ and 24+).

- Ubuntu, also in WSL (its own `nodejs` package is too old):
  ```bash
  sudo apt-get update && sudo apt-get install -y git curl perl openssh-client rsync
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs
  ```
- macOS: `xcode-select --install` for git, and the installer of Node 22 from `nodejs.org`.

**The repository.** With `git clone`, never as a ZIP: the deploy reads the file list from git.

```bash
git clone https://github.com/frmcc/lernapp.git ~/lernapp && cd ~/lernapp
npm ci
npx prisma generate
node scripts/new-env.mjs
[ -f .env.server ] || cp .env.server.example .env.server
node scripts/setup-status.mjs
```

If `npm ci` stops while it compiles something: `sudo apt-get install -y build-essential python3`, then again.

`new-env.mjs` creates `.env` and generates the secrets a computer can roll itself. It prints
names, never values.

## 2 · The key to the server

The person needs the server's IP address (Contabo's mail or customer area) and its root password.

```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
[ -f ~/.ssh/srs_server_ed25519 ] || ssh-keygen -t ed25519 -f ~/.ssh/srs_server_ed25519 -N ""
```

This one the person runs in their own terminal, because it asks for the root password. The first time it asks
whether to connect (`yes`); the password does not show while they type it:

```bash
ssh-copy-id -i ~/.ssh/srs_server_ed25519.pub root@<IP>
```

Then check; it must answer without asking for a password:

```bash
ssh -i ~/.ssh/srs_server_ed25519 -o BatchMode=yes root@<IP> 'cat /etc/os-release | head -2'
```

Write the address into `.env.server` now: `VPS_HOST=<IP>`.

Step 5 switches password login off. From then on this key file is the only way in (besides
Contabo's web console): the person should keep a copy of it in a safe place.

## 3 · The name

Fill in `.env.server`: `PUBLIC_ORIGIN=https://<name>`.

- No domain: `<name>` is the IP with dashes plus `.sslip.io`, so `203.0.113.7` becomes
  `203-0-113-7.sslip.io`. Nothing else to do.
- Own domain: two DNS records of type A, `<name>` and `db.<name>`, both to the IP. No proxy in
  front (at Cloudflare: „DNS only“). If the server also has an AAAA record, it must be right too.

Both names must answer with the server's IP before step 6; `node scripts/setup-status.mjs` asks them.

## 4 · Sign-in with Google

The app has no passwords of its own; it uses „Sign in with Google“ through a client that belongs
to the person. They create it in the browser, signed in with **the Google account they will use the app with**.
Google's „Personal mode“ is made for this: one page, no review, no billing account, and nobody but that one
account can ever sign in.

1. Open `https://console.cloud.google.com/auth/overview/personal` (the first time it asks for the terms of service).
   A new project is created by itself.
2. Application type: **Web application**. Authorised redirect URI, exactly:
   `https://<name>/api/auth/callback/google`. Leave the box about an AI-powered agent empty.
3. „Continue“ shows client ID and client secret, the secret **only this once**. The person copies both into
   `.env` themselves (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), in an editor, not through the chat: in a terminal
   `nano .env`, save with Ctrl+O and Enter, leave with Ctrl+X.

Also in `.env`: `ADMIN_EMAILS`, the address of that same Google account. It owns the
app: it sets itself up at the first sign-in, and only it sees the tab „KI“ in the settings.

**The other way**, if that page is not offered or more than one Google address must be able to sign in: at
`https://console.cloud.google.com` create a project, then „Google Auth Platform“ (formerly „OAuth consent screen“):
app name, their e-mail, audience **External**. Leave it in **Testing** and add every address that may use the app
under „Test users“: anyone else is turned away by Google. Then „Clients“ → „Create client“ → **Web application** with the same
redirect URI. A project cannot change from one way to the other; it takes a new one.

Then:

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

The checks run on this computer first. In WSL they need about 3 GB of free memory: „heap out of memory“ or
„Killed“ on a laptop with 8 GB means close other programs and run it again. Only if a check
fails that has nothing to do with this app's state (say which one, and why you think so), and with the person's OK:
`VPS_CHAINED=1 ./deploy-vps.sh` skips them and does everything else.

## 8 · The clock

Without it nothing happens at night and uploads stall half-way.

```bash
VPS_CLOCK=on ./deploy-vps.sh
```

## 9 · In the app (the person, in the browser)

1. Open `https://<name>` and sign in with Google.
   Google's `redirect_uri_mismatch` means the redirect URI of step 4 differs from the address: correct it at Google and
   wait a few minutes. `client_user_mismatch` means they picked another account than the one that made the client. A page that says
   „Dieses Google-Konto ist hier nicht freigeschaltet“ means the address is not the
   one in `ADMIN_EMAILS`: correct `.env` and deploy again.
2. Open **Einstellungen › „KI“** and choose what the app runs on:
   - **„Google-Abo“** (no extra cost): press **„Mit Google anmelden“**. The server starts the
     Antigravity CLI's sign-in and a Google window opens (blocked by the browser? the link „Hier öffnen“ is next to
     it). Choose the account with the subscription, press „Copy to Clipboard“ on the last page and
     paste the code into the app within four minutes. They install nothing for this: the CLI is part of the app on the server, and an
     `agy` on their own computer has a sign-in of its own. It is stored encrypted in their own database; further
     accounts can be added the same way. Then press „Prüfen“ on it: it must answer.
     If the sign-in fails although the code was copied whole, Google has probably changed its CLI, which is always installed
     in its newest version: compare `docker exec srs-app-1 agy login --help` on the server with
     `src/lib/llm/gemini-cli-login-flow.ts`, whose head says what it expects, repair it, and deploy on their word.
   - **„ChatGPT-Abo“** (no extra cost, shares its quota with their ChatGPT): press **„Mit ChatGPT anmelden“**. The app shows a one-time
     code. They copy it, open OpenAI's page with the link beside it, sign in with their ChatGPT account and enter the code there;
     it lasts 15 minutes. Nothing is pasted back: the app notices by itself and switches over. If ChatGPT does not take the code,
     signing in with a device code has to be allowed first, in ChatGPT's settings under „Security“ (in a company or school
     workspace its admin does that). They install nothing for this: the Codex CLI is part of the app on the server, and a `codex` on
     their own computer keeps a sign-in of its own; never copy one to the other. Then press „Prüfen“: it must answer. This source draws no
     memory pictures („Merkbilder“), everything else is the same. If the sign-in fails, `docker logs --since 10m srs-app-1 | grep Codex`
     on the server and the head of `src/lib/llm/codex-login-flow.ts` say what was expected.
   - **„Beide Abos“** (who has both): sign in with both accounts on the same page, as above. They then work side by side, the one with
     more quota left gets more to do, and when one is used up the other goes on.
   - **„Bezahlte API“** (Google charges by use): the person creates a key of their own at Google AI
     Studio and enters it there themselves. It never goes through the chat.
3. The model is preset (Flash, on ChatGPT Sol) and need not be changed. The same tab offers others, also per task.

## 10 · Does it work?

1. Upload a small PDF (under 20 MB) under „Material hochladen“. The first questions appear after
   some minutes; the rest is built in the background. The file itself lies on their server:
   `ssh -i ~/.ssh/srs_server_ed25519 root@<IP> 'find /opt/srs/files -type f | wc -l'` counts at least 1.
2. Answer a round.
3. On a subscription, logs say who served it: on the server,
   `docker logs --since 1h srs-app-1 | grep -E "GeminiCLI|Codex"` shows „subscription, not billed“.
4. On the phone: open the address and add it to the home screen.
5. The next morning: `journalctl -t srs-db` on the server shows the first backup.

Finish by telling the person three things: the address of their app; that `.env` and the key file
belong into a password manager; and that everything they upload — PDFs, pictures, answers — lies on this one server
and nowhere else, hence the weekly backup from `docs/flat-rate-server.md` › "Backups". Show them its two commands once. Then write the date of this first real install into that document's opening paragraph.

---

## Afterwards

- **Change something:** tell the agent what should be different. `AGENTS.md` holds the rules.
- **Get the newest version of this repository:** `git pull`, `npm ci`, then bring it live. Their own changes stay on their computer
  (`git commit`); to keep them on GitHub too, they fork the repository.
- **Bring it live:** `./deploy-vps.sh`, on the person's word.
- **Term dates and days off** are in the code: `src/lib/concepts/concept-calendar.ts › TERM_WS2026`
  (winter term 2026/27).
- **Not set up here, and not needed:** the Uni-Portal tab (one particular university's TraiNex)
  and payments (Stripe). They are switched off, and nothing in the app turns them on.
- **Trying things without the server:** `scripts/dev-local.sh`, on `http://localhost:3002`, with a
  database of its own.
