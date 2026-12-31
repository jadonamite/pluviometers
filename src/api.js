// Request handler for /v1/rain/*, shared by the Vercel function and the local server.
import { verify } from "./verify.js";

const HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, OPTIONS",
  "cache-control": "public, max-age=600",
};
// Answers missing a field are not cached, so a slow upstream is retried on the next call.
const partial = (b) => b && "precipitation_mm" in b && (b.temp_max_c == null || b.precipitation_mm == null);
const json = (status, body) => ({
  status, body: JSON.stringify(body, null, 2),
  headers: status !== 200 || partial(body) ? { ...HEADERS, "cache-control": "no-store" } : HEADERS,
});

// One log line per question, so calls can be counted and traced in the host's logs.
function logCall(u, input, out, ms, ua) {
  console.log(JSON.stringify({
    t: new Date().toISOString(), call: "verify", location: String(input.location || "").slice(0, 160),
    date: input.date || null, forecast: input.forecast ? String(input.forecast).slice(0, 300) : undefined,
    query: input.query ? String(input.query).slice(0, 400) : undefined,
    params: [...u.searchParams.keys()].join(","), verdict: out.verdict ?? null, answered: out.temp_max_c != null || out.precipitation_mm != null,
    ms, via: u.searchParams.get("via") || undefined, ua: String(ua || "").slice(0, 80),
  }));
}

export async function handle(method, url, ua = "") {
  if (method === "OPTIONS") return { status: 204, headers: HEADERS, body: "" };
  if (method !== "GET") return json(405, { error: "GET only" });
  const u = new URL(url, "http://local");
  const p = u.pathname.replace(/\/+$/, "");
  switch (p) {
    case "/v1/rain":
      return json(200, { service: "pluviometers", endpoints: ["/v1/rain/verify?location=Lisbon&date=2026-12-20", "/v1/rain/health"] });
    case "/v1/rain/health":
      return json(200, { ok: true });
    case "/v1/rain/verify": {
      const q = u.searchParams;
      const input = { location: q.get("location") || q.get("place") || "", date: q.get("date") || q.get("day") || "", query: q.get("query") || q.get("q") || q.get("question") || "", forecast: q.get("forecast") || q.get("claim") || "" };
      if (!input.location && !input.query) {
        return json(200, { location: null, date: null, temp_max_c: null, temp_min_c: null, precipitation_mm: null, condition: null, answer: "Pass location (a city, region or lat,lon) and date (a past day)." });
      }
      const t0 = Date.now();
      try {
        const out = await verify(input);
        logCall(u, input, out, Date.now() - t0, ua);
        return json(200, out);
      } catch (err) {
        const out = { location: input.location || null, date: input.date || null, temp_max_c: null, temp_min_c: null, precipitation_mm: null, condition: null, answer: `Upstream data could not be read: ${String(err.message || err)}`, confidence: 0 };
        logCall(u, input, out, Date.now() - t0, ua);
        return json(502, out);
      }
    }
    default:
      return null;
  }
}
