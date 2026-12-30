#!/usr/bin/env bash
# prov · patches the NotebookLM wrapper fork: notebooklm-py pin, web re-login, account switch (/v1/auth/*); run, then redeploy it
#
# Settings › Erweitert › NotebookLM renews the wrapper's Google login or moves it to
# another account (src/components/notebooklm/NotebookLmRelogin.tsx): the owner pastes
# the single-use oauth_token of a Google sign-in; the WRAPPER exchanges it, proves the
# session and writes it into its own Cloud Run environment. Fork edits (default
# ~/notebooklm-rest-api, patches live nowhere else), idempotent, originals kept once:
#   requirements.txt  notebooklm-py[headless]==NLM_PY_VERSION (.pre-<version>.bak):
#                     0.8.1+ re-mints a cold start from master_token.json, 0.8.5
#                     reads Google's signed-out landing page as an expired login
#   app.py §4, §5     /v1/auth/status + /v1/auth/bootstrap (.pre-relogin.bak), then
#                     account switch + library version (.pre-switch.bak)
# The owner then deploys from source as printed, NEVER with --env-vars-file (it
# replaces every live variable); rollback and its undo: docs/infrastructure.md.
#   bash scripts/patch-nlm-wrapper.sh [--check] [<wrapper dir>]
# --check patches temporary copies and runs the new code offline with the fork's
# venv (or NLM_CHECK_PYTHON), faking Google and Cloud Run; the fork stays untouched.
set -euo pipefail

NLM_PY_VERSION="0.8.5"

MODE=patch
if [ "${1:-}" = "--check" ]; then MODE=check; shift; fi
WRAPPER="${1:-$HOME/notebooklm-rest-api}"
[ -f "$WRAPPER/app.py" ] || { echo "ABORT: no app.py in $WRAPPER" >&2; exit 1; }
[ -f "$WRAPPER/requirements.txt" ] || { echo "ABORT: no requirements.txt in $WRAPPER" >&2; exit 1; }

