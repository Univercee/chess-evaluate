import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseSeoText } from "./src/seoText.ts";

/**
 * SEO for the static site, from one config: seo.defaults.json, or the admin server's version
 * (GET {ADMIN_API_URL}/api/seo) when ADMIN_API_URL is set and reachable at build time.
 *
 * - index.html placeholders (__SEO_*__) get the page's texts; %SITE_URL% the site address. The
 *   SITE_URL:START…END block (canonical, og:url, hreflang) is kept only with an address.
 * - Every page is its own HTML file: index.html (analysis), play.html and profile.html. nginx
 *   serves /play from play.html with status 200 (try_files $uri $uri.html), so crawlers
 *   see each page's own title, description, canonical and static text. 404.html (any other path)
 *   is the home page marked noindex.
 * - robots.txt and sitemap.xml (every page in every language, with hreflang alternates).
 * - The page's visible content for crawlers without JS (<!-- SEO:BODY -->): the h1, the intro and
 *   the text (src/seoText.ts), the same the app shows; React replaces it on mount.
 * - Verification meta tags (Google, Yandex) and the config itself, embedded for the app
 *   (<script id="seo-config">): page texts in every language and the Yandex Metrica counter.
 */

export const PAGES = { home: "", analysis: "analysis", play: "play", profile: "profile" };
export const LANGUAGES = ["en", "ru", "zh"];
const OTHER_LANGUAGES = LANGUAGES.filter((lang) => lang !== "en");

/** Features listed in the JSON-LD (English: structured data isn't localized) */
const FEATURES = [
  "Stockfish engine analysis in the browser",
  "Top 3 engine lines and an evaluation bar",
  "Import games from Chess.com and Lichess, or paste a PGN or FEN",
  "Move-by-move game review: brilliant moves, mistakes, blunders, accuracy and game rating",
  "Play against Stockfish from about 400 to 2850 Elo, with an optional clock",
  "Player statistics: results, rating, openings, opponents and streaks",
];

const DEFAULTS_FILE = new URL("./seo.defaults.json", import.meta.url);

function readDefaults() {
  return JSON.parse(readFileSync(DEFAULTS_FILE, "utf8"));
}

/**
 * Settings saved before the home page became the landing page: their "home" texts describe the
 * analysis screen, which moved to /analysis. Those texts become the analysis page's, and the home
 * page takes the defaults. (The admin server does the same; this covers a build against an older one.)
 */
export function migratePages(pages) {
  if (!pages || pages.analysis || !pages.home) return pages;
  const { home, ...rest } = pages;
  return { ...rest, analysis: home };
}

/** The config with every page and language filled in from the defaults where missing */
function complete(config, defaults) {
  const saved = migratePages(config?.pages);
  const pages = {};
  for (const page of Object.keys(PAGES)) {
    pages[page] = {};
    for (const lang of LANGUAGES) {
      pages[page][lang] = { ...defaults.pages[page][lang], ...saved?.[page]?.[lang] };
    }
  }
  return {
    ...defaults,
    ...config,
    verification: { ...defaults.verification, ...config?.verification },
    pages,
  };
}

/**
 * SEO config for the build: the admin server's when ADMIN_API_URL is set and answers, otherwise
 * seo.defaults.json (a warning, not a failure: the site must still deploy with the server down)
 */
export async function loadSeoConfig(adminApiUrl) {
  const defaults = readDefaults();
  if (!adminApiUrl) return complete(defaults, defaults);
  const url = `${adminApiUrl.replace(/\/+$/, "")}/api/seo`;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const config = complete(await response.json(), defaults);
    console.log(`[seo] using SEO settings from ${url}`);
    return config;
  } catch (err) {
    console.warn(`[seo] couldn't load ${url} (${err.message}); using seo.defaults.json`);
    return complete(defaults, defaults);
  }
}

const escapeHtml = (text) =>
  String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** JSON that is safe inside a <script> element */
const scriptJson = (value) => JSON.stringify(value).replace(/</g, "\\u003c");

/** The SEO text as HTML: headings are h2 (the page's h1 is its heading) */
function textHtml(text) {
  return parseSeoText(text)
    .map((block) => {
      if (block.type === "heading") return `<h2>${escapeHtml(block.text)}</h2>`;
      if (block.type === "paragraph") return `<p>${escapeHtml(block.text)}</p>`;
      const tag = block.ordered ? "ol" : "ul";
      return `<${tag}>${block.items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</${tag}>`;
    })
    .join("\n        ");
}

/** Absolute URL of a page in a language (English has no ?lang=) */
const pageUrl = (siteUrl, page, lang = "en") => `${siteUrl}/${PAGES[page]}${lang === "en" ? "" : `?lang=${lang}`}`;

