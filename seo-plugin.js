import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseSeoText } from "./src/seoText.ts";

/**
 * SEO for the static site, from one config: seo.defaults.json (edited in the repository), plus the
 * Yandex Metrica counter, which comes from the build's METRIKA_COUNTER (production builds only).
 *
 * - index.html placeholders (__SEO_*__) get the page's texts; %SITE_URL% the site address. The
 *   SITE_URL:START…END block (canonical, og:url, hreflang) is kept only with an address.
 * - Every page in every language is its own HTML file: index.html (home), analysis.html, play.html,
 *   profile.html in English, and index.ru.html, play.zh.html… for the others. nginx serves
 *   /play?lang=ru from play.ru.html with status 200 (deploy/nginx-site.conf maps ?lang= to the
 *   suffix), so crawlers, including those that run no JavaScript (Yandex, link previews in
 *   Telegram and VK), see each page's own title, description, canonical, og:image (og-image.png,
 *   og-image.ru.png, og-image.zh.png) and static text in its language. 404.html (any other path)
 *   is the English home page marked noindex.
 * - robots.txt and sitemap.xml (every page in every language, with hreflang alternates).
 * - The page's visible content for crawlers without JS (<!-- SEO:BODY -->): the h1, the intro and
 *   the text (src/seoText.ts), the same the app shows; React replaces it on mount.
 * - Verification meta tags (Google, Yandex) and the config itself, embedded for the app
 *   (<script id="seo-config">): page texts in every language and the Yandex Metrica counter.
 */

// privacy and terms: the legal pages, their whole content is the page text
export const PAGES = { home: "", analysis: "analysis", play: "play", openings: "openings", profile: "profile", animations: "animations", privacy: "privacy", terms: "terms" };
export const LANGUAGES = ["en", "ru", "zh"];
const OTHER_LANGUAGES = LANGUAGES.filter((lang) => lang !== "en");

/** <html lang> and og:locale per language (the app uses the same, src/i18n.ts) */
const HTML_LANGS = { en: "en", ru: "ru", zh: "zh-CN" };
const OG_LOCALES = { en: "en_US", ru: "ru_RU", zh: "zh_CN" };

/** The link preview image per language, in public/ (rendered by brand/render.mjs) */
export const ogImage = (lang) => (lang === "en" ? "og-image.png" : `og-image.${lang}.png`);

/** HTML file of a page in a language: play.html, play.ru.html; the home page is index.html */
export const pageFile = (page, lang) => `${PAGES[page] || "index"}${lang === "en" ? "" : `.${lang}`}.html`;

/** For crawlers and browsers without JavaScript */
const NOSCRIPT = {
  en: (name) => `${name} needs JavaScript and WebAssembly to run the Stockfish engine.`,
  ru: (name) => `Для работы ${name} нужны JavaScript и WebAssembly: на них работает движок Stockfish.`,
  zh: (name) => `${name} 需要 JavaScript 和 WebAssembly 来运行 Stockfish 引擎。`,
};

/** Features listed in the JSON-LD (English: structured data isn't localized) */
const FEATURES = [
  "Stockfish engine analysis in the browser",
  "Top 3 engine lines and an evaluation bar",
  "Import games from Chess.com and Lichess, or paste a PGN or FEN",
  "Move-by-move game review: brilliant moves, mistakes, blunders, accuracy and game rating",
  "Play against Stockfish from about 400 to 2850 Elo, with an optional clock",
  "Opening explorer: named openings with their ECO codes and book moves",
  "Player statistics: results, rating, openings, opponents and streaks",
];

const CONFIG_FILE = new URL("./seo.defaults.json", import.meta.url);

/** The texts every page has in every language */
export const PAGE_FIELDS = ["title", "description", "heading", "intro", "text"];

/**
 * The SEO config for the build: seo.defaults.json, with the Metrica counter of this build (none for
 * local, E2E and video builds, so they never count visits). A page, language or text missing from
 * the file fails the build.
 */
