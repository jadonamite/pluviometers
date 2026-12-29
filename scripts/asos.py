"""Builds data/asos.json: every open airport station in the Iowa Environmental Mesonet ASOS networks.

Each row is [id, network, lat, lon, name]. Run: python3 scripts/asos.py
"""
import json, urllib.request, concurrent.futures as cf

BASE = "https://mesonet.agron.iastate.edu"
UA = {"user-agent": "pluviometers/1.0 (weather miner)"}

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return json.load(r)

nets = [n["id"] for n in get(f"{BASE}/api/1/networks.json")["data"] if n["id"].endswith("_ASOS")]

def stations(net):
    feats = []
    for _ in range(3):  # IEM sometimes answers with an empty list; try again
        try:
            feats = get(f"{BASE}/geojson/network/{net}.geojson")["features"]
        except Exception as e:
            print("failed", net, e)
        if feats:
            break
    if not feats:
        print("empty", net)
    return [[f["id"], net, round(f["geometry"]["coordinates"][1], 4), round(f["geometry"]["coordinates"][0], 4), f["properties"].get("sname") or f["id"]]
            for f in feats if not f["properties"].get("archive_end") and f.get("geometry")]

with cf.ThreadPoolExecutor(8) as ex:
    rows = [r for rs in ex.map(stations, nets) for r in rs]
json.dump(rows, open("data/asos.json", "w"), separators=(",", ":"))
print(len(nets), "networks,", len(rows), "stations")