patch_app() {
python3 - "$1" <<'PATCHER'
import pathlib, sys
path = pathlib.Path(sys.argv[1])
src = path.read_text(encoding="utf-8")
if "# 4. Re-login from the SRS app" in src:
    print(f"already patched: {path}")
    sys.exit(0)
anchor = '@app.get("/health")\nasync def health():\n    return {"ok": True}\n'
if src.count(anchor) != 1:
    sys.exit(f"ABORT: {path} has no single /health route to insert after - is this the notebooklm-rest-api fork?")
if "_enforce_api_key" not in src or "_bootstrap_master_token" not in src:
    sys.exit("ABORT: this app.py lacks the fork's API-key middleware or master-token bootstrap - /v1/auth/* must never be served unprotected")
BLOCK = r'''

# ----------------------------
# 4. Re-login from the SRS app — and making it stick.
#
# The master token above self-heals the web cookies (notebooklm-py's Layer-4
# re-mint), so "Authentication expired" means Google rejected the master token
# itself. A new one needs ONE human sign-in at accounts.google.com/EmbeddedSetup
# (Google refuses automated sign-ins), which leaves a single-use `oauth_token`
# cookie in that browser. The SRS app's Settings panel walks the owner through
# the sign-in and posts the token here; everything after it happens in this
# service: exchange it for a master token (reusing the stored android_id — a new
# one reads as a new device to Google), mint cookies and prove them by listing
# notebooks — all in a scratch profile, so a failure leaves the live files
# untouched — then install both files and PERSIST them.
#
# Persisting is the part a laptop used to do. The container disk is ephemeral and
# every new instance rebuilds its profile from NOTEBOOKLM_MASTER_TOKEN_JSON /
# NOTEBOOKLM_STORAGE_STATE_JSON at startup, so the service writes exactly those
# two variables on ITSELF through the Cloud Run Admin API (v2), as its runtime
# service account: every other variable and setting is read back from the live
# service first and sent unchanged — the same whole-service write the manual
# `gcloud run services update --env-vars-file` step made. Cloud Run then rolls a
# revision that starts on the new login. Nothing here logs a token or a cookie.
# Added by srs-saas/scripts/patch-nlm-wrapper.sh.
# ----------------------------
import asyncio
import shutil
from pathlib import Path

import httpx
from notebooklm.auth import (
    MasterTokenError,
    exchange_master_token,
    generate_android_id,
    get_account_email_for_storage,
    mint_cookies,
    persist_minted_jar,
    read_master_token,
    write_master_token,
)
from notebooklm.paths import get_master_token_path, get_storage_path

_METADATA = "http://metadata.google.internal/computeMetadata/v1/"
_auth_lock = asyncio.Lock()


class AuthBootstrapReq(BaseModel):
    oauth_token: str
    # Defaults to the account this service already belongs to.
    email: Optional[str] = None
    # False = install on this instance only (a test); the next instance forgets it.
    persist: bool = True


def _auth_paths() -> "tuple[Path, Path]":
    """The storage and master-token files get_client() reads."""
    if AUTH_STORAGE_PATH:
        storage = Path(AUTH_STORAGE_PATH)
        return storage, storage.parent / "master_token.json"
    return get_storage_path(), get_master_token_path()


def _profile_account(storage: Path, master: Path) -> "tuple[Optional[str], Optional[str]]":
    """(account email, android_id) of the live profile: the master token first,
    then the session's own account namespace. Never raises."""
    try:
        rec = read_master_token(master) or {}
    except MasterTokenError:
        rec = {}
    email = rec.get("email")
    if not email:
        try:
            email = get_account_email_for_storage(storage)
        except Exception:
            email = None
    return email, rec.get("android_id")


async def _count_notebooks(storage: Path) -> int:
    async with NotebookLMClient.from_storage(path=str(storage)) as client:
        return len(await client.notebooks.list())


def _install(src: Path, dst: Path) -> None:
    """Copy a proven credential file over the live one: 0600 from the first byte,
    atomic replace, so a reader never sees half a file."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(f".{dst.name}.relogin.tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh:
        fh.write(src.read_text(encoding="utf-8"))
    os.replace(tmp, dst)


async def _persist_to_service(values: Dict[str, str], transport: Optional[httpx.AsyncBaseTransport] = None) -> Dict[str, Any]:
    """Write `values` into this Cloud Run service's own environment (see above)."""
    service = os.environ.get("K_SERVICE", "")
    if not service:
        return {"persisted": False, "reason": "not running on Cloud Run"}
    md = {"Metadata-Flavor": "Google"}
    async with httpx.AsyncClient(timeout=30.0, transport=transport) as http:
        r = await http.get(_METADATA + "project/project-id", headers=md)
        r.raise_for_status()
        project = r.text.strip()
        r = await http.get(_METADATA + "instance/region", headers=md)
        r.raise_for_status()
        region = r.text.strip().rsplit("/", 1)[-1]
        r = await http.get(_METADATA + "instance/service-accounts/default/token", headers=md)
        r.raise_for_status()
        auth = {"Authorization": f"Bearer {r.json()['access_token']}"}
        url = f"https://run.googleapis.com/v2/projects/{project}/locations/{region}/services/{service}"
        for attempt in (1, 2):
            r = await http.get(url, headers=auth)
            r.raise_for_status()
            svc = r.json()
            template = svc.get("template") or {}
            containers = template.get("containers") or []
            if not containers:
                return {"persisted": False, "reason": "the service has no container spec"}
            env = containers[0].setdefault("env", [])
            # The manual command's guard: without the app's key the roll would lock
            # the SRS app out of this service.
            if not any(e.get("name") == "NOTEBOOKLM_REST_API_KEY" for e in env):
                return {"persisted": False, "reason": "the live service has no NOTEBOOKLM_REST_API_KEY - nothing was changed"}
            for name, value in values.items():
                entry = next((e for e in env if e.get("name") == name), None)
                if entry is None:
                    env.append({"name": name, "value": value})
                else:
                    entry.pop("valueSource", None)
                    entry["value"] = value
            # A named revision would collide with the one it was deployed as.
            template.pop("revision", None)
            r = await http.patch(url, headers=auth, json=svc)
            if r.status_code in (409, 412) and attempt == 1:
                continue  # changed between read and write (etag): read it again
            r.raise_for_status()
            traffic = svc.get("traffic") or []
            latest = all(t.get("type", "") == "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST" for t in traffic)
            return {"persisted": True, "operation": r.json().get("name"), "traffic_latest": latest}
    return {"persisted": False, "reason": "the service kept changing during the write"}


@app.get("/v1/auth/status")
async def auth_status():
    """Which account this service belongs to and which credential files exist -
    never a credential."""
    storage, master = _auth_paths()
    account, _ = _profile_account(storage, master)
    return {
        "ok": True,
        "account": account,
        "master_token": master.exists(),
        "storage_state": storage.exists(),
        "revision": os.environ.get("K_REVISION"),
    }


@app.post("/v1/auth/bootstrap")
async def auth_bootstrap(req: AuthBootstrapReq):
    oauth_token = (req.oauth_token or "").strip()
    if not oauth_token or len(oauth_token) > 4096 or any(c.isspace() for c in oauth_token):
        raise HTTPException(status_code=400, detail="oauth_token missing or malformed")
    storage, master = _auth_paths()
    async with _auth_lock:
        account, android_id = _profile_account(storage, master)
        email = (req.email or account or "").strip()
        if not email:
            raise HTTPException(status_code=400, detail="This service has no account yet - send email.")
        if account and account.casefold() != email.casefold():
            raise HTTPException(status_code=409, detail=f"This service belongs to {account} - sign in with that account.")
        android_id = android_id or generate_android_id()
        scratch = Path(tempfile.mkdtemp(prefix="nlm-relogin-"))
        try:
            s_storage, s_master = scratch / "storage_state.json", scratch / "master_token.json"
            try:
                token = await asyncio.to_thread(exchange_master_token, email, oauth_token, android_id)
            except MasterTokenError as exc:
                raise HTTPException(status_code=400, detail=f"Google rejected the sign-in token: {exc}")
            try:
                jar = await mint_cookies(email, token, android_id)
            except MasterTokenError as exc:
                raise HTTPException(status_code=502, detail=f"No session could be minted from the new token: {exc}")
            await asyncio.to_thread(write_master_token, s_master, email=email, master_token=token, android_id=android_id)
            await asyncio.to_thread(persist_minted_jar, s_storage, jar, email=email)
            try:
                notebooks = await _count_notebooks(s_storage)
            except Exception as exc:
                raise HTTPException(status_code=502, detail=f"The new session could not list notebooks ({type(exc).__name__})")
            # Proven - install over the live profile; this instance serves on it at once.
            _install(s_master, master)
            _install(s_storage, storage)
        finally:
            shutil.rmtree(scratch, ignore_errors=True)
        result: Dict[str, Any] = {"ok": True, "account": email, "notebooks": notebooks}
        if not req.persist:
            return {**result, "persisted": False, "reason": "persist=false"}
        try:
            saved = await _persist_to_service({
                "NOTEBOOKLM_MASTER_TOKEN_JSON": master.read_text(encoding="utf-8").strip(),
                "NOTEBOOKLM_STORAGE_STATE_JSON": storage.read_text(encoding="utf-8").strip(),
            })
        except httpx.HTTPStatusError as exc:
            saved = {"persisted": False, "reason": f"Cloud Run answered {exc.response.status_code}"}
        except Exception as exc:
            saved = {"persisted": False, "reason": type(exc).__name__}
        return {**result, **saved}
'''
backup = path.with_name(path.name + ".pre-relogin.bak")
if not backup.exists():
    backup.write_text(src, encoding="utf-8")
path.write_text(src.replace(anchor, anchor + BLOCK), encoding="utf-8")
print(f"patched: {path}")
PATCHER
}

