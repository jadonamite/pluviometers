"""Build data/stations.json: GHCN-Daily stations reporting TMAX, TMIN or PRCP since 2024."""
import json, urllib.request

BASE = "https://www.ncei.noaa.gov/pub/data/ghcn/daily/"
inv = {}
for line in urllib.request.urlopen(BASE + "ghcnd-inventory.txt").read().decode().splitlines():
    sid, el, last = line[0:11], line[31:35], int(line[41:45])
    if el in ("TMAX", "TMIN", "PRCP") and last >= 2024:
        inv.setdefault(sid, set()).add(el[0])
out = []
for line in urllib.request.urlopen(BASE + "ghcnd-stations.txt").read().decode().splitlines():
    sid = line[0:11]
    if sid in inv:
        out.append([sid, round(float(line[12:20]), 4), round(float(line[21:30]), 4), line[41:71].strip().title(), "".join(sorted(inv[sid]))])
json.dump(out, open("data/stations.json", "w"), separators=(",", ":"))
print(len(out), "stations")
