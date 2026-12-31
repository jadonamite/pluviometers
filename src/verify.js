// What was recorded at a place on a day, and whether a forecast for it verified.
import { geocode } from "./geocode.js";
import { utcOffset, localToday } from "./geo.js";
import { parseDate } from "./dates.js";
import { ghcndDay, stationById } from "./ghcnd.js";
import { iemDay, airportByCode } from "./iem.js";
import { archiveDay } from "./archive.js";
import { cpcDay } from "./cpc.js";
import { readClaim, judge } from "./claim.js";

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); const n = s.length; return n % 2 ? s[(n - 1) / 2] : +((s[n / 2 - 1] + s[n / 2]) / 2).toFixed(1); };

// Place, date and claim, from structured params or from the question text.
export function readQuestion(text) {
  const t = String(text || "");
  const m = t.match(/\b(?:in|at|for|over|near)\s+([A-Z][^?.!;:]*?)(?=\s*(?:[?.!;:]|,?\s+(?:on|yesterday|today|last|was|were|did|what|and|during|for|the day|this|from)\b|$))/);
  return { location: m ? m[1].trim() : null };
}

function condition(obs) {
  const p = obs.precipitation_mm, hi = obs.temp_max_c;
  if (obs.snow_mm > 0 || (p >= 0.5 && hi != null && hi <= 1)) return "snow";
  if (p == null) return null;
  if (p >= 25) return "heavy rain";
  if (p >= 2.5) return "rain";
  if (p >= 0.2) return "light rain";
  return "dry";
}

// The place in a location string. Handles a named GHCN-Daily station id, "(36.21°N, 58.80°E)",
// an airport code in brackets, and plain names (brackets removed before geocoding).
export async function resolvePlace(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const label = raw.replace(/\s*\([^)]*\)/g, "").trim() || raw;
  const id = raw.match(/\b([A-Z]{2}[A-Z0-9]{9})\b/);
  if (id) {
    const st = await stationById(id[1]);
    if (st) return { name: label, lat: st.lat, lon: st.lon, station_id: st.id, timezone: null, country_code: id[1].startsWith("US") ? "US" : null, source: `GHCN-Daily station ${st.id}` };
  }
  const c = raw.match(/(\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])\s*[,; ]\s*(\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])/i);
  if (c) {
    const lat = Number(c[1]) * (/s/i.test(c[2]) ? -1 : 1), lon = Number(c[3]) * (/w/i.test(c[4]) ? -1 : 1);
    const g = await geocode(`${lat},${lon}`);
    return { ...(g || {}), name: label, lat, lon, timezone: g?.timezone ?? null, source: "coordinates in the question" };
  }
  const code = raw.match(/\(\s*([A-Z]{3,4})\b/);
  if (code) {
    const ap = await airportByCode(code[1]);
    if (ap) return { name: label, lat: ap.lat, lon: ap.lon, airport_id: ap.id, timezone: null, country_code: ap.network.slice(0, 2), source: `airport ${ap.id}` };
  }
  return geocode(label);
}

const r1 = (v) => (v == null ? null : +Number(v).toFixed(1));

