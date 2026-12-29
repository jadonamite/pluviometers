// What the stations recorded at a place on a day, and whether a forecast for it verified.
import { geocode } from "./geocode.js";
import { utcOffset, localToday } from "./geo.js";
import { parseDate } from "./dates.js";
import { ghcndDay } from "./ghcnd.js";
import { iemDay } from "./iem.js";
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

export async function verify({ location, date, query }, now = new Date()) {
  const text = query || "";
  const placeText = location && location.length < 100 && !/\?/.test(location) ? location : readQuestion(location || text).location || location;
  const place = await geocode(placeText);
  const blank = (answer, extra = {}) => ({ location: place ? place.name : placeText || null, date: null, temp_max_c: null, temp_min_c: null, precipitation_mm: null, condition: null, answer, confidence: 0, ...extra });
  if (!place) return blank(`Could not find a place called "${placeText}". Give a city, region or latitude and longitude.`);
  const off = utcOffset(place.timezone, (date || "").slice(0, 10) || now.toISOString().slice(0, 10), place.lon);
  const today = localToday(off, now);
  const day = parseDate(date, today) || parseDate(text, today) || parseDate(location, today);
  if (!day) return blank("No date found. Give a past day, for example 2026-12-20 or yesterday.");
  if (day >= today) return blank(`${day} is not over yet in ${place.name} (local date ${today}), so there is no record to check.`, { date: day });

  const [g, i, c] = await Promise.allSettled([ghcndDay(place.lat, place.lon, day), iemDay(place, day), cpcDay(place.lat, place.lon, day, off)]);
  const gh = g.status === "fulfilled" ? g.value : { rows: [] };
  const ie = i.status === "fulfilled" ? i.value : null;
  const cp = c.status === "fulfilled" ? c.value : null;

  const tStation = gh.rows.find((r) => r.tmax != null || r.tmin != null);
  const temps = tStation && tStation.km <= 30 ? { src: "ghcnd", ...tStation } : ie && ie.tmax != null ? { src: "iem", ...ie } : tStation ? { src: "ghcnd", ...tStation } : null;
  // Network code (third letter of the id): W first-order and M WMO stations keep a midnight day;
  // C cooperative and 1 volunteer gauges are read in the morning and mostly hold the day before.
  const all = gh.rows.filter((r) => r.prcp != null && r.km <= 30);
  const official = all.filter((r) => "WMN".includes(r.id[2]));
  const gauges = (official.length ? official : all).slice(0, 5);
  let rain = null;
  if (gauges.length) rain = { src: "ghcnd", mm: median(gauges.map((r) => r.prcp)), gauges };
  else if (ie && ie.prcp != null && place.country_code === "US") rain = { src: "iem", mm: ie.prcp, station: ie };
  else if (cp && cp.available && !cp.missing) rain = { src: "cpc", mm: cp.prcp, cpc: cp };

  const obs = {
    temp_max_c: temps?.tmax ?? null, temp_min_c: temps?.tmin ?? null, precipitation_mm: rain ? rain.mm : null,
    snow_mm: gauges.find((r) => r.snow != null)?.snow ?? null,
  };
  obs.condition = condition(obs);
  if (obs.temp_max_c == null && obs.precipitation_mm == null) {
    const late = cp && cp.available === false;
    return blank(`No station record for ${place.name} on ${day} is published yet${late ? " (the gauge analysis for that day appears about a day later)" : ""}.`, { date: day });
  }

  const claim = readClaim(text) || readClaim(location);
  const verdict = judge(claim, obs);
  const srcName = { ghcnd: "NOAA GHCN-Daily", iem: "airport reports via Iowa Environmental Mesonet", cpc: "NOAA CPC global gauge analysis" };
  const tPart = temps ? `High ${obs.temp_max_c ?? "n/a"} C and low ${obs.temp_min_c ?? "n/a"} C at ${temps.name} (${temps.km} km away, ${srcName[temps.src]}).` : "No temperature record nearby.";
  const rPart = rain == null ? (cp && cp.available === false ? "The rain total for that day is not published yet (the gauge analysis appears about a day later)." : "No rain record nearby.")
    : rain.src === "ghcnd" ? `Rain ${obs.precipitation_mm} mm, the median of ${gauges.length} gauge${gauges.length > 1 ? "s" : ""} within 30 km (${gauges.map((r) => `${r.name} ${r.prcp} mm`).join(", ")}).`
    : rain.src === "iem" ? `Rain ${obs.precipitation_mm} mm at ${rain.station.name} airport.`
    : `Rain ${obs.precipitation_mm} mm from the NOAA CPC gauge analysis cell (${rain.cpc.gauges} gauge${rain.cpc.gauges === 1 ? "" : "s"} in the cell, ${rain.cpc.period}).`;
  const vPart = !verdict ? "" : verdict.verdict === "cannot_check" ? " The forecast claim could not be checked against what was recorded."
    : ` Forecast ${verdict.verdict.replace("_", " ")}: ${verdict.checks.map((k) => `${k.what} forecast ${k.forecast}, recorded ${k.observed} (${k.verified ? "within" : "outside"} tolerance)`).join("; ")}.`;

  const sources = [];
  if (gh.url) sources.push({ name: "NOAA GHCN-Daily via NCEI", url: gh.url });
  if (ie) sources.push({ name: "Iowa Environmental Mesonet ASOS daily", url: ie.url });
  if (cp && cp.available) sources.push({ name: "NOAA CPC Unified Gauge-Based Analysis of Global Daily Precipitation", url: cp.url });
  sources.push({ name: place.source, url: null });

  return {
    location: place.name,
    date: day,
    temp_max_c: obs.temp_max_c,
    temp_min_c: obs.temp_min_c,
    precipitation_mm: obs.precipitation_mm,
    condition: obs.condition,
    answer: `On ${day} in ${place.name}: ${tPart} ${rPart} Condition: ${obs.condition ?? "unknown"}.${vPart}`,
    confidence: rain?.src === "cpc" ? 0.7 : 0.9,
    verdict: verdict?.verdict ?? null,
    checks: verdict?.checks ?? [],
    claim,
    temperature_station: temps ? { id: temps.id, name: temps.name, km: temps.km, source: srcName[temps.src] } : null,
    rain_source: rain ? srcName[rain.src] : null,
    rain_gauges: gauges,
    gauge_analysis: cp && cp.available ? { prcp_mm: cp.prcp ?? null, gauges: cp.gauges ?? null, period: cp.period ?? null } : null,
    airport: ie,
    coordinates: { lat: place.lat, lon: place.lon },
    method: "Temperatures from the nearest GHCN-Daily station within 30 km, else the nearest airport within 60 km. Rain is the median of up to five GHCN-Daily gauges within 30 km (first-order and WMO stations first, as they keep a midnight-to-midnight day), else the US airport total, else the CPC gauge analysis cell. A forecast verifies when rain is within 2 mm or 25 percent and temperatures within 2 C.",
    sources,
  };
}
