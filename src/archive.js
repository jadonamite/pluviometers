// Open-Meteo historical archive (ERA5 reanalysis): the default record for a named place.
const CODES = { 0: "clear", 1: "mainly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "fog", 51: "drizzle", 53: "drizzle", 55: "drizzle", 56: "freezing drizzle", 57: "freezing drizzle", 61: "slight rain", 63: "rain", 65: "heavy rain", 66: "freezing rain", 67: "freezing rain", 71: "slight snow", 73: "snow", 75: "heavy snow", 77: "snow", 80: "rain showers", 81: "rain showers", 82: "heavy rain showers", 85: "snow showers", 86: "snow showers", 95: "thunderstorm", 96: "thunderstorm", 99: "thunderstorm" };

export async function archiveDay(lat, lon, date) {
  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${date}&end_date=${date}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,weather_code&timezone=auto`;
  const r = await fetch(url, { headers: { "user-agent": "pluviometers/1.0 (weather miner)" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Open-Meteo archive ${r.status}`);
  const d = (await r.json()).daily || {};
  const v = (k) => (d[k] && d[k][0] != null ? +Number(d[k][0]).toFixed(1) : null);
  const snow = v("snowfall_sum");
  return { tmax: v("temperature_2m_max"), tmin: v("temperature_2m_min"), prcp: v("precipitation_sum"), snow: snow == null ? null : snow * 10, condition: CODES[d.weather_code?.[0]] ?? null, url };
}
