// Distances and local-time helpers.
export function km(a, b, c, d) {
  const R = 6371, r = Math.PI / 180;
  const x = Math.sin(((c - a) * r) / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(((d - b) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

// UTC offset in hours of a time zone on a date, or from longitude when the zone is unknown.
export function utcOffset(timezone, dateIso, lon) {
  if (timezone) {
    try {
      const d = new Date(`${dateIso}T12:00:00Z`);
      const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(d);
      const g = (t) => Number(parts.find((p) => p.type === t).value);
      const local = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
      return Math.round((local - d.getTime()) / 36e5 * 4) / 4;
    } catch { /* fall back to longitude */ }
  }
  return Math.round(lon / 15);
}

// Today's date where the place is.
export function localToday(offsetHours, now = new Date()) {
  return new Date(now.getTime() + offsetHours * 36e5).toISOString().slice(0, 10);
}
