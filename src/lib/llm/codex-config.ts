// The private CODEX_HOME every Codex run and sign-in gets: the config.toml that turns a coding agent into a plain model
// call, and the environment the CLI sees. Server only. Suite: codex.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CODEX_EFFORT } from "./codex-models";

/**
 * Measured against codex-cli 0.180.0 on 2027-01-02 (the version the Dockerfile pins):
 *
 *   • a key or feature this CLI does not know is a notice here, while on the command line `--disable <unknown>` ends the
 *     run — so every switch stands in this file;
 *   • with the features below off and no subagents (a picture's run alone switches two back on, codex-image.ts), no tool is left that reads a file, runs a command or reaches the web.
 *     That matters: what the model reads is uploaded material and typed answers, and nothing written in them may make it
 *     run something on this server;
 *   • with the two `include_…` keys and the skills off, a request tells nothing about this machine.
 */
const FEATURES_OFF = [
  "apps", "auth_elicitation", "browser_use", "code_mode_host", "computer_use", "goals", "hooks", "image_generation", "in_app_browser", "multi_agent",
  "plugins", "remote_plugin", "shell_snapshot", "shell_tool", "skill_mcp_dependency_install", "sleep_tool", "tool_suggest", "unified_exec",
  "view_image", "workspace_dependencies",
] as const;

/** `forced_login_method`: the subscription only, never an API key's bill. `cli_auth_credentials_store`: the tokens lie in
 *  the file codex-login.ts keeps, not in a keyring. */
export const CODEX_CONFIG = `forced_login_method = "chatgpt"
cli_auth_credentials_store = "file"
approval_policy = "never"
sandbox_mode = "read-only"
web_search = "disabled"
model_reasoning_effort = "${CODEX_EFFORT}"
include_environment_context = false
include_permissions_instructions = false
project_doc_max_bytes = 0
check_for_update_on_startup = false

[agents]
enabled = false

[analytics]
enabled = false

[history]
persistence = "none"

[skills]
include_instructions = false

[skills.bundled]
enabled = false

[features]
${FEATURES_OFF.map((name) => `${name} = false`).join("\n")}
`;

/** A fresh CODEX_HOME. mkdtemp makes it 0700: the tokens that come into it are this process's alone. */
export async function makeCodexHome(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "codex-home-"));
  await fs.writeFile(path.join(dir, "config.toml"), CODEX_CONFIG);
  return dir;
}

/** What the CLI gets of this server's environment: where programs are and how the network is reached. Everything else
 *  (the database, the secrets, every API key) stays out. */
const PASSED_ON = ["PATH", "LANG", "LC_ALL", "TMPDIR", "HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "no_proxy", "all_proxy", "SSL_CERT_FILE", "SSL_CERT_DIR", "CODEX_CA_CERTIFICATE"];

/** `TZ=UTC`: a limit's „try again at 2:06 PM“ is this process's local time (codex-errors.ts › codexResetInMs). */
export function codexEnv(home: string): NodeJS.ProcessEnv {
  const env: Record<string, string> = { HOME: home, CODEX_HOME: home, TZ: "UTC" };
  for (const name of PASSED_ON) {
    const value = process.env[name];
    if (value) env[name] = value;
  }
  return env as NodeJS.ProcessEnv;
}
