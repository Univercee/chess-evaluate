/**
 * Resolves once the page has loaded and the browser is idle. The home page's animations (moving
 * tiles, filters) are heavy on a slow phone, so they wait for the page itself to finish rendering:
 * started during loading, they cost about half a second of blocking time.
 */
let pageReady: Promise<void> | null = null;

export function whenPageReady(): Promise<void> {
  pageReady ??= new Promise<void>((resolve) => {
    const idle = () => (window.requestIdleCallback ? window.requestIdleCallback(() => resolve(), { timeout: 3000 }) : setTimeout(resolve, 1000));
    if (document.readyState === 'complete') idle();
    else window.addEventListener('load', idle, { once: true });
  });
  return pageReady;
}