export async function verify({ location, date, query, forecast }, now = new Date()) {
  const text = [forecast, query].filter(Boolean).join(". ");
  const isQuestion = (s) => s && (s.length > 80 || /\?/.test(s));
  const placeText = location && !isQuestion(location) ? location : readQuestion(location || text).location || location;
  const place = await resolvePlace(placeText);
  const blank = (answer, extra = {}) => ({ location: place ? place.name : placeText || null, date: null, temp_max_c: null, temp_min_c: null, precipitation_mm: null, condition: null, verdict: null, answer, confidence: 0, ...extra });
  if (!place) return blank(`Could not find a place called "${placeText}". Give a city, region or latitude and longitude.`);
  const off = utcOffset(place.timezone, (date || "").slice(0, 10) || now.toISOString().slice(0, 10), place.lon);
  const today = localToday(off, now);
  const day = parseDate(date, today) || parseDate(text, today) || parseDate(location, today);
  if (!day) return blank("No date found. Give a past day, for example 2026-12-20 or yesterday.");
  if (day >= today) return blank(`${day} is not over yet in ${place.name} (local date ${today}), so there is no record to check.`, { date: day });

  const [g, i, c, a] = await Promise.allSettled([ghcndDay(place.lat, place.lon, day), iemDay(place, day), cpcDay(place.lat, place.lon, day, off), archiveDay(place.lat, place.lon, day)]);
  const gh = g.status === "fulfilled" ? g.value : { rows: [] };
  const ie = i.status === "fulfilled" ? i.value : null;
  const cp = c.status === "fulfilled" ? c.value : null;
  const ar = a.status === "fulfilled" ? a.value : null;

  // A question that names a station or airport is answered from it. A named place is answered from the
  // ERA5 archive, with stations and gauges filling whatever it lacks.
  const hasT = (r) => r.tmax != null || r.tmin != null;
  const pinned = Boolean(place.station_id || place.airport_id);
  const named = gh.rows.find((r) => r.id === place.station_id);
  const near30 = gh.rows.filter((r) => r.km <= 30);
  const tRow = (named && hasT(named) && named) || near30.find((r) => "WM".includes(r.id[2]) && hasT(r)) || near30.find(hasT) || null;
  const station = tRow ? { src: "ghcnd", ...tRow } : ie && ie.tmax != null ? { src: "iem", ...ie } : null;
  const era = ar && ar.tmax != null ? { src: "archive", name: "ERA5 reanalysis grid cell", km: 0, tmax: ar.tmax, tmin: ar.tmin } : null;
  const temps = pinned ? station || era : era || station;

  const all = near30.filter((r) => r.prcp != null);
  const official = all.filter((r) => "WMN".includes(r.id[2]));
  const gauges = named && named.prcp != null ? [named] : (official.length ? official : all).slice(0, 5);
  const gaugeRain = gauges.length ? { src: "ghcnd", mm: median(gauges.map((r) => r.prcp)), gauges }
    : ie && ie.prcp != null && place.country_code === "US" ? { src: "iem", mm: ie.prcp, station: ie }
    : cp && cp.available && !cp.missing ? { src: "cpc", mm: cp.prcp, cpc: cp } : null;
  const eraRain = ar && ar.prcp != null ? { src: "archive", mm: ar.prcp } : null;
  const rain = pinned ? gaugeRain || eraRain : eraRain || gaugeRain;

  const stationSnow = gauges.find((r) => r.snow != null)?.snow ?? null;
  const obs = {
    temp_max_c: r1(temps?.tmax), temp_min_c: r1(temps?.tmin), precipitation_mm: rain ? r1(rain.mm) : null,
    snow_mm: rain?.src === "archive" ? ar.snow : stationSnow,
  };
  obs.condition = (rain?.src === "archive" && ar.condition) || condition(obs);
  if (obs.temp_max_c == null && obs.precipitation_mm == null) {
    const late = cp && cp.available === false;
    return blank(`No station record for ${place.name} on ${day} is published yet${late ? " (the gauge analysis for that day appears about a day later)" : ""}.`, { date: day });
  }

  const claim = readClaim(text) || (isQuestion(location) ? readClaim(location) : null);
  const verdict = judge(claim, obs);
  const srcName = { ghcnd: "NOAA GHCN-Daily", iem: "airport METAR reports", cpc: "NOAA CPC global gauge analysis", archive: "Open-Meteo ERA5 reanalysis" };
  const tWhere = temps ? (temps.src === "archive" ? "the Open-Meteo ERA5 reanalysis" : `${temps.name}${temps.id ? ` (${temps.id})` : ""}, ${temps.km} km away, ${srcName[temps.src]}`) : null;
  const rWhere = !rain ? null : rain.src === "ghcnd" ? (gauges.length === 1 ? `${gauges[0].name} (${gauges[0].id})` : `the median of ${gauges.length} gauges (${gauges.map((r) => `${r.name} ${r.prcp} mm`).join(", ")})`)
    : rain.src === "iem" ? `${rain.station.name} airport` : rain.src === "cpc" ? `the NOAA CPC gauge analysis (${rain.cpc.gauges} gauges in the cell)` : "the Open-Meteo ERA5 reanalysis";

  const recorded = [
    obs.temp_max_c != null ? `a high of ${obs.temp_max_c} C` : null,
    obs.temp_min_c != null ? `a low of ${obs.temp_min_c} C` : null,
    obs.precipitation_mm != null ? `${obs.precipitation_mm} mm of precipitation` : null,
    obs.snow_mm > 0 ? `${obs.snow_mm} mm of snowfall` : null,
  ].filter(Boolean).join(", ");
  const fmt = (v) => (typeof v === "number" ? v : v);
  const vLead = !verdict ? null : verdict.verdict === "cannot_check" ? "The forecast could not be checked: it names nothing that was measured."
    : `The forecast ${{ verified: "verified", partly_verified: "partly verified", not_verified: "did not verify" }[verdict.verdict]}: ${verdict.checks.map((k) => `${k.what} forecast ${fmt(k.forecast)}${k.what.includes("temperature") ? " C" : (k.what === "rain" || k.what === "snowfall") && typeof k.forecast === "number" ? " mm" : ""}, observed ${fmt(k.observed)}${k.what.includes("temperature") ? " C" : (k.what === "rain" || k.what === "snowfall") && typeof k.observed === "number" ? " mm" : ""} (${k.verified ? "within" : "outside"} tolerance)`).join("; ")}.`;
  const era5Only = temps?.src === "archive" && rain?.src === "archive";
  const answer = [
    vLead,
    `On ${day} in ${place.name}, the recorded values were ${recorded} (${obs.condition ?? "condition unknown"}).`,
    era5Only ? "Source: Open-Meteo ERA5 reanalysis." : [tWhere ? `Temperatures from ${tWhere}.` : "No temperature record nearby.", rWhere ? `Precipitation from ${rWhere}.` : "No precipitation record nearby."].join(" "),
  ].filter(Boolean).join(" ");

  const sources = [];
  if (gh.url) sources.push({ name: "NOAA GHCN-Daily via NCEI", url: gh.url });
  if (ie) sources.push({ name: "Iowa Environmental Mesonet ASOS daily", url: ie.url });
  if (cp && cp.available) sources.push({ name: "NOAA CPC Unified Gauge-Based Analysis of Global Daily Precipitation", url: cp.url });
  if (ar && (temps?.src === "archive" || rain?.src === "archive")) sources.push({ name: "Open-Meteo historical archive (ERA5)", url: ar.url });
  sources.push({ name: place.source, url: null });

  return {
    location: place.name,
    date: day,
    temp_max_c: obs.temp_max_c,
    temp_min_c: obs.temp_min_c,
    precipitation_mm: obs.precipitation_mm,
    condition: obs.condition,
    verdict: verdict?.verdict ?? null,
    answer,
    confidence: temps?.src === "archive" || rain?.src === "archive" ? 0.85 : rain?.src === "cpc" ? 0.7 : 0.9,
    checks: verdict?.checks ?? [],
    claim,
    temperature_station: temps ? { id: temps.id ?? null, name: temps.name, km: temps.km, source: srcName[temps.src] } : null,
    rain_source: rain ? srcName[rain.src] : null,
    rain_gauges: gauges,
    station_readings: station ? { name: station.name, km: station.km, temp_max_c: r1(station.tmax), temp_min_c: r1(station.tmin), precipitation_mm: gaugeRain ? r1(gaugeRain.mm) : null } : null,
    gauge_analysis: cp && cp.available ? { prcp_mm: cp.prcp ?? null, gauges: cp.gauges ?? null, period: cp.period ?? null } : null,
    airport: ie,
    coordinates: { lat: place.lat, lon: place.lon },
    method: "A station or airport named in the question is read first. For a named place, temperatures and precipitation come from the Open-Meteo ERA5 archive, with GHCN-Daily stations, airport reports and the CPC gauge analysis filling what it lacks. A forecast verifies when rain is within 2 mm or 25 percent and temperatures within 2 C.",
    sources,
  };
}