export function loadSeoConfig(metrikaCounter = "") {
  const config = JSON.parse(readFileSync(CONFIG_FILE, "utf8"));
  const missing = Object.keys(PAGES).flatMap((page) =>
    LANGUAGES.flatMap((lang) =>
      PAGE_FIELDS.filter((field) => typeof config.pages?.[page]?.[lang]?.[field] !== "string").map((field) => `${page}.${lang}.${field}`)
    )
  );
  if (missing.length) throw new Error(`seo.defaults.json lacks pages.${missing.join(", pages.")}`);
  const metrika = String(metrikaCounter ?? "").trim();
  if (metrika && !/^\d+$/.test(metrika)) throw new Error(`METRIKA_COUNTER must be a number, got "${metrika}"`);
  return { ...config, metrika };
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

/** Path and query of a page in a language (English has no ?lang=) */
const pagePath = (page, lang = "en") => `${PAGES[page]}${lang === "en" ? "" : `?lang=${lang}`}`;

/** Absolute URL of a page in a language */
const pageUrl = (siteUrl, page, lang = "en") => `${siteUrl}/${pagePath(page, lang)}`;

/** The HTML of one page in one language from the index.html template */
export function renderPage(html, page, config, siteUrl, { noindex = false, lang = "en" } = {}) {
  const texts = config.pages[page][lang];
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
      description: config.pages.home[lang].description,
      ...(siteUrl ? { url: `${siteUrl}/`, image: `${siteUrl}/${ogImage(lang)}`, logo: `${siteUrl}/apple-touch-icon.png` } : {}),
      applicationCategory: "GameApplication",
      operatingSystem: "Any",
      browserRequirements: "Requires JavaScript and WebAssembly",
      inLanguage: LANGUAGES,
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      featureList: FEATURES,
    })}</script>`
  );
  // For the app: page texts in every language (it shows the heading and text), the Metrica counter and
  // the support pages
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
    `<script type="application/json" id="seo-config">${scriptJson({ siteUrl, siteName: config.siteName, metrika: config.metrika, support: config.support, pages })}</script>`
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
    .replaceAll("__SEO_OG_IMAGE_ALT__", escapeHtml(config.ogImageAlt[lang]))
    .replaceAll("__SEO_OG_IMAGE__", ogImage(lang))
    .replaceAll("__SEO_HTML_LANG__", HTML_LANGS[lang])
    .replaceAll("__SEO_OG_LOCALE__", OG_LOCALES[lang])
    .replace(
      "<!-- SEO:OG_LOCALE_ALTERNATES -->",
      LANGUAGES.filter((other) => other !== lang)
        .map((other) => `<meta property="og:locale:alternate" content="${OG_LOCALES[other]}" />`)
        .join("\n    ")
    )
    .replaceAll("__SEO_NOSCRIPT__", escapeHtml(NOSCRIPT[lang](config.siteName)))
    .replaceAll("__SEO_URL__", pagePath(page, lang))
    .replaceAll("__SEO_PATH__", PAGES[page])
    .replace("<!-- SEO:HEAD -->", head.join("\n    "))
    .replaceAll("%SITE_URL%", siteUrl);
}

function sitemap(siteUrl) {
  const urls = Object.keys(PAGES).flatMap((page) => {
    const alternates = [
      ...LANGUAGES.map((lang) => `<xhtml:link rel="alternate" hreflang="${lang}" href="${escapeHtml(pageUrl(siteUrl, page, lang))}"/>`),
      // x-default: Russian, what visitors whose language the site lacks get (src/languageDetect.ts)
      `<xhtml:link rel="alternate" hreflang="x-default" href="${escapeHtml(pageUrl(siteUrl, page, "ru"))}"/>`,
    ].join("\n    ");
    return LANGUAGES.map((lang) => `  <url>\n    <loc>${escapeHtml(pageUrl(siteUrl, page, lang))}</loc>\n    ${alternates}\n  </url>`);
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
}

export function seo(config, siteUrl) {
  // index.html after Vite's own transforms (scripts and styles injected), for the other pages
  let template = "";
  let base = "/";
  return {
    name: "seo",
    configResolved(resolved) {
      base = resolved.base;
    },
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
      // The template was taken before Vite put the files' final addresses into it (the font preload
      // of index.html): resolve its asset placeholders the way Vite does for index.html itself
      template = template.replace(/__VITE_ASSET__([\w$]+)__(?:\$_(.*?)__)?/g, (_, id, postfix = "") => `${base}${this.getFileName(id)}${postfix}`);
      for (const page of Object.keys(PAGES)) {
        for (const lang of LANGUAGES) {
          // index.html (home, English) is Vite's own output (transformIndexHtml)
          if (page === "home" && lang === "en") continue;
          writeFileSync(join(dir, pageFile(page, lang)), renderPage(template, page, config, siteUrl, { lang }));
        }
      }
      writeFileSync(join(dir, "404.html"), renderPage(template, "home", config, siteUrl, { noindex: true }));
    },
  };
}