patch_switch() {
python3 - "$1" <<'SWITCHER'
import pathlib, sys
path = pathlib.Path(sys.argv[1])
src = path.read_text(encoding="utf-8")
if "# 5. Account switch and library version" in src:
    print(f"already patched (§5): {path}")
    sys.exit(0)
if "# 4. Re-login from the SRS app" not in src:
    sys.exit(f"ABORT: {path} has no §4 re-login section to extend")
LOCK = "_auth_lock = asyncio.Lock()\n"
PERSIST = "    persist: bool = True\n"
GATE = "        if account and account.casefold() != email.casefold():\n"
DEVICE = "        android_id = android_id or generate_android_id()\n"
RESULT = '        result: Dict[str, Any] = {"ok": True, "account": email, "notebooks": notebooks}\n'
STATUS = '        "revision": os.environ.get("K_REVISION"),\n    }\n'
EDITS = [(LOCK, LOCK + '''

# ----------------------------
# 5. Account switch and library version. One Google account at a time: another
# account's sign-in stays a 409 unless replace=true names its email; it then gets
# a FRESH android_id and replaces the old login (whose notebooks stay in that
# account). Added by srs-saas/scripts/patch-nlm-wrapper.sh.
# ----------------------------
try:
    from notebooklm import __version__ as _NLM_LIBRARY
except Exception:  # a notebooklm-py without __version__
    _NLM_LIBRARY = None
'''), (PERSIST, PERSIST + '''    # §5: True = move this service to ANOTHER account (its email required).
    replace: bool = False
'''), (GATE, '''        if req.replace and not (req.email or "").strip():  # §5
            raise HTTPException(status_code=400, detail="replace needs the email of the account to switch to.")
        switched = bool(account) and account.casefold() != email.casefold()
        if switched and not req.replace:  # §5: replace=true moves the service
'''), (DEVICE, "        android_id = None if switched else android_id  # §5: a new account is a new device\n" + DEVICE),
    (RESULT, RESULT + '''        if switched:  # §5
            result.update(switched=True, previous=account)
'''), (STATUS, '''        "revision": os.environ.get("K_REVISION"),
        "library": _NLM_LIBRARY,  # §5
        "switch": True,  # §5: bootstrap takes replace
    }
''')]
for old, _ in EDITS:
    if src.count(old) != 1:
        sys.exit(f"ABORT: {path}: {old.strip().splitlines()[0]!r} is not in §4 exactly once - nothing changed")
out = src
for old, new in EDITS:
    out = out.replace(old, new)
backup = path.with_name(path.name + ".pre-switch.bak")
if not backup.exists():
    backup.write_text(src, encoding="utf-8")
path.write_text(out, encoding="utf-8")
print(f"patched (§5): {path}")
SWITCHER
}

