import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LANGUAGES, loadSeoConfig, PAGE_FIELDS, pageFile, PAGES, renderPage } from "./seo-plugin.js";

// The real template, as the build fills it
const TEMPLATE = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const defaults = JSON.parse(readFileSync(new URL("./seo.defaults.json", import.meta.url), "utf8"));

/** Lengths search engines show in full */
const TITLE_LIMIT = 60;
const DESCRIPTION_LIMIT = 160;
const length = (text) => [...text].length;

describe("seo.defaults.json", () => {
  const texts = Object.keys(PAGES).flatMap((page) => LANGUAGES.map((lang) => [`${page}.${lang}`, defaults.pages[page]?.[lang]]));

  it("has every text of every page in every language", () => {
    expect(Object.keys(PAGES)).toEqual(["home", "analysis", "play", "openings", "profile", "animations", "privacy", "terms"]);
    for (const [key, page] of texts) {
      for (const field of PAGE_FIELDS) expect(page?.[field]?.trim(), `${key}.${field}`).toBeTruthy();
    }
    for (const lang of LANGUAGES) expect(defaults.ogImageAlt[lang]?.trim(), `ogImageAlt.${lang}`).toBeTruthy();
  });

  it("titles, headings and descriptions fit what search engines show", () => {
    for (const [key, { title, heading, description }] of texts) {
      expect(length(title), `${key}.title: ${title}`).toBeLessThanOrEqual(TITLE_LIMIT);
      expect(length(heading), `${key}.heading: ${heading}`).toBeLessThanOrEqual(TITLE_LIMIT);
      expect(length(description), `${key}.description: ${description}`).toBeLessThanOrEqual(DESCRIPTION_LIMIT);
    }
  });

  it("support pages are empty or https on their platform", () => {
    expect(defaults.support.boosty).toMatch(/^(https:\/\/boosty\.to\/.+)?$/);
    expect(defaults.support.patreon).toMatch(/^(https:\/\/(www\.)?patreon\.com\/.+)?$/);
  });
});

describe("loadSeoConfig", () => {
  it("is seo.defaults.json, without a Metrica counter unless the build sets one", () => {
    const config = loadSeoConfig();
    expect(config.pages).toEqual(defaults.pages);
    expect(config.verification).toEqual(defaults.verification);
    expect(config.metrika).toBe("");
    expect(loadSeoConfig(" 123 ").metrika).toBe("123");
  });

  it("refuses a counter that isn't a number", () => {
    expect(() => loadSeoConfig("abc")).toThrow(/METRIKA_COUNTER/);
  });
});