/** The HTML of one page from the index.html template */
export function renderPage(html, page, config, siteUrl, { noindex = false } = {}) {
  const texts = config.pages[page].en;
  const head = [];
  if (!config.indexing || noindex) head.push('<meta name="robots" content="noindex" />');
  if (config.verification.google) {
    head.push(`<meta name="google-site-verification" content="${escapeHtml(config.verification.google)}" />`);
  }
  if (config.verification.yandex) {
    head.push(`<meta name="yandex-verification" content="${escapeHtml(config.verification.yandex)}" />`);
  }
  head.push(
    `<script type="application/ld+json">${scriptJson({
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: config.siteName,
      description: config.pages.home.en.description,
      ...(siteUrl ? { url: `${siteUrl}/`, image: `${siteUrl}/og-image.png` } : {}),
      applicationCategory: "GameApplication",
      operatingSystem: "Any",
      browserRequirements: "Requires JavaScript and WebAssembly",
      inLanguage: LANGUAGES,
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      featureList: FEATURES,
    })}</script>`
  );
  // For the app: page texts in every language (it shows the heading and text) and the Metrica counter
  const pages = Object.fromEntries(
    Object.keys(PAGES).map((key) => [
      key,
      Object.fromEntries(
        LANGUAGES.map((lang) => {
          const { title, description, heading, intro, text } = config.pages[key][lang];
          return [lang, { title, description, heading, intro, text }];
        })
      ),
    ])
  );
  head.push(
    `<script type="application/json" id="seo-config">${scriptJson({ siteUrl, siteName: config.siteName, metrika: config.metrika, pages })}</script>`
  );

  const withBlock = siteUrl
    ? html.replace(/\s*<!-- SITE_URL:(START|END)[^>]*-->/g, "")
    : html.replace(/\s*<!-- SITE_URL:START[\s\S]*?<!-- SITE_URL:END -->/, "");
  return withBlock
    .replaceAll("__SEO_TITLE__", escapeHtml(texts.title))
    .replaceAll("__SEO_DESCRIPTION__", escapeHtml(texts.description))
    .replace(
      "<!-- SEO:BODY -->",
      [`<h1>${escapeHtml(texts.heading)}</h1>`, `<p>${escapeHtml(texts.intro)}</p>`, textHtml(texts.text)].join("\n        ")
    )
    .replaceAll("__SEO_SITE_NAME__", escapeHtml(config.siteName))
    .replaceAll("__SEO_OG_IMAGE_ALT__", escapeHtml(config.ogImageAlt))
    .replaceAll("__SEO_PATH__", PAGES[page])
    .replace("<!-- SEO:HEAD -->", head.join("\n    "))
    .replaceAll("%SITE_URL%", siteUrl);
}

function sitemap(siteUrl) {
  const urls = Object.keys(PAGES).flatMap((page) => {
    const alternates = [
      ...LANGUAGES.map((lang) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${escapeHtml(pageUrl(siteUrl, page, lang))}"/>`),
      `<xhtml:link rel="alternate" hreflang="x-default" href="${escapeHtml(pageUrl(siteUrl, page))}"/>`,
    ].join("\n    ");
    return LANGUAGES.map((lang) => `  <url>\n    <loc>${escapeHtml(pageUrl(siteUrl, page, lang))}</loc>\n    ${alternates}\n  </url>`);
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
}

export function seo(config, siteUrl) {
  // index.html after Vite's own transforms (scripts and styles injected), for the other pages
  let template = "";
  return {
    name: "seo",
    transformIndexHtml: {
      order: "post",
      handler(html) {
        template = html;
        return renderPage(html, "home", config, siteUrl);
      },
    },
    generateBundle() {
      const robots = ["User-agent: *", config.indexing ? "Allow: /" : "Disallow: /"];
      if (siteUrl && config.indexing) {
        robots.push("", `Sitemap: ${siteUrl}/sitemap.xml`);
        this.emitFile({ type: "asset", fileName: "sitemap.xml", source: sitemap(siteUrl) });
      }
      this.emitFile({ type: "asset", fileName: "robots.txt", source: robots.join("\n") + "\n" });
    },
    writeBundle(options) {
      const dir = options.dir ?? "dist";
      for (const page of Object.keys(PAGES)) {
        if (page !== "home") writeFileSync(join(dir, `${PAGES[page]}.html`), renderPage(template, page, config, siteUrl));
      }
      writeFileSync(join(dir, "404.html"), renderPage(template, "home", config, siteUrl, { noindex: true }));
    },
  };
}
