// Vercel function: the API under /v1/rain. The rewrite passes the sub-path as ?route=.
import { handle } from "../src/api.js";

export async function GET(request) {
  const url = new URL(request.url);
  const route = url.searchParams.get("route");
  if (route !== null) {
    url.searchParams.delete("route");
    url.pathname = route ? `/v1/rain/${route}` : "/v1/rain";
  }
  const r = await handle(request.method, url.toString(), request.headers.get("user-agent"));
  if (!r) return new Response("not found", { status: 404 });
  return new Response(r.body || null, { status: r.status, headers: r.headers });
}
export const OPTIONS = GET;
