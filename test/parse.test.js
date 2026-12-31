import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDate } from "../src/dates.js";
import { readClaim, judge } from "../src/claim.js";

test("reads days in common forms", () => {
  const today = "2026-12-28";
  assert.equal(parseDate("2026-12-20", today), "2026-12-20");
  assert.equal(parseDate("December 20, 2026", today), "2026-12-20");
  assert.equal(parseDate("20 Dec 2026", today), "2026-12-20");
  assert.equal(parseDate("yesterday", today), "2026-12-27");
  assert.equal(parseDate("3 days ago", today), "2026-12-25");
  assert.equal(parseDate("July 4", today), "2026-07-04");
});

test("reads forecast claims", () => {
  assert.deepEqual(readClaim("Yesterday's forecast called for 12 mm of rain in Lisbon"), { rain_mm: 12 });
  assert.deepEqual(readClaim("The forecast said 0.5 inches of rain"), { rain_mm: 12.7 });
  assert.deepEqual(readClaim("forecast said a high of 90F"), { temp_max_c: 32.2 });
  assert.deepEqual(readClaim("it was forecast to stay dry"), { rain: false });
  assert.equal(readClaim("what was the weather"), null);
  assert.deepEqual(readClaim("forecast called for 2 inches of snow"), { snow_mm: 51 });
  assert.equal(readClaim("Neyshabur, Iran (36.21N, 58.80E)"), null);
});

test("judges claims with stated tolerances", () => {
  assert.equal(judge({ rain_mm: 12 }, { precipitation_mm: 10 }).verdict, "verified");
  assert.equal(judge({ rain_mm: 12 }, { precipitation_mm: 3.1 }).verdict, "not_verified");
  assert.equal(judge({ rain: false }, { precipitation_mm: 0 }).verdict, "verified");
  assert.equal(judge({ temp_max_c: 30, rain_mm: 5 }, { temp_max_c: 31, precipitation_mm: 20 }).verdict, "partly_verified");
});
