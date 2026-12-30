// TraiNex scraper: TrainexClient plus the pure parse* functions behind the Uni-Portal mirror.
// Suite: test:uni.
// SECTIONS (grep "^// §"):
//   §1 Constants and errors · §2 Small text helpers · §3 Europe/Berlin time handling
//   §4 Parsers · §5 The client
import { createHash } from "crypto";
import { parse as parseHtml, HTMLElement } from "node-html-parser";
import { UNFILED_FOLDER } from "@/lib/uni/uni-material-kinds";

/**
 * TraiNex scraper — the read-only client for the HMU campus system behind the
 * Uni-Portal tab (docs: none; the system is a ColdFusion frameset app, mapped
 * live on 2026-08-28 through the owner's logged-in session).
 *
 * Everything here was verified against the real portal:
 *
 *  - LOGIN is a plain form POST (fields `Login`, `Passwort`, hidden `Domaene`)
 *    whose action is read from the login page itself — the logged-out
 *    student_layout.cfm renders the form, so one GET self-configures the POST.
 *  - Every internal link carries a session token TRIPLE (TokCF19 / IDphp17 /
 *    sec18m, plus a timestamp). The names look version-suffixed, so tokens are
 *    NEVER constructed — the whole query fragment is harvested verbatim from
 *    the GoMenu <option> values and appended to navigation URLs.
 *  - Sections are opened via frameset.cfm?area=…&subarea=…, which redirects to
 *    the layout whose <iframe name="content_frame"> src is the real page.
 *  - The Stundenplan's LIST view links a native iCal export
 *    (einsatzplan_listenansicht_iCal.cfm) — the one stable machine-readable
 *    surface, so schedule sync parses ICS, not HTML tables.
 *  - The HTML is legacy tag soup: UPPERCASE tags, unclosed <option>s. Every
 *    regex is case-insensitive and no parser assumes closing tags.
 *  - Umlauts arrive UTF-8 today, but ColdFusion instances flip to
 *    windows-1252 per page — responses are decoded per Content-Type charset.
 *
 * The pure parse* functions take HTML strings and are pinned by
 * tests/test-uni.ts against synthetic fixtures that mirror the observed
 * markup (synthetic on purpose: real captures carry personal data, and this
 * worktree is auto-committed by other tooling).
 */

// §1 Constants and errors
export const TRAINEX_BASE = "https://www.trainex32.de/hmu24";

const PAGE_TIMEOUT_MS = 25_000;
const BINARY_TIMEOUT_MS = 120_000;
const MAX_HTML_BYTES = 4_000_000;
const MAX_REDIRECTS = 6;

export type TrainexErrorCode = "auth" | "session" | "network" | "parse" | "blocked";

export class TrainexError extends Error {
  code: TrainexErrorCode;
  constructor(code: TrainexErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = "TrainexError";
  }
}

// §2 Small text helpers

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  auml: "ä", ouml: "ö", uuml: "ü", Auml: "Ä", Ouml: "Ö", Uuml: "Ü", szlig: "ß",
  eacute: "é", egrave: "è", agrave: "à", ndash: "–", mdash: "—", euro: "€",
};

/** A code point past U+10FFFF would make fromCodePoint throw and abort the sync: keep the entity as written. */
function codePointOr(m: string, n: number): string {
  return n <= 0x10ffff ? String.fromCodePoint(n) : m;
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => codePointOr(m, parseInt(h, 16)))
    .replace(/&#(\d+);/g, (m, d) => codePointOr(m, parseInt(d, 10)))
    .replace(/&([a-zA-Z]+);/g, (m, name) => NAMED_ENTITIES[name] ?? m);
}

/**
 * decodeURIComponent that never throws. The portal writes raw text into hrefs
 * (`sprung=http://Zentrum für Forschung`), so a literal "%" ("95%_Seminar.pdf")
 * or a Latin-1 escape ("%FC") is ordinary input — and one URIError used to
 * abort the whole sync. Each valid UTF-8 escape run decodes; the rest stays as written.
 */
function safeDecodeUri(s: string): string {
  return s.replace(/(?:%[0-9a-f]{2})+/gi, (run) => {
    try { return decodeURIComponent(run); } catch { return run; }
  });
}

/** Collapse whitespace and decode entities — the normalizer for scraped labels. */
function clean(s: string): string {
  return decodeEntities(s).replace(/ /g, " ").replace(/\s+/g, " ").trim();
}

/**
 * THE parser entry point for every portal page.
 *
 * `lowerCaseTagName` is not cosmetic: the portal closes lowercase-opened
 * elements with UPPERCASE tags (`<a …>text</A>`), and node-html-parser then
 * discards the element AND collapses the surrounding <td>/<tr> with it. That
 * is how the Maileingang parsed to zero rows against real server HTML while
 * looking perfect in a browser, where the DOM has long since been normalised.
 * Never call parseHtml directly.
 */
function dom(html: string): HTMLElement {
  return parseHtml(html, { lowerCaseTagName: true });
}

