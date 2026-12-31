// NOAA GHCN-Daily: the official daily station record (max/min temperature, rain gauge, snowfall).
import { readFile } from "node:fs/promises";
import path from "node:path";
import { km } from "./geo.js";

let STATIONS = null;
async function stations() {
  if (!STATIONS) STATIONS = JSON.parse(await readFile(path.join(process.cwd(), "data", "stations.json"), "utf8"));
  return STATIONS;
}

// A station by its GHCN-Daily id, for questions that name one.
export async function stationById(id) {
  const s = (await stations()).find((x) => x[0] === id);
  return s ? { id: s[0], lat: s[1], lon: s[2], name: s[3], els: s[4] } : null;
}

export async function nearbyStations(lat, lon, maxKm = 50) {
  const list = await stations();
  const box = maxKm / 111 + 0.01;
  return list
    .filter((s) => Math.abs(s[1] - lat) <= box && Math.abs(s[2] - lon) <= box / Math.max(0.1, Math.cos((lat * Math.PI) / 180)))
    .map(([id, la, lo, name, els]) => ({ id, lat: la, lon: lo, name, els, km: +km(lat, lon, la, lo).toFixed(1) }))
    .filter((s) => s.km <= maxKm)
    .sort((a, b) => a.km - b.km);
}

// Daily values for one date at the nearest stations: [{ id, name, km, tmax, tmin, prcp, snow }].
export async function ghcndDay(lat, lon, date) {
  const near = await nearbyStations(lat, lon);
  // First-order (W) and WMO (M) stations keep a midnight-to-midnight day, so they are always asked for.
  const firstOrder = near.filter((s) => "WM".includes(s.id[2]) && s.km <= 30);
  const pick = [...firstOrder.slice(0, 3), ...near.filter((s) => s.els.includes("T")).slice(0, 4), ...near.filter((s) => s.els.includes("P")).slice(0, 6)];
  const ids = [...new Set(pick.map((s) => s.id))];
  if (!ids.length) return { rows: [], url: null };
  const url = `https://www.ncei.noaa.gov/access/services/data/v1?dataset=daily-summaries&stations=${ids.join(",")}&startDate=${date}&endDate=${date}&dataTypes=TMAX,TMIN,PRCP,SNOW&format=json&units=metric`;
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error(`NCEI ${r.status}`);
  const data = await r.json();
  const num = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
  const rows = data.map((d) => {
    const s = near.find((x) => x.id === d.STATION.trim());
    return { id: s.id, name: s.name, km: s.km, tmax: num(d.TMAX), tmin: num(d.TMIN), prcp: num(d.PRCP), snow: num(d.SNOW) };
  }).sort((a, b) => a.km - b.km);
  return { rows, url };
}
