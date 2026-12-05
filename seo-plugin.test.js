import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSeoConfig, localizedAlt, migratePages, pageFile, PAGES, renderPage } from "./seo-plugin.js";

// The real template, as the build fills it
const TEMPLATE = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const defaults = JSON.parse(readFileSync(new URL("./seo.defaults.json", import.meta.url), "utf8"));

afterEach(() => vi.unstubAllGlobals());

describe("loadSeoConfig", () => {
  it("uses seo.defaults.json without an admin server", async () => {
    const config = await loadSeoConfig("");
    expect(config.pages.home.en.title).toBe(defaults.pages.home.en.title);
  });

  it("takes the server's settings and fills what they lack from the defaults", async () => {
    const fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ metrika: "123", verification: { google: "g-code" }, pages: { play: { ru: { title: "Своя" } } } }),
    }));
    vi.stubGlobal("fetch", fetch);
    const config = await loadSeoConfig("https://admin.example.test/");
    expect(fetch).toHaveBeenCalledWith("https://admin.example.test/api/seo", expect.anything());
    expect(config.metrika).toBe("123");
    expect(config.verification).toEqual({ google: "g-code", yandex: defaults.verification.yandex });
    expect(config.pages.play.ru.title).toBe("Своя");
    // Fields the server didn't send, e.g. added since it was last saved
    expect(config.pages.play.ru.heading).toBe(defaults.pages.play.ru.heading);
    expect(config.pages.home.en).toEqual(defaults.pages.home.en);
    // Pages the server doesn't know yet (an older admin server): the defaults
    expect(config.pages.privacy.ru).toEqual(defaults.pages.privacy.ru);
    // An older admin server without the support pages: the defaults, embedded for the app
    expect(config.support).toEqual(defaults.support);
    const page = renderPage(TEMPLATE, "home", config, "");
    expect(JSON.parse(page.match(/<script type="application\/json" id="seo-config">(.*?)<\/script>/s)[1]).support).toEqual(defaults.support);
    expect(config.pages.terms.zh).toEqual(defaults.pages.terms.zh);
  });

  it("an older server without the analysis page: its home texts become the analysis page's", async () => {
    const oldHome = { en: { title: "Saved analysis title" } };
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ pages: { home: oldHome, play: {}, profile: {} } }) })));
    vi.spyOn(console, "log").mockImplementation(() => {});
    const config = await loadSeoConfig("https://admin.example.test");
    expect(config.pages.analysis.en.title).toBe("Saved analysis title");
    expect(config.pages.analysis.en.heading).toBe(defaults.pages.analysis.en.heading);
    expect(config.pages.home.en).toEqual(defaults.pages.home.en);
  });

  it("migratePages leaves current settings alone", () => {
    const current = { home: { en: {} }, analysis: { en: {} } };
    expect(migratePages(current)).toBe(current);
    expect(migratePages(undefined)).toBeUndefined();
    expect(Object.keys(PAGES)).toEqual(["home", "analysis", "play", "profile", "animations", "privacy", "terms"]);
  });

  it("an og:image alt saved as one string stays the English one; the other languages take the defaults", () => {
    expect(localizedAlt("Old alt", defaults.ogImageAlt)).toEqual({ ...defaults.ogImageAlt, en: "Old alt" });
    expect(localizedAlt({ ru: "Своя" }, defaults.ogImageAlt)).toEqual({ ...defaults.ogImageAlt, ru: "Своя" });
  });

  it("falls back to the defaults when the server fails, without failing the build", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 502 })));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const config = await loadSeoConfig("https://admin.example.test");
    expect(config.pages.home.en.title).toBe(defaults.pages.home.en.title);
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