/** Legacy-HTML fragment → readable plain text (<br> becomes a line break). */
export function htmlToText(html: string): string {
  const text = html
    // The portal writes its breaks as "\r<BR>". Treat the CR as whitespace,
    // NOT as a newline: as a newline it would double every break and defeat
    // the blank-line collapse below, and the raw CR would end up in the DB.
    .replace(/\r/g, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    // External links are wrapped in public/sprung.cfm?sprung=<real url> — unwrap.
    .replace(/<a[^>]+sprung\.cfm\?sprung=([^"'&\s>]+)[^>]*>[\s\S]*?<\/a>/gi, (_, url) => ` ${safeDecodeUri(url)} `)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|li)>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(text)
    .replace(/ /g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * First href matching `pattern`, in EITHER quote style. The portal mixes them
 * within one page (756 single- vs 19 double-quoted hrefs in one real archive
 * capture), and a double-quote-only regex is what left every material
 * undownloadable while the same markup looked fine in a browser.
 */
export function matchHref(html: string, pattern: RegExp): string | null {
  const src = pattern.source;
  const re = new RegExp(`href\\s*=\\s*(?:"([^"]*${src}[^"]*)"|'([^']*${src}[^']*)')`, "i");
  const m = html.match(re);
  return m ? (m[1] ?? m[2] ?? null) : null;
}

/** Cloudflare email-protection hash → plain address (XOR with the first byte). */
export function decodeCfEmail(hex: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < hex.length; i += 2) bytes.push(parseInt(hex.slice(i, i + 2), 16));
  if (!bytes.length || bytes.some((b) => Number.isNaN(b))) return "";
  const key = bytes[0];
  return bytes.slice(1).map((b) => String.fromCharCode(b ^ key)).join("");
}

// §3 Europe/Berlin time handling

/** What Europe/Berlin wall clocks show for an instant. */
function berlinParts(d: Date): { y: number; m: number; d: number; hh: number; mm: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parseInt(parts.find((p) => p.type === t)?.value ?? "0", 10);
  return { y: get("year"), m: get("month"), d: get("day"), hh: get("hour") % 24, mm: get("minute") };
}

/** The UTC instant at which Berlin wall clocks show the given local time.
 *  Probes both possible offsets (CET/CEST) and keeps the one that round-trips. */
export function berlinToUtc(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0): Date {
  for (const off of [2, 1]) {
    const candidate = new Date(Date.UTC(y, m - 1, d, hh - off, mm, ss));
    const p = berlinParts(candidate);
    if (p.y === y && p.m === m && p.d === d && p.hh === hh && p.mm === mm) return candidate;
  }
  return new Date(Date.UTC(y, m - 1, d, hh - 1, mm, ss)); // nonexistent local time (DST gap)
}

// §4 Parsers

export interface LoginForm {
  action: string;
  fields: Record<string, string>;
  userField: string;
  passField: string;
}

/** The login form as rendered on any logged-out page. Field NAMES and hidden
 *  values are read from the page, never assumed — only "the form that has a
 *  password input" is. */
export function parseLoginForm(html: string, pageUrl: string): LoginForm | null {
  const forms = [...html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gi)];
  for (const f of forms) {
    const body = f[1];
    const inputs = [...body.matchAll(/<input\b[^>]*>/gi)].map((m) => m[0]);
    const attr = (tag: string, name: string) => {
      const m = tag.match(new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
      return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? "") : "";
    };
    const passInput = inputs.find((i) => /type\s*=\s*["']?password/i.test(i));
    if (!passInput) continue;
    const passField = attr(passInput, "name") || "Passwort";
    const textInput = inputs.find((i) => /type\s*=\s*["']?text/i.test(i));
    const userField = (textInput && attr(textInput, "name")) || "Login";
    const fields: Record<string, string> = {};
    for (const i of inputs) {
      const type = (attr(i, "type") || "text").toLowerCase();
      const name = attr(i, "name");
      if (!name) continue;
      if (type === "hidden" || type === "submit") fields[name] = attr(i, "value");
    }
    const actionRaw = attr(f[0].match(/<form\b[^>]*>/i)?.[0] ?? "", "action");
    const action = new URL(actionRaw || pageUrl, pageUrl).href;
    return { action, fields, userField, passField };
  }
  return null;
}

/** Does this HTML render the login form (i.e. the session is not/no longer valid)? */
export function isLoginPage(html: string): boolean {
  return /<input\b[^>]*type\s*=\s*["']?password/i.test(html);
}

/** The session-token query fragment, harvested verbatim from the first GoMenu
 *  frameset option (area/subarea/save/pn stripped, tokens + timestamp kept). */
export function harvestTokenQuery(html: string): string | null {
  // Both quote styles: the portal mixes them within one page.
  const m = html.match(/<option[^>]+value\s*=\s*(?:"(frameset\.cfm\?[^"]+)"|'(frameset\.cfm\?[^']+)')/i);
  if (!m) return null;
  const query = decodeEntities(m[1] ?? m[2] ?? "").split("?")[1] ?? "";
  const kept = query
    .split("&")
    .filter((p) => p && !/^(area|subarea|save|pn)=/i.test(p));
  return kept.length ? kept.join("&") : null;
}

/** src of the layout's content iframe/frame — the real page of a section. */
export function parseContentFrameSrc(html: string): string | null {
  const named = html.match(/<i?frame\b[^>]*name\s*=\s*["']content_frame["'][^>]*>/i)
    ?? html.match(/<i?frame\b[^>]*id\s*=\s*["']content-iframe["'][^>]*>/i);
  const tag = named?.[0] ?? html.match(/<i?frame\b[^>]*src\s*=/i)?.[0];
  if (!tag) return null;
  const src = tag.match(/src\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  return src ? decodeEntities(src[1] ?? src[2] ?? "") : null;
}

export interface ParsedEvent {
  uid: string;
  start: Date;
  end: Date | null;
  title: string;
  location: string;
  description: string;
}

/** Minimal ICS parser for the portal's export. Handles folded lines, TZID /
 *  UTC / floating / all-day date forms (floating and all-day are Berlin —
 *  the portal's reality) and text unescaping. */
export function parseIcs(ics: string): ParsedEvent[] {
  const unfolded = ics.replace(/\r?\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);
  const events: ParsedEvent[] = [];
  let cur: Record<string, { params: string; value: string }> | null = null;
  for (const line of lines) {
    if (/^BEGIN:VEVENT/i.test(line)) { cur = {}; continue; }
    if (/^END:VEVENT/i.test(line)) {
      if (cur) {
        const ev = icsEvent(cur);
        if (ev) events.push(ev);
      }
      cur = null;
      continue;
    }
    if (!cur) continue;
    const idx = line.indexOf(":");
    if (idx < 0) continue;
    const left = line.slice(0, idx);
    const [prop, ...params] = left.split(";");
    cur[prop.toUpperCase()] = { params: params.join(";"), value: line.slice(idx + 1) };
  }
  return events;
}

function icsText(v: string | undefined): string {
  if (!v) return "";
  return v.replace(/\\n/gi, "\n").replace(/\\,/g, ",").replace(/\\;/g, ";").replace(/\\\\/g, "\\").trim();
}

function icsDate(entry: { params: string; value: string } | undefined): Date | null {
  if (!entry) return null;
  const v = entry.value.trim();
  let m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (m) {
    const [, y, mo, d, hh, mm, ss] = m;
    if (m[7] === "Z") return new Date(Date.UTC(+y, +mo - 1, +d, +hh, +mm, +(ss || 0)));
    // TZID=Europe/Berlin and floating times are both Berlin wall time here.
    return berlinToUtc(+y, +mo, +d, +hh, +mm, +(ss || 0));
  }
  m = v.match(/^(\d{4})(\d{2})(\d{2})$/); // VALUE=DATE (all-day)
  if (m) return berlinToUtc(+m[1], +m[2], +m[3], 0, 0, 0);
  return null;
}

function icsEvent(props: Record<string, { params: string; value: string }>): ParsedEvent | null {
  const start = icsDate(props.DTSTART);
  if (!start) return null;
  const title = clean(icsText(props.SUMMARY?.value)) || "(ohne Titel)";
  const location = clean(icsText(props.LOCATION?.value));
  const uid = icsText(props.UID?.value)
    || createHash("sha1").update(`${props.DTSTART?.value}|${title}|${location}`).digest("hex");
  return {
    uid,
    start,
    end: icsDate(props.DTEND),
    title,
    location,
    description: icsText(props.DESCRIPTION?.value),
  };
}

export interface ParsedMaterial {
  did: string;
  folderName: string;
  /** The archive section inside the folder ("Allgemein", "Seminar"): the label of the folder div's own row; "" when it
   *  names none. */
  subfolder: string;
  title: string;
  filename: string;
  fileType: string;
  sizeMb: number | null;
  dateText: string;
  uploadedBy: string;
  isNew: boolean;
  /** External target for a "Link" entry (public/sprung.cfm?…&sprung=<url>);
   *  null for a real file. Such entries have no downloadable bytes. */
  linkUrl: string | null;
}

/**
 * The whole Lernmaterial tree from one ausgabe.cfm page.
 *
 * The page is a table of Themen (folders). A folder's header row carries `<a name="t<folderId>">` and its title in
 * bold („02.01 Allgemeine Ordnungen“, „M8 Grundlagen der Medizin …“); below it one row per SECTION of the folder, each
 * with its label („Allgemein“ — the portal's default —, „Seminar“), a toggle (`rel="<id>_<listIndex>"`) and the files in
 * `<div id="<id>_<listIndex>">` — the index runs 0..n-1 across the page, and matching only `_0` is what once reduced 122
 * files to 14. (Structure and names: the raw page of 2026-08-28, 17 folders.)
 *
 * A file's folder (`folderTitleFor`): the header its div's id names, else the nearest header above its row; its section
 * (`subfolderTitleFor`): the label of its div's own row, whatever tag the label is written in. Rows are either real files
 * (`datei_laden.cfm?…DID=`) or link entries (`public/sprung.cfm?…DID=…&sprung=<url>`); both carry a DID and both belong
 * in the mirror.
 */
export function parseArchive(html: string): ParsedMaterial[] {
  const root = dom(html);
  const out: ParsedMaterial[] = [];
  const folderDivs = root
    .querySelectorAll("div")
    .filter((d) => FOLDER_DIV.test(d.getAttribute("id") ?? ""));
  const headers = headerTitles(root);
  for (const div of folderDivs) {
    const folderName = folderTitleFor(div, headers);
    const label = subfolderTitleFor(div);
    // a header row that holds its files itself names the folder, not a section of it
    const subfolder = label === folderName ? "" : label;
    for (const a of div.querySelectorAll("a")) {
      const href = decodeEntities(a.getAttribute("href") ?? "");
      const didMatch = href.match(/(?:datei_laden|sprung)\.cfm\?[^"']*?DID=(\d+)/i);
      if (!didMatch) continue;
      const isLink = /sprung\.cfm/i.test(href);
      const row = closestTag(a, "tr");
      const cells = row ? row.querySelectorAll("td") : [];
      const meta = cells.map((c) => clean(c.text));
      const sizeCell = meta.find((t) => /\(\s*[\d.,]+\s*MB\s*\)/i.test(t)) ?? "";
      // Anchored: the label before the size can be multi-word ("Word (docx)",
      // "Unbekannt/Binärdatei"), and an unanchored token grab turned those
      // into "" and "RDATEI".
      const sizeMatch = sizeCell.match(/^(.*?)\s*\(\s*([\d.,]+)\s*MB\s*\)$/);
      const dateCell = meta.find((t) => /^\d{2}\.\d{2}\.\d{4}$/.test(t)) ?? "";
      // Uploader link opens adress_bild.cfm in the same row.
      const uploaderA = row?.querySelectorAll("a").find((x) =>
        /adress_bild\.cfm/i.test((x.getAttribute("onclick") ?? "") + (x.getAttribute("href") ?? "")));
      // `title` is what the SERVER sends; data-original-title only exists once
      // the page's own tooltip script has moved it, i.e. never here.
      const tooltip = a.getAttribute("title") ?? a.getAttribute("data-original-title") ?? "";
      const filename = safeDecodeUri(href.match(/Filename=([^&]*)/i)?.[1] ?? "");
      out.push({
        did: didMatch[1],
        folderName,
        subfolder,
        title: clean(a.text) || filename || `Datei ${didMatch[1]}`,
        filename,
        // The extension is the reliable source; the label is the fallback.
        fileType: isLink
          ? "LINK"
          : (filename.match(/\.([A-Za-z0-9]{1,5})$/)?.[1] ?? sizeMatch?.[1] ?? "").toUpperCase(),
        sizeMb: sizeMatch ? parseFloat(sizeMatch[2].replace(",", ".")) : null,
        dateText: dateCell,
        uploadedBy: uploaderA ? clean(uploaderA.text) : "",
        isNew: /font-weight\s*:\s*bold/i.test(a.getAttribute("style") ?? "") || /noch nicht angeschaut/i.test(tooltip),
        linkUrl: isLink ? externalTarget(href) : null,
      });
    }
  }
  return out;
}

/**
 * The real destination behind public/sprung.cfm?…&sprung=<url>.
 *
 * Two kinds of portal sloppiness are handled: a double prefix
 * ("http://https://…"), and entries where somebody typed the TITLE into the
 * URL field ("http://CENE Centrum für Nachwuchsförderung"). The latter yields
 * null rather than a link that goes nowhere.
 */
function externalTarget(href: string): string | null {
  const raw = href.match(/[?&]sprung=([^&]+)/i)?.[1];
  if (!raw) return null;
  let url = safeDecodeUri(raw).trim().replace(/^https?:\/\/(?=https?:\/\/)/i, "");
  if (!/^https?:\/\//i.test(url)) url = "https://" + url.replace(/^\/+/, "");
  try {
    const host = new URL(url).hostname;
    // A real host has a dot and no spaces; anything else is prose, not a URL.
    if (!host.includes(".") || /\s/.test(host)) return null;
  } catch {
    return null;
  }
  return url;
}

function closestTag(el: HTMLElement, tag: string): HTMLElement | null {
  let cur: HTMLElement | null = el;
  const want = tag.toUpperCase();
  while (cur) {
    if (cur.tagName === want) return cur;
    cur = cur.parentNode as HTMLElement | null;
  }
  return null;
}

/** A folder's file container: `<div id="<id>_<listIndex>">`. */
const FOLDER_DIV = /^(\d+)_\d+$/;
/** A folder header's anchor: `<a name="t<folderId>">`. */
const HEADER_ANCHOR = /^t(\d+)$/;
/** The toggle's words and the table's column head: never a folder or a section. */
const NOT_A_NAME = /^(auf|zu|Thema)$/i;

const rowsOf = (table: HTMLElement | null): HTMLElement[] =>
  ((table?.childNodes ?? []) as unknown as HTMLElement[]).filter((n) => n.tagName === "TR");
const isFolderDiv = (el: HTMLElement): boolean => el.tagName === "DIV" && FOLDER_DIV.test(el.getAttribute("id") ?? "");
const holdsFolderDiv = (row: HTMLElement): boolean => row.querySelectorAll("div").some(isFolderDiv);
/** Is `el` part of a file container of `row` (a file's own markup), not of the row's own cells? */
function inContainer(el: HTMLElement, row: HTMLElement): boolean {
  for (let cur: HTMLElement | null = el; cur && cur !== row; cur = cur.parentNode as HTMLElement | null) if (isFolderDiv(cur)) return true;
  return false;
}

/** A header row's folder: the id its anchor names and its title — the row's first bold text, else the anchor's cell. A
 *  row without such an anchor is no header; what stands inside a file container of the row is a file's, never the header's. */
function headerOf(row: HTMLElement): { id: string; title: string } | null {
  for (const a of row.querySelectorAll("a")) {
    const id = HEADER_ANCHOR.exec(a.getAttribute("name") ?? "")?.[1];
    if (!id || inContainer(a, row)) continue;
    const bold = row.querySelectorAll("b").filter((b) => !inContainer(b, row)).map((b) => clean(b.text)).find((t) => t && !NOT_A_NAME.test(t));
    const title = bold ?? clean((closestTag(a, "td") ?? row).text);
    if (title) return { id, title };
  }
  return null;
}

/** Every folder header of the page: folder id → title (a row inside a container's own table is found by its own row). */
function headerTitles(root: HTMLElement): Map<string, string> {
  const out = new Map<string, string>();
  for (const row of root.querySelectorAll("tr")) {
    const h = headerOf(row);
    if (h && !out.has(h.id)) out.set(h.id, h.title);
  }
  return out;
}

/**
 * The folder (Thema) a file container belongs to. In this order: the header its own id names (`t<id>` for a div
 * `<id>_<n>`); the nearest header row above its row, at its table's level or an enclosing one (a later section of a
 * folder, a nested table); on a page without header anchors, the first bold text of the nearest row above that holds no
 * file container itself (a section's own label is never a folder); else `UNFILED_FOLDER`.
 */
function folderTitleFor(folderDiv: HTMLElement, headers: ReadonlyMap<string, string>): string {
  const own = headers.get(FOLDER_DIV.exec(folderDiv.getAttribute("id") ?? "")?.[1] ?? "");
  if (own) return own;
  let legacy: string | null = null;
  for (let row = closestTag(folderDiv, "tr"); row; row = row.parentNode ? closestTag(row.parentNode as HTMLElement, "tr") : null) {
    const siblings = rowsOf(row.parentNode as HTMLElement | null);
    for (let i = siblings.indexOf(row) - 1; i >= 0; i--) {
      const h = headerOf(siblings[i]);
      if (h) return h.title;
      if (legacy === null && !holdsFolderDiv(siblings[i])) {
        const b = siblings[i].querySelector("b");
        const text = b ? clean(b.text) : "";
        if (text && !NOT_A_NAME.test(text)) legacy = text;
      }
    }
  }
  return legacy ?? UNFILED_FOLDER;
}

/**
 * The section a file container holds: the label of the div's OWN row. The label's cell is the one with this div's toggle
 * (`rel` = the div's id; „[aufklappen] <b>Seminar</b>“) — its text without the toggle, whatever tag the label is written
 * in. A row without a toggle: its first bold text that is no toggle word and no bold file title inside the div. "" when
 * the row names none. Never feeds folderName, whose values key notebooks and deck modules.
 */
function subfolderTitleFor(folderDiv: HTMLElement): string {
  const row = closestTag(folderDiv, "tr");
  if (!row) return "";
  const inside = (el: HTMLElement) => {
    for (let cur: HTMLElement | null = el; cur; cur = cur.parentNode as HTMLElement | null) if (cur === folderDiv) return true;
    return false;
  };
  const id = folderDiv.getAttribute("id") ?? "";
  const isToggle = (a: HTMLElement) => a.getAttribute("rel") === id || /archivShowHide/i.test(a.rawAttrs ?? "");
  const cells = ((row.childNodes ?? []) as unknown as HTMLElement[]).filter((n) => n.tagName === "TD" && !n.querySelectorAll("div").includes(folderDiv));
  const cell = cells.find((c) => c.querySelectorAll("a").some((a) => a.getAttribute("rel") === id)) ?? cells.find((c) => c.querySelectorAll("a").some(isToggle));
  if (cell) {
    let text = cell.text;
    for (const a of cell.querySelectorAll("a").filter(isToggle)) text = text.replace(a.text, " ");
    const label = clean(text.replace(/[[\]]/g, " "));
    return NOT_A_NAME.test(label) ? "" : label;
  }
  for (const b of row.querySelectorAll("b")) {
    const text = inside(b) ? "" : clean(b.text);
    if (text && !NOT_A_NAME.test(text)) return text;
  }
  return "";
}

export interface ParsedMailRow {
  mid: string;
  subject: string;
  sender: string;
  dateText: string;
  /** Relative popup URL with per-mail access params (con/r2d2/mid) — resolve
   *  against the list page's URL. */
  popupUrl: string;
}

/**
 * The Maileingang list. A row is a mail iff it opens maileingang_mail_popup.
 *
 * Driven off the OPENER ANCHORS, not off `querySelectorAll("tr")`: the mail
 * table is nested inside two wrapper tables, so every mail has three ancestor
 * rows and a row-driven loop emitted each mail three times — the copies
 * carrying the whole page (script text and session tokens included) as their
 * date. Walking up from the anchor to its nearest row, and keeping only the
 * cells that belong to THAT row, is what makes one mail one row.
 */
export function parseMailList(html: string): ParsedMailRow[] {
  const root = dom(html);
  const out: ParsedMailRow[] = [];
  for (const opener of root.querySelectorAll("a")) {
    const onclick = decodeEntities(opener.getAttribute("onclick") ?? "");
    if (!/maileingang_mail_popup\.cfm/i.test(onclick)) continue;
    const urlMatch = onclick.match(/'(maileingang_mail_popup\.cfm[^']*)'/i);
    const mid = onclick.match(/[?&]mid=(\d+)/i)?.[1];
    if (!urlMatch || !mid) continue;
    const row = closestTag(opener, "tr");
    // Own cells only — a nested table's cells belong to their own row.
    const cells = row ? row.querySelectorAll("td").filter((td) => closestTag(td, "tr") === row) : [];
    const senderA = row?.querySelectorAll("a").find((a) =>
      /adress_bild\.cfm/i.test(a.getAttribute("onclick") ?? ""));
    out.push({
      mid,
      // `title` is the server's attribute; data-original-title is the
      // browser-side rename and stays as a second chance only.
      subject: clean(opener.text)
        || clean(cells[1]?.getAttribute("title") ?? cells[1]?.getAttribute("data-original-title") ?? "")
        || "(ohne Betreff)",
      sender: senderA ? clean(senderA.text) : "",
      dateText: clean(cells[0]?.text ?? "").replace(/\s*um\s*/, " um "),
      popupUrl: urlMatch[1],
    });
  }
  return out;
}

/** "Mi., 19.08.2026 um 11:34 Uhr" (or the English variant) → UTC instant. */
export function parseMailDate(dateText: string): Date | null {
  const m = dateText.match(/(\d{2})\.(\d{2})\.(\d{4})(?:.*?(\d{1,2})[:.](\d{2}))?/);
  if (!m) return null;
  return berlinToUtc(+m[3], +m[2], +m[1], m[4] ? +m[4] : 12, m[5] ? +m[5] : 0);
}

export interface ParsedMailBody {
  body: string;
  senderEmail: string;
  attachments: { fn: string; url: string }[];
}

/** One mail's popup page: label/value rows (Von / Betreff / Datum / Mail-Text /
 *  Anhang). The body is the single-cell row following the "Mail-Text" label. */
export function parseMailPopup(html: string, pageUrl: string): ParsedMailBody {
  const root = dom(html);
  let body = "";
  let senderEmail = "";
  const attachments: { fn: string; url: string }[] = [];

  const rows = root.querySelectorAll("tr");
  for (let i = 0; i < rows.length; i++) {
    const label = clean(rows[i].querySelectorAll("td")[0]?.text ?? "");
    if (/^Von\b/i.test(label) || /^From\b/i.test(label)) {
      const cf = rows[i].innerHTML.match(/email-protection#([0-9a-f]+)/i);
      if (cf) senderEmail = decodeCfEmail(cf[1]);
    }
    if (/^Mail-?Text/i.test(label)) {
      // The body row is the next row that actually carries text.
      for (let j = i + 1; j < rows.length; j++) {
        const cellHtml = rows[j].querySelectorAll("td")[0]?.innerHTML ?? "";
        if (/Anhang|Attachment/i.test(clean(rows[j].text)) && rows[j].querySelectorAll("a").length) break;
        const text = htmlToText(cellHtml);
        if (text) { body = text; break; }
      }
    }
    if (/^(Anhang|Attachment)/i.test(label)) {
      for (const a of rows[i].querySelectorAll("a")) {
        const href = decodeEntities(a.getAttribute("href") ?? "");
        if (/get_mail_attachment\.cfm/i.test(href)) {
          attachments.push({ fn: clean(a.text), url: new URL(href, pageUrl).href });
        }
      }
    }
  }
  return { body, senderEmail, attachments };
}

export interface ParsedNotice {
  extId: string;
  title: string;
  body: string;
  author: string;
  dateText: string;
  postedAt: Date | null;
}

/** Aktuelles announcements: <div class="box news"> with an <h3> title and a
 *  div.inner id="message<extId>" body ending in "(dd.mm.yy, author)". */
export function parseNotices(html: string): ParsedNotice[] {
  const root = dom(html);
  const out: ParsedNotice[] = [];
  for (const box of root.querySelectorAll("div.box.news")) {
    const inner = box.querySelectorAll("div").find((d) => /^message\d+$/.test(d.getAttribute("id") ?? ""));
    const extId = inner?.getAttribute("id")?.replace("message", "")
      ?? createHash("sha1").update(clean(box.querySelector("h3")?.text ?? box.text)).digest("hex").slice(0, 12);
    const title = clean(box.querySelector("h3")?.text ?? "") || "(ohne Titel)";
    const bodyText = htmlToText(inner?.innerHTML ?? "");
    const foot = [...bodyText.matchAll(/\((\d{2})\.(\d{2})\.(\d{2,4}),?\s*([^)]*)\)\s*$/gm)].pop();
    let postedAt: Date | null = null;
    let dateText = "";
    let author = "";
    if (foot) {
      dateText = `${foot[1]}.${foot[2]}.${foot[3]}`;
      author = clean(foot[4] ?? "");
      const year = foot[3].length === 2 ? 2000 + +foot[3] : +foot[3];
      postedAt = berlinToUtc(year, +foot[2], +foot[1], 12, 0);
    }
    out.push({
      extId,
      title,
      body: foot ? bodyText.slice(0, bodyText.lastIndexOf(foot[0])).trim() : bodyText,
      author,
      dateText,
      postedAt,
    });
  }
  return out;
}

// §5 The client

export interface TrainexPage {
  status: number;
  finalUrl: string;
  html: string;
}

export class TrainexClient {
  private cookies = new Map<string, string>();
  private tokenQuery: string | null = null;
  readonly base: string;

  constructor(base: string = TRAINEX_BASE) {
    this.base = base.replace(/\/$/, "");
  }

  private cookieHeader(): string {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  private absorbCookies(res: Response): void {
    const raw: string[] = res.headers.getSetCookie?.() ?? [];
    for (const line of raw) {
      const [pair] = line.split(";");
      const eq = pair.indexOf("=");
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }

  /** Cookie-jarred fetch with MANUAL redirects (auto-follow drops Set-Cookie
   *  from intermediate hops) and per-charset decoding. */
  private async request(url: string, init: RequestInit = {}, timeoutMs = PAGE_TIMEOUT_MS): Promise<{ res: Response; finalUrl: string }> {
    let current = url;
    let method = init.method ?? "GET";
    let body = init.body;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), timeoutMs);
      let res: Response;
      try {
        res = await fetch(current, {
          method,
          body,
          redirect: "manual",
          signal: ctrl.signal,
          headers: {
            // Full browser fingerprint: Cloudflare sits in front of the portal
            // and challenges bare clients from the datacentre regions it
            // refuses (a us-central1 Cloud Run probe hit this on 2026-08-28;
            // europe-west3 passes). Residential egress passes regardless;
            // these headers are the best a plain fetch can do from a server.
            // Accept-Encoding stays UNSET on purpose — setting it manually
            // stops undici from auto-decompressing the body.
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "de-DE,de;q=0.9,en;q=0.6",
            "sec-ch-ua": '"Chromium";v="126", "Not.A/Brand";v="8", "Google Chrome";v="126"',
            "sec-ch-ua-mobile": "?0",
            "sec-ch-ua-platform": '"macOS"',
            "Sec-Fetch-Dest": "document",
            "Sec-Fetch-Mode": "navigate",
            "Sec-Fetch-Site": "same-origin",
            "Upgrade-Insecure-Requests": "1",
            ...(this.cookies.size ? { Cookie: this.cookieHeader() } : {}),
            ...(init.headers as Record<string, string> | undefined),
          },
        });
      } catch (err) {
        throw new TrainexError("network", `TraiNex nicht erreichbar (${err instanceof Error ? err.message : String(err)})`);
      } finally {
        clearTimeout(t);
      }
      this.absorbCookies(res);
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get("location");
        if (!loc) return { res, finalUrl: current };
        await res.arrayBuffer().catch(() => undefined); // drain
        current = new URL(loc, current).href;
        if (res.status !== 307 && res.status !== 308) { method = "GET"; body = undefined; }
        continue;
      }
      return { res, finalUrl: current };
    }
    throw new TrainexError("network", "TraiNex: zu viele Weiterleitungen");
  }

  private async decode(res: Response): Promise<string> {
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_HTML_BYTES) throw new TrainexError("parse", "TraiNex-Seite unerwartet groß");
    const ct = res.headers.get("content-type") ?? "";
    const charset = ct.match(/charset=([\w-]+)/i)?.[1]?.toLowerCase() ?? "utf-8";
    try {
      return new TextDecoder(charset === "iso-8859-1" ? "windows-1252" : charset).decode(buf);
    } catch {
      return new TextDecoder("utf-8").decode(buf);
    }
  }

  async getPage(url: string, init: RequestInit = {}): Promise<TrainexPage> {
    const { res, finalUrl } = await this.request(url, init);
    const html = await this.decode(res);
    if (res.status === 403 || res.status === 503) {
      if (/cf-|cloudflare|just a moment/i.test(html)) {
        throw new TrainexError("blocked", "TraiNex (Cloudflare) blockiert Server-Zugriffe gerade — später erneut versuchen");
      }
    }
    if (res.status >= 400) throw new TrainexError("network", `TraiNex antwortete mit HTTP ${res.status}`);
    return { status: res.status, finalUrl, html };
  }

  /** Log in with the user's portal credentials. Self-configures from the login
   *  form the portal renders; throws TrainexError("auth") on bad credentials. */
  async login(username: string, password: string): Promise<void> {
    const entry = await this.getPage(`${this.base}/navigation/student_layout.cfm`);
    if (!isLoginPage(entry.html)) {
      // Already authenticated (cached client) — nothing to do.
      if (harvestTokenQuery(entry.html)) { this.tokenQuery = harvestTokenQuery(entry.html); return; }
    }
    const form = parseLoginForm(entry.html, entry.finalUrl);
    if (!form) throw new TrainexError("parse", "TraiNex-Loginformular nicht gefunden — hat sich die Seite geändert?");
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(form.fields)) params.set(k, v);
    params.set(form.userField, username);
    params.set(form.passField, password);
    const after = await this.getPage(form.action, {
      method: "POST",
      body: params.toString(),
      headers: { "Content-Type": "application/x-www-form-urlencoded", Referer: entry.finalUrl },
    });
    let landing = after;
    if (isLoginPage(landing.html)) {
      throw new TrainexError("auth", "TraiNex hat den Login abgelehnt — Login oder Passwort prüfen");
    }
    if (!harvestTokenQuery(landing.html)) {
      landing = await this.getPage(`${this.base}/navigation/student_layout.cfm`);
      if (isLoginPage(landing.html)) {
        throw new TrainexError("auth", "TraiNex hat den Login abgelehnt — Login oder Passwort prüfen");
      }
    }
    this.tokenQuery = harvestTokenQuery(landing.html);
    if (!this.tokenQuery) throw new TrainexError("parse", "TraiNex-Sitzungstoken nicht gefunden — hat sich die Navigation geändert?");
  }

  get authenticated(): boolean {
    return this.tokenQuery !== null;
  }

  /** Open a portal section (frameset → content iframe) and return its page. */
  async openSection(area: string, subarea: string): Promise<TrainexPage> {
    if (!this.tokenQuery) throw new TrainexError("session", "Nicht eingeloggt");
    const sub = subarea ? `&subarea=${encodeURIComponent(subarea)}` : "";
    const layout = await this.getPage(`${this.base}/navigation/frameset.cfm?area=${encodeURIComponent(area)}${sub}&${this.tokenQuery}`);
    if (isLoginPage(layout.html)) throw new TrainexError("session", "TraiNex-Sitzung abgelaufen");
    const src = parseContentFrameSrc(layout.html);
    if (!src) return layout; // some flows land directly on the content page
    const page = await this.getPage(new URL(src, layout.finalUrl).href);
    if (isLoginPage(page.html)) throw new TrainexError("session", "TraiNex-Sitzung abgelaufen");
    return page;
  }

  /** The Stundenplan's iCal export from `fromDate` on. Returns the ICS text —
   *  a valid empty VCALENDAR when the university has not published the plan. */
  async fetchScheduleIcs(fromDate: Date): Promise<{ ics: string; planEmpty: boolean }> {
    let list = await this.openSection("kursraum", "studienplan");
    if (!/iCal\.cfm/i.test(list.html)) {
      // The section remembers the last-used view; the week grid links the list.
      const toList = matchHref(list.html, /listenansicht/i);
      if (toList) list = await this.getPage(new URL(decodeEntities(toList), list.finalUrl).href);
    }
    const icalHref = matchHref(list.html, /iCal\.cfm/i);
    if (!icalHref) throw new TrainexError("parse", "iCal-Export im Stundenplan nicht gefunden — hat sich die Seite geändert?");
    const p = berlinParts(fromDate);
    const icalUrl = new URL(decodeEntities(icalHref), list.finalUrl);
    // The link carries today's date — rewrite it to the window start. The token
    // params travel along untouched.
    icalUrl.search = icalUrl.search
      .replace(/([?&]utag=)\d+/i, `$1${p.d}`)
      .replace(/([?&]umonat=)\d+/i, `$1${p.m}`)
      .replace(/([?&]ujahr=)\d+/i, `$1${p.y}`);
    const { res } = await this.request(icalUrl.href);
    const ics = await this.decode(res);
    if (!/BEGIN:VCALENDAR/i.test(ics)) throw new TrainexError("parse", "iCal-Export lieferte keinen Kalender");
    return { ics, planEmpty: /keine weiteren Termine/i.test(list.html) };
  }

  async fetchArchivePage(): Promise<TrainexPage> {
    return this.openSection("kursraum", "archiv");
  }

  async fetchMailListPage(): Promise<TrainexPage> {
    return this.openSection("kursraum", "maileingang");
  }

  async fetchNoticesPage(): Promise<TrainexPage> {
    return this.openSection("start", "start");
  }

  /** Live download URL for a material (datei_laden link incl. the volatile
   *  did_sec token) — resolved fresh from the archive page each time. Both
   *  quote styles: the archive emits its file links single-quoted, and the
   *  double-quote-only version of this regex resolved 0 of 122. */
  async resolveMaterialUrl(did: string): Promise<{ url: string; referer: string } | null> {
    // `did` is interpolated into a regex — never trust it unvalidated.
    if (!/^\d{1,12}$/.test(did)) return null;
    const page = await this.fetchArchivePage();
    const re = new RegExp(`href\\s*=\\s*(?:"([^"]*datei_laden\\.cfm\\?[^"]*?DID=${did}&[^"]*)"|'([^']*datei_laden\\.cfm\\?[^']*?DID=${did}&[^']*)')`, "i");
    const m = page.html.match(re);
    const href = m ? (m[1] ?? m[2]) : undefined;
    return href ? { url: new URL(decodeEntities(href), page.finalUrl).href, referer: page.finalUrl } : null;
  }

  /**
   * Binary fetch through the session (materials, attachments).
   *
   * Mail attachments do NOT answer with the file: get_mail_attachment.cfm
   * first serves an interstitial ("Starten Sie den Download bitte durch Klick
   * auf den Link…") whose own link carries `downloadStart=1`. That page is
   * HTML, ~2 KB, and would otherwise be handed to the user as their PDF — so
   * one hop through it is part of downloading, not a special case for callers.
   */
  async downloadBinary(url: string, referer?: string, hop = 0): Promise<{ buffer: Buffer; contentType: string }> {
    const { res } = await this.request(url, referer ? { headers: { Referer: referer } } : {}, BINARY_TIMEOUT_MS);
    if (res.status >= 400) throw new TrainexError("network", `Download fehlgeschlagen (HTTP ${res.status})`);
    const buf = Buffer.from(await res.arrayBuffer());
    const ct = res.headers.get("content-type") ?? "application/octet-stream";
    if (/text\/html/i.test(ct)) {
      const head = buf.toString("utf8", 0, Math.min(buf.length, 65536));
      // A session bounce serves the login page instead of the file.
      if (isLoginPage(head)) throw new TrainexError("session", "TraiNex-Sitzung abgelaufen");
      const start = hop === 0 ? matchHref(head, /downloadStart=1/i) : null;
      if (start) return this.downloadBinary(new URL(decodeEntities(start), url).href, url, hop + 1);
    }
    return { buffer: buf, contentType: ct };
  }
}
