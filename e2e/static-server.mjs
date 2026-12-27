// Serves the built site (dist/) for the E2E tests the way nginx does on the server
// (deploy/nginx-site.conf): a file, else "<path>.<lang>.html" for ?lang=ru|zh (/play?lang=ru →
// play.ru.html, / → index.ru.html), else "<path>.html" (/play → play.html), else 404.html with 404.
// With REVIEW_API set (the review server, e.g. http://127.0.0.1:4100), /api/ is passed to it, as nginx
// does; without it /api/ is 404 (the E2E tests answer the review requests themselves).
// Usage: [REVIEW_API=…] node e2e/static-server.mjs <dir> <port>
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer, request } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const root = resolve(process.argv[2] ?? "dist");
const port = Number(process.argv[3] ?? 4319);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".md": "text/plain; charset=utf-8",
};

const reviewApi = process.env.REVIEW_API ? new URL(process.env.REVIEW_API) : null;

/** Passes the request on to the review server */
function proxy(req, res) {
  const upstream = request(
    { hostname: reviewApi.hostname, port: reviewApi.port, path: req.url, method: req.method, headers: req.headers },
    (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    }
  );
  upstream.on("error", () => {
    res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
}

const isFile = (path) => existsSync(path) && statSync(path).isFile();

function send(res, path, status = 200) {
  res.writeHead(status, { "Content-Type": TYPES[extname(path)] ?? "application/octet-stream" });
  createReadStream(path).pipe(res);
}

createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const pathname = decodeURIComponent(url.pathname);
  if (reviewApi && pathname.startsWith("/api/")) return proxy(req, res);
  const lang = { ru: ".ru", zh: ".zh" }[url.searchParams.get("lang")] ?? "";
  // Stay inside the root
  const path = normalize(join(root, pathname));
  if (!path.startsWith(root)) return send(res, join(root, "404.html"), 404);
  const home = pathname === "/" ? [join(root, `index${lang}.html`)] : [];
  for (const candidate of [...home, path, `${path}${lang}.html`, `${path}.html`, join(path, "index.html")]) {
    if (isFile(candidate)) return send(res, candidate);
  }
  send(res, join(root, "404.html"), 404);
}).listen(port, "127.0.0.1", () => console.log(`Serving ${root} on http://127.0.0.1:${port}`));
