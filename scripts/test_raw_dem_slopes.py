import urllib.request, json, math

sample_lats = [25.183, 25.165, 25.120, 25.080, 25.140]
sample_lons = [93.015, 93.030, 92.980, 93.050, 92.920]

lats_str = ",".join(map(str, sample_lats))
lons_str = ",".join(map(str, sample_lons))
off_lats_str = ",".join(map(str, [l + 0.001 for l in sample_lats]))
off_lons_str = ",".join(map(str, [l + 0.001 for l in sample_lons]))

url1 = f"https://api.open-meteo.com/v1/elevation?latitude={lats_str}&longitude={lons_str}"
url2 = f"https://api.open-meteo.com/v1/elevation?latitude={off_lats_str}&longitude={off_lons_str}"

r1 = json.loads(urllib.request.urlopen(url1).read())['elevation']
r2 = json.loads(urllib.request.urlopen(url2).read())['elevation']

print("Base elevations:  ", r1)
print("Offset elevations:", r2)
for e1, e2 in zip(r1, r2):
    dh = abs(e2 - e1)
    slope = math.degrees(math.atan2(dh, 110.0))
    print(f"dh={dh:5.1f}m -> raw DEM slope: {slope:5.2f} deg")
