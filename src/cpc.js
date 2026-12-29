// NOAA CPC global daily rain-gauge analysis (0.5 degree), read by byte range: one grid cell per request.
const BASE = "https://ftp.cpc.ncep.noaa.gov/precip/CPC_UNI_PRCP/GAUGE_GLB/RT";
const CELLS = 720 * 360;

async function float(url, offset) {
  const r = await fetch(url, { headers: { range: `bytes=${offset}-${offset + 3}` }, signal: AbortSignal.timeout(10000) });
  if (r.status === 404) return undefined;
  if (r.status !== 206 && !r.ok) throw new Error(`CPC ${r.status}`);
  const b = new Uint8Array(await r.arrayBuffer());
  if (b.length < 4) return undefined;
  return new DataView(b.buffer, b.byteOffset, 4).getFloat32(0, true);
}

const shift = (iso, d) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 864e5).toISOString().slice(0, 10);

// Each file holds 12Z of the day before to 12Z of its date; take the file that best covers the local day.
export async function cpcDay(lat, lon, date, offsetHours) {
  if (date < "2006-01-01") return null;
  const fileDate = offsetHours < 0 ? shift(date, 1) : date;
  const y = fileDate.slice(0, 4);
  const url = `${BASE}/${y}/PRCP_CU_GAUGE_V1.0GLB_0.50deg.lnx.${fileDate.replace(/-/g, "")}.RT`;
  const lon360 = ((lon % 360) + 360) % 360;
  const i = Math.round((lon360 - 0.25) / 0.5) % 720;
  const j = Math.min(359, Math.max(0, Math.round((lat + 89.75) / 0.5)));
  const off = (j * 720 + i) * 4;
  const [p, n] = await Promise.all([float(url, off), float(url, CELLS * 4 + off)]);
  if (p === undefined) return { available: false, url, file_date: fileDate };
  if (p < 0) return { available: true, missing: true, url, file_date: fileDate };
  return {
    available: true, prcp: +(p / 10).toFixed(1), gauges: n > 0 ? Math.round(n) : 0, url, file_date: fileDate,
    period: `12:00 UTC ${shift(fileDate, -1)} to 12:00 UTC ${fileDate}`, cell: { lat: -89.75 + j * 0.5, lon: 0.25 + i * 0.5 },
  };
}
