// Iowa Environmental Mesonet: daily summaries of airport weather reports (METAR), worldwide.
// The station list is bundled in data/asos.json (built by scripts/asos.py): [id, network, lat, lon, name].
import { readFile } from "node:fs/promises";
import path from "node:path";
import { km } from "./geo.js";

const UA = { "user-agent": "pluviometers/1.0 (weather miner)" };
let STATIONS = null;

async function get(url, ms) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`IEM ${r.status}`);
  return r.json();
}

export async function nearestAirports(lat, lon, maxKm = 60, n = 2) {
  if (!STATIONS) STATIONS = JSON.parse(await readFile(path.join(process.cwd(), "data", "asos.json"), "utf8"));
  return STATIONS
    .filter((s) => Math.abs(s[2] - lat) < 1 && Math.abs(s[3] - lon) < 2 / Math.max(0.1, Math.cos((lat * Math.PI) / 180)))
    .map(([id, network, la, lo, name]) => ({ id, network, name, km: km(lat, lon, la, lo) }))
    .filter((s) => s.km <= maxKm)
    .sort((a, b) => a.km - b.km)
    .slice(0, n);
}

// An airport by its ICAO or FAA code, for questions that name one.
export async function airportByCode(code) {
  if (!STATIONS) STATIONS = JSON.parse(await readFile(path.join(process.cwd(), "data", "asos.json"), "utf8"));
  const c = String(code).toUpperCase();
  const s = STATIONS.find((x) => x[0] === c) || (c.length === 4 && c[0] === "K" ? STATIONS.find((x) => x[0] === c.slice(1)) : null);
  return s ? { id: s[0], network: s[1], lat: s[2], lon: s[3], name: s[4] } : null;
}

async function stationDay(s, date) {
  const [y, m] = date.split("-");
  const url = `https://mesonet.agron.iastate.edu/api/1/daily.json?station=${s.id}&network=${s.network}&year=${y}&month=${Number(m)}`;
  // One retry: IEM is usually quick but sometimes stalls for several seconds.
  for (let i = 0; i < 2; i++) {
    try {
      const row = ((await get(url, 6000)).data || []).find((r) => r.date === date);
      if (!row || row.max_tmpf == null) return null;
      const c = (f) => (f == null ? null : +(((f - 32) * 5) / 9).toFixed(1));
      const precip = row.precip == null || row.precip === "" ? null : +(Number(row.precip) * 25.4).toFixed(1);
      return { id: s.id, name: s.name, km: +s.km.toFixed(1), tmax: c(row.max_tmpf), tmin: c(row.min_tmpf), prcp: Number.isFinite(precip) ? precip : null, gust_kmh: row.max_gust == null ? null : +(row.max_gust * 1.852).toFixed(0), url };
    } catch { /* retry */ }
  }
  return null;
}

// The two nearest airports are read at once; the nearer one with a record wins.
export async function iemDay(place, date) {
  const near = await nearestAirports(place.lat, place.lon);
  const rows = await Promise.all(near.map((s) => stationDay(s, date)));
  return rows.find(Boolean) || null;
}
