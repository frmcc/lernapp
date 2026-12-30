// The NotebookLM panels' shell commands (UPDATE_WRAPPER_CMD, TO_LATEST_CMD, cmdLogin, CMD_PUSH): the wrapper update,
// releasing a traffic pin, and the terminal re-login for a Mac with the fork's venv. Data only, imported by this
// folder's account card and re-login panel.

/** The wrapper update: the fork learns the web re-login and the account switch and moves
 *  to the current notebooklm-py (scripts/patch-nlm-wrapper.sh, idempotent) — first checked
 *  offline (--check), from this repo's folder, as docs/infrastructure.md runs it — then is redeployed from source,
 *  WITHOUT --env-vars-file, so the live variables carry over. */
export const UPDATE_WRAPPER_CMD = `bash scripts/patch-nlm-wrapper.sh --check && bash scripts/patch-nlm-wrapper.sh && cd ~/notebooklm-rest-api && gcloud run deploy notebooklm-api --source . --project=your-nlm-project-0000 --region=europe-west3`;

/** Undoes a rollback's traffic pin (`update-traffic --to-revisions=…=100`): until then neither a redeploy nor the
 *  revision a re-login rolls gets any traffic. */
export const TO_LATEST_CMD = `gcloud run services update-traffic notebooklm-api --to-latest --project=your-nlm-project-0000 --region=europe-west3`;

/* --master-token, NOT a plain `notebooklm login`. Cookie auth works locally and
   is rejected the moment it is replayed from a datacentre, so a cookie-based
   re-auth reports success and leaves the wrapper just as expired. And the fork's
   OWN venv: the global `notebooklm` is an older notebooklm-py (0.4.1 on the owner's
   Mac, 2026-09-23) without --master-token — the old copy of this command failed
   with "No such option". The account is the one the profile belongs to; the CLI
   refuses any other. */
export const cmdLogin = (account: string) => `~/notebooklm-rest-api/venv/bin/notebooklm login --master-token --account ${account}`;
/* The fresh login goes up as a whole-environment file REBUILT FROM THE LIVE
   SERVICE. --env-vars-file removes ALL of the service's variables before it
   adds the file's (gcloud's own help), so a file holding only the token would
   strip NOTEBOOKLM_STORAGE_STATE_JSON (no cold start without it — "500 Storage
   file not found"), NOTEBOOKLM_REST_API_KEY (this app's key stops matching)
   and NOTEBOOKLM_HL. So: read every literal variable off the running service,
   swap in the new master token and cookie file, write the lot, and refuse if
   the REST key is missing (a failed describe never reaches the update). Not
   --update-env-vars: the token JSON contains commas, and a custom delimiter is
   how a master token once landed in a variable NAME (^@^ split at the email's
   @) — the name filter drops any such leftover. The wrapper lives in its own
   project in europe-west3, not the app's, so both are spelled out rather than
   left to gcloud's defaults. */
export const CMD_PUSH = `F=/tmp/nlm-env.json; rm -f "$F"
gcloud run services describe notebooklm-api --project=your-nlm-project-0000 --region=europe-west3 --format=json | python3 -c '
import json, os, re, sys
env = {e["name"]: e.get("value", "") for e in json.load(sys.stdin)["spec"]["template"]["spec"]["containers"][0].get("env", [])
       if "valueFrom" not in e and re.fullmatch("[A-Z_][A-Z0-9_]*", e["name"])}
if "NOTEBOOKLM_REST_API_KEY" not in env: sys.exit("ABORT: the live service has no NOTEBOOKLM_REST_API_KEY - nothing was changed")
p = os.path.expanduser("~/.notebooklm/profiles/default/")
env["NOTEBOOKLM_MASTER_TOKEN_JSON"] = open(p + "master_token.json").read().strip()
env["NOTEBOOKLM_STORAGE_STATE_JSON"] = open(p + "storage_state.json").read().strip()
os.umask(0o077); json.dump(env, open(sys.argv[1], "w"))
' "$F" && gcloud run services update notebooklm-api --project=your-nlm-project-0000 --region=europe-west3 --env-vars-file="$F"; rm -f "$F"`;