describe("renderPage", () => {
  const config = { ...defaults, verification: { google: "g-code", yandex: "" } };

  it("fills the page's texts and keeps absolute-URL tags with a site address", () => {
    const html = renderPage(TEMPLATE, "play", config, "https://chess.example.test");
    const play = defaults.pages.play.en;
    expect(html).toContain(`<title>${play.title.replace(/&/g, "&amp;")}</title>`);
    expect(html).toContain('<link rel="canonical" href="https://chess.example.test/play" />');
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('<meta property="og:image" content="https://chess.example.test/og-image.png" />');
    expect(html).toContain('hreflang="ru" href="https://chess.example.test/play?lang=ru"');
    expect(html).toContain('hreflang="x-default" href="https://chess.example.test/play?lang=ru"');
    expect(html).not.toMatch(/__SEO_|%SITE_URL%|SITE_URL:START|<!-- SEO:/);
  });

  it("the analysis page has its own address and texts", () => {
    const html = renderPage(TEMPLATE, "analysis", config, "https://chess.example.test");
    expect(html).toContain('<link rel="canonical" href="https://chess.example.test/analysis" />');
    expect(html).toContain(`<h1>${defaults.pages.analysis.en.heading}</h1>`);
  });

  it("the legal pages: their own addresses, files and the whole text for crawlers", () => {
    const html = renderPage(TEMPLATE, "privacy", config, "https://chess.example.test", { lang: "ru" });
    expect(html).toContain('<link rel="canonical" href="https://chess.example.test/privacy?lang=ru" />');
    expect(html).toContain(`<h1>${defaults.pages.privacy.ru.heading}</h1>`);
    expect(html).toContain("<h2>Публикации в соцсетях</h2>");
    expect(html).toContain("info@checkblade.ru");
    expect(pageFile("privacy", "ru")).toBe("privacy.ru.html");
    expect(pageFile("terms", "en")).toBe("terms.html");
  });

  it("a page in another language: its texts, lang, canonical, locale, og:image and noscript", () => {
    const html = renderPage(TEMPLATE, "play", config, "https://chess.example.test", { lang: "ru" });
    const play = defaults.pages.play.ru;
    expect(html).toContain('<html lang="ru">');
    expect(html).toContain(`<title>${play.title}</title>`);
    expect(html).toContain(`<h1>${play.heading}</h1>`);
    expect(html).toContain('<link rel="canonical" href="https://chess.example.test/play?lang=ru" />');
    expect(html).toContain('<meta property="og:url" content="https://chess.example.test/play?lang=ru" />');
    expect(html).toContain('<meta property="og:locale" content="ru_RU" />');
    expect(html).toContain('<meta property="og:locale:alternate" content="en_US" />');
    expect(html).not.toContain('og:locale:alternate" content="ru_RU"');
    expect(html).toContain('<meta property="og:image" content="https://chess.example.test/og-image.ru.png" />');
    expect(html).toContain(`content="${defaults.ogImageAlt.ru.replace(/"/g, "&quot;")}"`);
    expect(html).toContain("Для работы Checkblade нужны JavaScript");
    expect(html).not.toMatch(/__SEO_|%SITE_URL%|SITE_URL:START|<!-- SEO:/);
    // The home page is index.html, the others their own name; languages other than English a suffix
    expect([pageFile("home", "en"), pageFile("home", "zh"), pageFile("play", "ru")]).toEqual(["index.html", "index.zh.html", "play.ru.html"]);
  });

  it("drops the absolute-URL block without an address", () => {
    const html = renderPage(TEMPLATE, "home", config, "");
    expect(html).not.toContain('rel="canonical"');
    expect(html).not.toContain("hreflang");
  });

  it("puts the h1, intro and text into the page for crawlers", () => {
    const html = renderPage(TEMPLATE, "profile", config, "");
    const profile = defaults.pages.profile.en;
    expect(html).toContain(`<h1>${profile.heading}</h1>`);
    expect(html).toContain("<h2>");
    expect(html).toContain("<li>");
  });

  it("adds verification tags that are set, and noindex when asked or when indexing is off", () => {
    const html = renderPage(TEMPLATE, "home", config, "");
    expect(html).toContain('<meta name="google-site-verification" content="g-code" />');
    expect(html).not.toContain("yandex-verification");
    expect(html).not.toContain('name="robots"');
    expect(renderPage(TEMPLATE, "home", config, "", { noindex: true })).toContain('<meta name="robots" content="noindex" />');
    expect(renderPage(TEMPLATE, "home", { ...config, indexing: false }, "")).toContain('content="noindex"');
  });

  it("embeds the config for the app, safe inside <script>", () => {
    const hostile = structuredClone(config);
    hostile.pages.home.en.text = "</script><script>alert(1)</script>";
    hostile.pages.home.en.heading = '<img src=x onerror="alert(1)">';
    const html = renderPage(TEMPLATE, "home", hostile, "");
    expect(html).not.toContain("</script><script>alert(1)");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x");
    const embedded = JSON.parse(html.match(/<script type="application\/json" id="seo-config">(.*?)<\/script>/s)[1]);
    expect(embedded.pages.home.en.text).toBe("</script><script>alert(1)</script>");
  });
});