pin_requirements() {
python3 - "$1" "$NLM_PY_VERSION" <<'PINNER'
import pathlib, re, sys
path, version = pathlib.Path(sys.argv[1]), sys.argv[2]
src = path.read_bytes().decode("utf-8")  # bytes: keep the file's line endings
pin = re.compile(r"^([ \t]*notebooklm-py\[headless\]==)([^\s#;]+)", re.M)
found = sorted({m.group(2) for m in pin.finditer(src)})
if not found:
    sys.exit(f"ABORT: {path} has no notebooklm-py[headless]==<version> line - pin it by hand")
if found == [version]:
    print(f"already pinned: {path} (notebooklm-py {version})")
    sys.exit(0)
backup = path.with_name(f"{path.name}.pre-{version}.bak")
if not backup.exists():
    backup.write_bytes(src.encode("utf-8"))
path.write_bytes(pin.sub(lambda m: m.group(1) + version, src).encode("utf-8"))
print(f"pinned: {path} (notebooklm-py {', '.join(found)} -> {version})")
PINNER
}

patch_all() {  # in the fork dir $1
  patch_app "$1/app.py"
  patch_switch "$1/app.py"
  pin_requirements "$1/requirements.txt"
}

if [ "$MODE" = check ]; then
  PY="${NLM_CHECK_PYTHON:-$WRAPPER/venv/bin/python}"
  [ -x "$PY" ] || { echo "ABORT: no $PY (the fork's venv) - or set NLM_CHECK_PYTHON" >&2; exit 1; }
  WORK="$(mktemp -d)"
  trap 'rm -rf "$WORK"' EXIT
  F="$WORK/fork"
  mkdir "$F" "$WORK/first"
  cp "$WRAPPER/app.py" "$WRAPPER/requirements.txt" "$F/"
  patch_all "$F" >/dev/null
  cp "$F"/* "$WORK/first/"
  patch_all "$F" >/dev/null
  fails=0
  expect() { local name="$1"; shift; if "$@"; then echo "  ✓ $name"; else echo "  ✗ FAIL $name"; fails=$((fails + 1)); fi; }
  unpinned() { grep -v '^[[:space:]]*notebooklm-py\[headless\]==' "$1" || true; }
  kept() { cmp -s "$1" "$2" || cmp -s "$1" "$3"; }
  same_auth() { python3 -c 'import sys; c = lambda p: (s := open(p, encoding="utf-8").read())[s.index("# 4. Re-login"):s.index("return {**result, **saved}")]
sys.exit(c(sys.argv[1]) != c(sys.argv[2]))' "$1" "$2"; }
  echo "the patches, on temporary copies"
  expect "requirements: notebooklm-py[headless] pinned to $NLM_PY_VERSION" grep -qE "^[[:space:]]*notebooklm-py\[headless\]==${NLM_PY_VERSION//./\\.}([[:space:]#;]|$)" "$F/requirements.txt"
  expect "...every other line untouched" diff -q <(unpinned "$WRAPPER/requirements.txt") <(unpinned "$F/requirements.txt")
  expect "...the original kept once (or nothing to change)" kept "$WRAPPER/requirements.txt" "$F/requirements.txt.pre-$NLM_PY_VERSION.bak" "$F/requirements.txt"
  expect "a second run of every patch changes nothing" diff -r "$WORK/first" "$F"
  S4="# 4. Re-login from the SRS app" OLD="$WRAPPER/app.py.pre-relogin.bak"
  if grep -qF "$S4" "$WRAPPER/app.py" && [ -f "$OLD" ] && ! grep -qF "$S4" "$OLD"; then
    mkdir "$WORK/fresh"; cp "$OLD" "$WORK/fresh/app.py"
    patch_app "$WORK/fresh/app.py" >/dev/null; patch_switch "$WORK/fresh/app.py" >/dev/null
    expect "a fork without §4 gets §4 + §5 in one run, the same code" same_auth "$WORK/fresh/app.py" "$F/app.py"
  fi
  "$PY" -c "import ast, sys; ast.parse(open(sys.argv[1]).read())" "$F/app.py"
  "$PY" - "$F" "$fails" <<'CHECK'

import asyncio, json, os, sys, tempfile
work = sys.argv[1]
os.environ["NOTEBOOKLM_HOME"] = tempfile.mkdtemp(prefix="nlm-check-home-", dir=os.path.dirname(work))
for k in ("NOTEBOOKLM_MASTER_TOKEN_JSON", "NOTEBOOKLM_STORAGE_STATE_JSON", "NOTEBOOKLM_AUTH_JSON",
          "NOTEBOOKLM_REST_API_KEY", "NOTEBOOKLM_STORAGE_PATH", "NOTEBOOKLM_PROFILE", "K_SERVICE"):
    os.environ.pop(k, None)
sys.path.insert(0, work)
import httpx
import notebooklm
import app as w
from fastapi.testclient import TestClient

print(f"the patched app.py, offline, on notebooklm-py {notebooklm.__version__}")
fails = int(sys.argv[2])
def check(name, ok):
    global fails
    print(("  ✓ " if ok else "  ✗ FAIL ") + name)
    fails += 0 if ok else 1

storage, master = w._auth_paths()
calls = {}
REJECTED = "oauth2_4/REJECTED-TOKEN-0000000000"
def fake_exchange(email, oauth_token, android_id):
    calls["exchange"] = (email, android_id)
    if oauth_token == REJECTED:
        raise w.MasterTokenError("exchange_token rejected the oauth_token (Error=BadAuthentication).")
    return "aas_et/FAKE-MASTER-TOKEN"
async def fake_mint(email, token, android_id):
    jar = httpx.Cookies()
    for n in ("SID", "APISID", "SAPISID"):
        jar.set(n, "v-" + n, domain=".google.com")
    return jar
async def fake_count(path):
    calls["count_path"] = str(path)
    return 7
w.exchange_master_token, w.mint_cookies, w._count_notebooks = fake_exchange, fake_mint, fake_count

with TestClient(w.app) as client:
    boot = lambda **body: client.post("/v1/auth/bootstrap", json=body)
    r = client.get("/v1/auth/status")
    check("status answers on an empty profile, naming no account", r.status_code == 200 and r.json()["account"] is None)
    check("...with the library version and the switch flag", r.json().get("library") == notebooklm.__version__ and r.json().get("switch") is True)
    check("a malformed token is a 400", boot(oauth_token="has space").status_code == 400)
    check("no account and no email is a 400", boot(oauth_token="oauth2_4/GOOD-TOKEN-0000000000").status_code == 400)
    r = boot(oauth_token=REJECTED, email="owner@example.test")
    check("a token Google rejects is a 400 and writes nothing", r.status_code == 400 and not master.exists() and not storage.exists())
    r = boot(oauth_token="oauth2_4/GOOD-TOKEN-0000000000", email="owner@example.test")
    b = r.json()
    check("a good token installs a proven session", r.status_code == 200 and b["ok"] and b["notebooks"] == 7 and master.exists() and storage.exists())
    check("...proven in a scratch profile, not the live one", "nlm-relogin-" in calls.get("count_path", ""))
    check("...both files 0600", (master.stat().st_mode & 0o777) == 0o600 and (storage.stat().st_mode & 0o777) == 0o600)
    rec = json.loads(master.read_text())
    check("...holding the exchanged master token", rec["master_token"] == "aas_et/FAKE-MASTER-TOKEN" and rec["email"] == "owner@example.test")
    check("...and outside Cloud Run it says it did not persist", b["persisted"] is False and "Cloud Run" in b["reason"])
    check("status now names the account", client.get("/v1/auth/status").json()["account"] == "owner@example.test")
    first_android = rec["android_id"]
    boot(oauth_token="oauth2_4/GOOD-TOKEN-1111111111")
    check("a renewal reuses the stored android_id (no new device)", calls["exchange"] == ("owner@example.test", first_android))
    r = boot(oauth_token="oauth2_4/GOOD-TOKEN-2222222222", email="someone@example.test")
    check("another account is a 409 naming the owner", r.status_code == 409 and "owner@example.test" in r.json()["detail"])
    before = master.read_text()
    async def failing_count(path):
        raise RuntimeError("boom")
    w._count_notebooks = failing_count
    r = boot(oauth_token="oauth2_4/GOOD-TOKEN-3333333333")
    check("an unprovable session is a 502 and the live login stays", r.status_code == 502 and master.read_text() == before)
    w._count_notebooks = fake_count
    r = boot(oauth_token="oauth2_4/GOOD-TOKEN-4444444444", replace=True)
    check("replace without an email is a 400 and writes nothing", r.status_code == 400 and master.read_text() == before)
    r = boot(oauth_token="oauth2_4/GOOD-TOKEN-5555555555", email="owner@example.test", replace=True)
    check("replace for the same account renews it (same android_id)", r.status_code == 200 and "switched" not in r.json() and calls["exchange"] == ("owner@example.test", first_android))
    r = boot(oauth_token="oauth2_4/GOOD-TOKEN-6666666666", email="someone@example.test", replace=True)
    b, rec = r.json(), json.loads(master.read_text())
    check("replace=true switches to another account", r.status_code == 200 and b.get("switched") is True and b.get("previous") == "owner@example.test" and b["account"] == "someone@example.test")
    check("...master_token.json holds it on a fresh android_id", rec["email"] == "someone@example.test" and rec["android_id"] != first_android and calls["exchange"] == ("someone@example.test", rec["android_id"]))
    check("...storage_state.json and status name it", w.get_account_email_for_storage(storage) == "someone@example.test" and client.get("/v1/auth/status").json()["account"] == "someone@example.test")
    r = boot(oauth_token="oauth2_4/GOOD-TOKEN-7777777777", email="owner@example.test")
    check("...and the old account is now the 409", r.status_code == 409 and "someone@example.test" in r.json()["detail"])

service = {
    "name": "projects/p/locations/europe-west3/services/notebooklm-api",
    "etag": '"e1"',
    "template": {"revision": "", "containers": [{"image": "img@sha256:abc", "env": [
        {"name": "NOTEBOOKLM_REST_API_KEY", "value": "k"},
        {"name": "NOTEBOOKLM_MASTER_TOKEN_JSON", "value": "old"},
        {"name": "NOTEBOOKLM_STORAGE_STATE_JSON", "value": "old"},
        {"name": "NOTEBOOKLM_HL", "value": "de"},
        {"name": "SECRET_REF", "valueSource": {"secretKeyRef": {"secret": "s", "version": "1"}}},
    ]}]},
    "traffic": [{"type": "TRAFFIC_TARGET_ALLOCATION_TYPE_LATEST", "percent": 100}],
}
seen = {"patch": None, "patches": 0, "conflict_once": False}
RUN = "run.googleapis.com/v2/projects/your-nlm-project-0000/locations/europe-west3/services/notebooklm-api"
def handler(request):
    url = str(request.url)
    if url.endswith("project/project-id"):
        return httpx.Response(200, text="your-nlm-project-0000")
    if url.endswith("instance/region"):
        return httpx.Response(200, text="projects/000000000001/regions/europe-west3")
    if url.endswith("service-accounts/default/token"):
        return httpx.Response(200, json={"access_token": "ya29.fake", "expires_in": 3599})
    if RUN in url and request.method == "GET":
        return httpx.Response(200, json=json.loads(json.dumps(service)))
    if RUN in url and request.method == "PATCH":
        seen["patches"] += 1
        if seen["conflict_once"] and seen["patches"] == 1:
            return httpx.Response(409, json={"error": {"status": "ABORTED"}})
        seen["patch"] = json.loads(request.content)
        return httpx.Response(200, json={"name": "projects/p/locations/europe-west3/operations/op-1"})
    return httpx.Response(404)
transport = httpx.MockTransport(handler)
persist = lambda: asyncio.run(w._persist_to_service({"NOTEBOOKLM_MASTER_TOKEN_JSON": "NEW-MT", "NOTEBOOKLM_STORAGE_STATE_JSON": "NEW-SS"}, transport=transport))
os.environ["K_SERVICE"] = "notebooklm-api"
out = persist()
env = {e["name"]: e for e in seen["patch"]["template"]["containers"][0]["env"]}
check("persist: both login variables replaced", out["persisted"] and env["NOTEBOOKLM_MASTER_TOKEN_JSON"]["value"] == "NEW-MT" and env["NOTEBOOKLM_STORAGE_STATE_JSON"]["value"] == "NEW-SS")
check("persist: every other variable sent unchanged", env["NOTEBOOKLM_REST_API_KEY"]["value"] == "k" and env["NOTEBOOKLM_HL"]["value"] == "de" and "valueSource" in env["SECRET_REF"] and len(env) == 5)
check("persist: image and etag ride along, no fixed revision name", seen["patch"]["template"]["containers"][0]["image"] == "img@sha256:abc" and seen["patch"]["etag"] == '"e1"' and "revision" not in seen["patch"]["template"])
check("persist: reports the operation and latest traffic", str(out.get("operation", "")).endswith("op-1") and out.get("traffic_latest") is True)
seen.update(patch=None, patches=0, conflict_once=True)
out = persist()
check("persist: a concurrent change (409) is read again and retried once", out["persisted"] and seen["patches"] == 2)
seen.update(patch=None, patches=0, conflict_once=False)
service["template"]["containers"][0]["env"] = [e for e in service["template"]["containers"][0]["env"] if e["name"] != "NOTEBOOKLM_REST_API_KEY"]
out = persist()
check("persist: refuses a service without the app's key and writes nothing", not out["persisted"] and seen["patches"] == 0)
os.environ.pop("K_SERVICE", None)
print("\nall wrapper checks passed" if not fails else f"\n{fails} check(s) FAILED")
sys.exit(1 if fails else 0)
CHECK
  exit 0
fi

patch_all "$WRAPPER"
P="--project=your-nlm-project-0000 --region=europe-west3"
echo
echo "Next — deploy it from source, NEVER with --env-vars-file (that replaces every live variable):"
echo "  cd $WRAPPER && gcloud run deploy notebooklm-api --source . $P"
echo "Then check Settings › Erweitert › NotebookLM: \"Anmeldung abgelaufen\" = a dead master token, renew it there (no rollback)."
echo "Rollback: gcloud run services update-traffic notebooklm-api --to-revisions=<previous revision>=100 $P"
echo "  It PINS traffic - no re-login or redeploy is served until: gcloud run services update-traffic notebooklm-api --to-latest $P"
