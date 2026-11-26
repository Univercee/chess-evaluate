/**
 * Link target that keeps the language: `?lang=` lives in the real URL (i18n updates it with
 * history.replaceState, which the router doesn't see), so it is read from window.location.
 * Other query parameters of the current page are dropped; pass the target's own in `params`.
 */
export function withLang(pathname: string, params: Record<string, string> = {}) {
  const search = new URLSearchParams(params);
  const lang = new URLSearchParams(window.location.search).get('lang');
  if (lang) search.set('lang', lang);
  const query = search.toString();
  return { pathname, search: query ? `?${query}` : '' };
}
