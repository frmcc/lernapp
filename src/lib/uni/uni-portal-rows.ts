/**
 * The Uni-Portal tab's client data: the /api/uni/data row types, the sync and
 * live-timer intervals, the Cloudflare-block check and the armed-confirm timeout —
 * shared by the panel, its data hook and its views.
 */

export interface UniEventRow { id: string; uid: string; start: string; end: string | null; title: string; location: string; description: string }
/** A portal file. `isNew` is TraiNex's bold („noch nicht angeschaut“), `readAt` the app's own „gelesen“ (ISO; null =
 *  not opened or marked here) — unread is `src/lib/uni/uni-material-kinds.ts › isUnread`; `subfolder` the archive
 *  subfolder ("" = none named). */
export interface UniMaterialRow {
  did: string; folderName: string; subfolder: string; title: string; filename: string; fileType: string; sizeMb: number | null;
  dateText: string; uploadedBy: string; isNew: boolean; readAt: string | null; gone: boolean; linkUrl: string | null;
}
export interface UniMessageRow { mid: string; subject: string; sender: string; senderEmail: string; dateText: string; sentAt: string | null; body: string; attachments: { fn: string; url: string }[] }
export interface UniNotebookRow {
  /** "org": the one notebook of the drawer „Organisatorisches“ (scopeKey "org"). */
  scope: "folder" | "material" | "org";
  scopeKey: string;
  title: string;
  notebookUrl: string | null;
  status: string; // pending | ready | error
  error: string | null;
  sourceCount: number;
  createdAt: string;
  /** The sources changed since this notebook was built — the link becomes an
   *  offer to make a new one (the old notebook is never deleted). */
  stale: boolean;
}
/** The one scopeKey of scope "org": a user has one notebook of all organisational folders at a time
 *  (`src/lib/uni/uni-notebook.ts › resolveOrgTarget`). */
export const ORG_SCOPE_KEY = "org";
export interface UniNoticeRow { extId: string; title: string; body: string; author: string; dateText: string; postedAt: string | null; gone: boolean }
export interface UniData {
  configured: boolean;
  username: string | null;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  summary: { planEmpty?: boolean; newMaterials?: number; newMessages?: number } | null;
  syncing: boolean;
  events: UniEventRow[];
  materials: UniMaterialRow[];
  notebooks: UniNotebookRow[];
  messages: UniMessageRow[];
  notices: UniNoticeRow[];
}

/** The Stundenplan's window: /api/uni/data reads events from this far back, at most EVENT_TAKE rows, and colours them
 *  (uni-schedule.ts › assignSlots). */
export const EVENT_LOOKBACK_MS = 14 * 24 * 3600 * 1000;
export const EVENT_TAKE = 800;

/** Opening the tab with a mirror older than this triggers a sync by itself. */
export const STALE_MS = 15 * 60_000;
/** While the tab is open, visible and touched in the last 10 min (`src/lib/ui/recent-touch.ts`), sync this often —
 *  silently. */
export const LIVE_SYNC_MS = 5 * 60_000;
/** …and read the mirror this often, which also catches syncs that other
 *  devices or the hourly schedule brought in. Cheap: one DB read. */
export const LIVE_REFRESH_MS = 60_000;
/** Delegated sync: how long to watch lastSyncAt for movement (the Mac agent
 *  polls every minute and a full sync takes ~10-20 s). */
export const DELEGATE_WAIT_MS = 180_000;
export const DELEGATE_POLL_MS = 5_000;

/** Did the last sync die on Cloudflare's region challenge? Matched on
 *  the persisted status text (both the raw scraper message and the routes'
 *  guidance phrasing name Cloudflare). */
export function isBlockedStatus(status: string | null | undefined): boolean {
  return !!status && /cloudflare/i.test(status);
}

export type UniTab = "plan" | "materials" | "mail" | "news";

/** How long an armed "Trennen" (ConnectCard) waits before disarming itself —
 *  the same 5 s the dashboard's two-press confirms use. */
export const ARM_CONFIRM_MS = 5000;
