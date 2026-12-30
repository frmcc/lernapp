/**
 * Whose app is this?
 *
 * `ADMIN_EMAILS` — comma-separated Google-login emails of the owner: their account sets itself up
 * (owner-setup.ts) and only it sees Settings › „KI“
 * (same separator-tolerant parsing as the feature-flag allowlists). Unset means
 * nobody is admin; `deploy-vps.sh` refuses to deploy without it.
 */

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  const csv = process.env.ADMIN_EMAILS || "";
  return csv
    .split(/[,|;]/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}
