// Web push (sendPushNotification) with VAPID details set at module load.
import { prisma } from "@/lib/db";
import webpush from "web-push";

/**
 * The VAPID "subject" the push service sees, normalised.
 *
 * web-push VALIDATES this string at call time: `new URL(subject)` must parse
 * and the protocol must be `https:` or `mailto:`, otherwise setVapidDetails
 * THROWS — and it is called at module scope, so a bad value does not degrade
 * push, it makes every route that imports this module fail to load.
 *
 * That is not hypothetical. `.env` holds VAPID_EMAIL as a bare address, and
 * until 2026-09-10 `deploy-gcp.sh` forwarded the unread `VAPID_SUBJECT`
 * instead — so prod silently ran on the placeholder below and nobody noticed
 * the bare address had never been parsed. Now that the real variable is
 * forwarded, the raw value would reach this line and throw on boot.
 *
 * So: a value that already carries a scheme is used verbatim, a bare address
 * gets the `mailto:` it was always meant to have, and anything still
 * unparsable falls back to the placeholder rather than taking the process
 * down — a wrong subject costs a contact address on a push receipt, a throw
 * costs every notification.
 */
const FALLBACK_SUBJECT = "mailto:srs@example.com";
function vapidSubject(): string {
  const raw = (process.env.VAPID_EMAIL || "").trim();
  if (!raw) return FALLBACK_SUBJECT;
  const candidate = /^(https?|mailto):/i.test(raw) ? raw : `mailto:${raw}`;
  try {
    const url = new URL(candidate);
    if (url.protocol === "https:" || url.protocol === "mailto:") return candidate;
  } catch { /* not a URL at all — fall through */ }
  console.warn("[push] VAPID_EMAIL is neither an https: URL nor an email address — using the placeholder subject.");
  return FALLBACK_SUBJECT;
}

if (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(
    vapidSubject(),
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
}

export async function sendPushNotification(payload: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  userId?: string;
}) {
  if (!payload.userId) {
    console.warn("Attempted to send push notification without a userId. Broadcasts are disabled.");
    return [];
  }

  const subscriptions = await prisma.pushSubscription.findMany({ where: { userId: payload.userId } });

  const results = await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          JSON.stringify(payload)
        );
      } catch (err: unknown) {
        const error = err as Error & { statusCode?: number };
        // Remove expired/invalid subscriptions — but match on the STALE KEYS we
        // actually failed against, not just the row id. If the browser
        // re-subscribed on the same endpoint in the meantime (upsert keeps the
        // id, fresh keys), a delete-by-id would clobber the now-valid row.
        if (error.statusCode === 404 || error.statusCode === 410) {
          await prisma.pushSubscription.deleteMany({
            where: { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
          }).catch(() => {});
        }
        throw error;
      }
    })
  );

  return results;
}
