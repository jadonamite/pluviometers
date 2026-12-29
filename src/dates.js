// A day named in plain language, as YYYY-MM-DD.
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, "0");
const shift = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);

export function parseDate(text, today) {
  const t = String(text || "").toLowerCase();
  let m = t.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (m) return `${m[3]}-${pad(m[1])}-${pad(m[2])}`; // US order
  m = t.match(/\b([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/);
  if (m && MONTHS[m[1].slice(0, 3)]) return `${m[3]}-${pad(MONTHS[m[1].slice(0, 3)])}-${pad(m[2])}`;
  m = t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,9})\.?,?\s+(\d{4})\b/);
  if (m && MONTHS[m[2].slice(0, 3)]) return `${m[3]}-${pad(MONTHS[m[2].slice(0, 3)])}-${pad(m[1])}`;
  if (/\bday before yesterday\b/.test(t)) return shift(today, -2);
  if (/\b(yesterday|last night)\b/.test(t)) return shift(today, -1);
  m = t.match(/\b(\d{1,2})\s+days?\s+ago\b/);
  if (m) return shift(today, -Number(m[1]));
  if (/\btoday\b/.test(t)) return today;
  m = t.match(/\b([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/) || null;
  if (m && MONTHS[m[1].slice(0, 3)]) {
    const y = Number(today.slice(0, 4));
    let iso = `${y}-${pad(MONTHS[m[1].slice(0, 3)])}-${pad(m[2])}`;
    if (iso > today) iso = `${y - 1}${iso.slice(4)}`;
    return iso;
  }
  return null;
}
export { shift };
