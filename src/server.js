// Local server: the API plus the static page in web/.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { handle } from "./api.js";

const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".yaml": "text/yaml", ".txt": "text/plain", ".xml": "application/xml", ".woff2": "font/woff2" };
const port = Number(process.env.PORT || 8792);

createServer(async (req, res) => {
  const r = await handle(req.method, req.url, req.headers["user-agent"]);
  if (r) {
    res.writeHead(r.status, r.headers);
    return res.end(r.body);
  }
  const p = new URL(req.url, "http://local").pathname;
  const file = path.join("web", p === "/" ? "index.html" : p);
  try {
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("not found");
  }
}).listen(port, () => console.log(`pluviometers on http://localhost:${port}`));
