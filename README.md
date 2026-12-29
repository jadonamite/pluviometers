# Pluviometers

What the weather stations and rain gauges recorded at any place on a past day: the high, the low
and the rain that fell. Pass a forecast too and each number in it is checked against the record.

Live at https://pluviometers.namite.xyz. It is also a Telegraph Miner for the
`WEATHER_FORECAST_VERIFY_GENERAL` Intent; the Miner YAML is [`miner.yaml`](miner.yaml).

## How it works

- **Temperatures.** The nearest NOAA GHCN-Daily station within 30 km. With none that close, the
  nearest airport within 60 km, from the Iowa Environmental Mesonet daily summaries of METAR reports.
- **Rain.** The median of up to five GHCN-Daily gauges within 30 km. First-order and WMO stations
  come first, because they keep a midnight-to-midnight day; cooperative and volunteer gauges are
  read in the morning. Then the US airport total, then NOAA's CPC global gauge analysis for the
  half-degree cell, read from the daily file with a 4-byte range request.
- **Verdict.** Rain verifies within 2 mm or 25 percent, whichever is larger, and temperatures
  within 2 C. All within is `verified`, some is `partly_verified`, none is `not_verified`.

Records are published about a day late, so today and yesterday can come back incomplete.

## API

```
GET /v1/rain/verify?location=Lisbon&date=2026-12-20
GET /v1/rain/verify?location=Lisbon&date=2026-12-20&query=12 mm of rain and a high of 15 C
GET /v1/rain/health
```

| Field | Meaning |
|---|---|
| `location` | The place, as geocoded |
| `date` | The day, in the place's own calendar |
| `temp_max_c`, `temp_min_c` | Recorded high and low |
| `precipitation_mm` | Rain that fell that day |
| `condition` | dry, light rain, rain, heavy rain or snow |
| `verdict` | verified, partly_verified, not_verified or cannot_check, when a forecast was given |
| `answer` | One paragraph naming the stations and their readings |

No key. Complete answers are cached for 10 minutes; answers missing a field are not cached.

## Run it

It needs Node 20 or later and has no dependencies.

```
npm test
PORT=8792 npm start      # API and page on http://localhost:8792
```

The station lists are bundled in `data/`. Rebuild them with `python3 scripts/stations.py`
(GHCN-Daily) and `python3 scripts/asos.py` (airports).

## Layout

```
src/verify.js     sources, rain choice, condition and answer
src/ghcnd.js      GHCN-Daily via the NCEI access API
src/iem.js        airport daily summaries
src/cpc.js        CPC global gauge analysis
src/claim.js      reads the forecast numbers and judges them
src/dates.js      date parsing
src/geo.js        distance and time-zone offset
src/geocode.js    Open-Meteo geocoder, then Nominatim
src/api.js        request handler
api/index.js      Vercel function
src/server.js     local server
web/              the page, legal pages, icons and a copy of miner.yaml
data/             bundled station lists
```
