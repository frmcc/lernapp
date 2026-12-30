import type { Metadata, Viewport } from "next";
import { Fraunces, Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/shell/Providers";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  style: ["normal", "italic"],
  // Optical size axis: display-grade cut (sharp serifs, high contrast) at
  // heading sizes — without this, every size renders the soft 9pt text cut.
  axes: ["opsz"],
  // "optional": the 34–54px serif heroes must never morph mid-view (PP-7).
  // On a slow cold load the size-adjusted fallback keeps the frame; every
  // warm load renders Fraunces instantly from cache. (Inter stays on swap.)
  display: "optional",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// Dynamic so the app icon (incl. the "Add to Home Screen" apple-touch-icon)
// follows the signed-in user's AppConfig.logo choice: "glass" (default) or
// "pink". getServerSession is request-deduped, so this shares the read with
// RootLayout below; logged-out routes fall back to the glass default.
export async function generateMetadata(): Promise<Metadata> {
  let logo = "glass";
  try {
    const session = await getServerSession(authOptions);
    if (session?.user?.id) {
      const config = await prisma.appConfig.findUnique({
        where: { userId: session.user.id },
        select: { logo: true },
      });
      if (config?.logo) logo = config.logo;
    }
  } catch {
    // No DB/session yet (fresh checkout / build-time prerender): keep glass.
  }
  const icon = logo === "pink" ? "/icon-pink-192.png" : "/icon-192.png";
  // [owner, 2026-11-01] No brand: a plain word for the tab and the home screen; the pages name themselves.
  return {
    title: "Lernen",
    description: "Spaced Repetition Quiz Generator & Grader",
    manifest: "/manifest.json",
    icons: {
      icon,
      shortcut: icon,
      apple: icon,
    },
    appleWebApp: {
      capable: true,
      // Translucent so the paper app bar extends under the status bar (no visible
      // seam at the top). The mobile top bar pads with safe-area-inset-top.
      statusBarStyle: "black-translucent",
      title: "Lernen",
    },
  };
}

// Mobile + iPad: real device width, allow pinch-zoom (a11y), and extend under
// notches/home indicators so we can pad with safe-area insets in CSS.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // NO themeColor here on purpose. Next would emit a SECOND
  // <meta name="theme-color">, and the appearance script below only rewrote the
  // first one — so in dark mode iOS Safari kept painting the status bar from the
  // stale light copy (live-reproduced on prod: two identical #F6F3EC metas).
  // The single meta lives in <head> below, declared BEFORE the script that owns it.
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // html lang mirrors the stored UI language (the same appConfig language
  // page.tsx reads for initialLanguage; German is the app default). Screen
  // readers pick their speech engine from lang, and CSS hyphens:auto
  // (globals.css) needs it to load the right hyphenation dictionary (AX-3/TY-5).
  // SaaS is multi-tenant: language lives on the signed-in user's AppConfig
  // (keyed by userId), so read the session first; logged-out routes (e.g.
  // /login) fall back to the German default.
  let language = "german";
  try {
    const session = await getServerSession(authOptions);
    if (session?.user?.id) {
      const config = await prisma.appConfig.findUnique({
        where: { userId: session.user.id },
        select: { language: true },
      });
      if (config?.language) language = config.language;
    }
  } catch {
    // No DB/session yet (fresh checkout / build-time prerender): keep German.
  }
  return (
    <html
      lang={language === "german" ? "de" : "en"}
      className={`${fraunces.variable} ${inter.variable} h-full`}
      suppressHydrationWarning
    >
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="theme-color" content="#F6F3EC" />
        {/* Appearance no-flash script — sets data-theme/data-accent BEFORE first
            paint from localStorage, resolves "auto" live via matchMedia, and
            exposes window.__srsAppearance for the Settings UI (APPEARANCE.md). */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function () {
                var KEY = "srsAppearance";
                var ACCENTS = ["amber", "slate", "eucalyptus", "heather", "graphite", "rose", "lab"];
                /* Secret designs re-tint the page surface, so the browser chrome
                   follows them too (default pair stays paper/ink cream+coffee). */
                var SURFACE = { rose: ["#faf0f3", "#201318"], lab: ["#f1f5f5", "#141b1e"] };
                var mq = window.matchMedia("(prefers-color-scheme: dark)");
                function read() {
                  var s = {};
                  try { s = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
                  return {
                    mode: (s.mode === "ink" || s.mode === "auto" || s.mode === "paper") ? s.mode : "paper",
                    accent: ACCENTS.indexOf(s.accent) >= 0 ? s.accent : "amber"
                  };
                }
                function resolve(mode) { return mode === "auto" ? (mq.matches ? "ink" : "paper") : mode; }
                var fadeT;
                function apply(pref, fade) {
                  var el = document.documentElement;
                  var theme = resolve(pref.mode);
                  if (fade && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
                    el.setAttribute("data-appearance-fade", "");
                    clearTimeout(fadeT);
                    fadeT = setTimeout(function () { el.removeAttribute("data-appearance-fade"); }, 450);
                  }
                  el.setAttribute("data-theme", theme);
                  el.setAttribute("data-accent", pref.accent);
                  var surface = SURFACE[pref.accent];
                  var chrome = theme === "ink" ? (surface ? surface[1] : "#1B1713") : (surface ? surface[0] : "#F6F3EC");
                  /* querySelectorAll, not querySelector: a single stale duplicate
                     left the iOS status bar light in dark mode. Update every copy,
                     and create one if none has been parsed yet. */
                  var metas = document.querySelectorAll('meta[name="theme-color"]');
                  if (!metas.length) {
                    var created = document.createElement("meta");
                    created.setAttribute("name", "theme-color");
                    document.head.appendChild(created);
                    metas = [created];
                  }
                  for (var i = 0; i < metas.length; i++) metas[i].setAttribute("content", chrome);
                }
                apply(read(), false);
                var onChange = function () { var p = read(); if (p.mode === "auto") apply(p, true); };
                if (mq.addEventListener) mq.addEventListener("change", onChange);
                else if (mq.addListener) mq.addListener(onChange);
                window.__srsAppearance = {
                  get: read,
                  set: function (patch) {
                    var cur = read();
                    var next = {
                      mode: patch && patch.mode ? patch.mode : cur.mode,
                      accent: patch && patch.accent ? patch.accent : cur.accent
                    };
                    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) {}
                    apply(next, true);
                  },
                  resolve: resolve
                };
              })();
            `,
          }}
        />
        {/* The desktop sidebar collapsed to its icons, before first paint (src/hooks/useAppShell.ts › SIDEBAR_KEY). */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("srsSidebar")==="collapsed")document.documentElement.setAttribute("data-sidebar","collapsed")}catch(e){}` }} />
      </head>
      {/* CC-10: no selection:* utilities here — Tailwind's selection variant
          would cascade after (and override) the design-system ::selection token
          in globals.css. The token (30% accent wash, theme/accent aware) owns it. */}
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        <Providers>
          {children}
        </Providers>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                navigator.serviceWorker.register('/sw.js')
                  .then(reg => console.log('SW registered:', reg.scope))
                  .catch(err => console.error('SW registration failed:', err));
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
