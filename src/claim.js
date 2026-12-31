// The forecast claim in a question: rain amount or yes/no, and high or low temperature.
const toC = (v, unit) => (/f/i.test(unit || "") ? ((v - 32) * 5) / 9 : v);

export function readClaim(text) {
  const t = String(text || "");
  const claim = {};
  let m = t.match(/(\d+(?:\.\d+)?)\s*(mm|millimet(?:er|re)s?|cm|in(?:ch(?:es)?)?|")\s*(?:of\s+)?(?:rain|rainfall|precipitation|precip|showers)?/i);
  if (m && /rain|precip|shower|wet|drizzle|storm/i.test(t)) {
    let v = Number(m[1]);
    if (/^cm/i.test(m[2])) v *= 10;
    if (/^in|"/i.test(m[2])) v *= 25.4;
    claim.rain_mm = +v.toFixed(1);
  } else if (/\b(no rain|dry|stay dry|rain-free|no precipitation|sunny|clear)\b/i.test(t)) {
    claim.rain = false;
  } else if (/\b(rain|showers|drizzle|precipitation|wet|thunderstorms?)\b/i.test(t) && /forecast|predict|call|expect|said|claim/i.test(t)) {
    claim.rain = true;
  }
  const sn = t.match(/(\d+(?:\.\d+)?)\s*(mm|millimet(?:er|re)s?|cm|centimet(?:er|re)s?|in(?:ch(?:es)?)?|")\s*(?:of\s+)?(?:new\s+)?snow/i);
  if (sn) {
    let v = Number(sn[1]);
    if (/^c/i.test(sn[2])) v *= 10;
    if (/^in|"/i.test(sn[2])) v *= 25.4;
    claim.snow_mm = +v.toFixed(0);
  }
  m = t.match(/\b(?:high|max(?:imum)?|top|peak)\s*(?:temperature\s*)?(?:of|at|near|around|to)?\s*(-?\d+(?:\.\d+)?)\s*°?\s*([CF])?\b/i);
  if (m) claim.temp_max_c = +toC(Number(m[1]), m[2]).toFixed(1);
  m = t.match(/\b(?:low|min(?:imum)?|overnight low)\s*(?:temperature\s*)?(?:of|at|near|around|to)?\s*(-?\d+(?:\.\d+)?)\s*°?\s*([CF])?\b/i);
  if (m) claim.temp_min_c = +toC(Number(m[1]), m[2]).toFixed(1);
  if (claim.temp_max_c == null && claim.temp_min_c == null) {
    m = t.match(/(-?\d+(?:\.\d+)?)\s*°\s*([CF])?|(-?\d+(?:\.\d+)?)\s*(?:degrees?|deg)\s*([CF]|celsius|fahrenheit)?/i);
    if (m) claim.temp_max_c = +toC(Number(m[1] ?? m[3]), m[2] ?? m[4]).toFixed(1);
  }
  return Object.keys(claim).length ? claim : null;
}

// Each claimed quantity against the record. Tolerances: rain within 2 mm or 25 percent, temperature within 2 C.
export function judge(claim, obs) {
  if (!claim) return null;
  const checks = [];
  if (claim.rain_mm != null && obs.precipitation_mm != null) {
    const tol = Math.max(2, claim.rain_mm * 0.25);
    checks.push({ what: "rain", forecast: claim.rain_mm, observed: obs.precipitation_mm, tolerance: +tol.toFixed(1), verified: Math.abs(obs.precipitation_mm - claim.rain_mm) <= tol });
  }
  if (claim.rain != null && obs.precipitation_mm != null) {
    const wet = obs.precipitation_mm >= 0.2;
    checks.push({ what: claim.rain ? "rain" : "dry day", forecast: claim.rain ? "rain" : "no rain", observed: `${obs.precipitation_mm} mm`, verified: wet === claim.rain });
  }
  if (claim.snow_mm != null && obs.snow_mm != null) {
    const tol = Math.max(10, claim.snow_mm * 0.25);
    checks.push({ what: "snowfall", forecast: claim.snow_mm, observed: obs.snow_mm, tolerance: +tol.toFixed(0), verified: Math.abs(obs.snow_mm - claim.snow_mm) <= tol });
  }
  for (const k of ["temp_max_c", "temp_min_c"]) {
    if (claim[k] != null && obs[k] != null) {
      checks.push({ what: k === "temp_max_c" ? "high temperature" : "low temperature", forecast: claim[k], observed: obs[k], tolerance: 2, verified: Math.abs(obs[k] - claim[k]) <= 2 });
    }
  }
  if (!checks.length) return { verdict: "cannot_check", checks };
  return { verdict: checks.every((c) => c.verified) ? "verified" : checks.some((c) => c.verified) ? "partly_verified" : "not_verified", checks };
}
