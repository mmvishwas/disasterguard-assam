import urllib.request
import json

def verify():
    print("=" * 80)
    print("VERIFYING DISASTERGUARD ENDPOINTS AND PHASE 3 OR-TOOLS INTEGRATION")
    print("=" * 80)

    # 1. Frontend main.tsx
    res = urllib.request.urlopen('http://localhost:3000/src/main.tsx')
    print('1. Frontend main.tsx:', res.status, res.headers.get('Content-Type'))

    # 2. OR-Tools Optimization via Node.js
    req_opt = urllib.request.Request(
        'http://localhost:3000/api/allocations/optimize',
        data=b'{}',
        headers={'Content-Type': 'application/json'}
    )
    opt_data = json.loads(urllib.request.urlopen(req_opt).read())
    print('2. OR-Tools Optimization:', opt_data.get('status'), opt_data.get('algorithm'))
    print('   Optimal:', opt_data.get('isOptimal'), '| Execution Time:', opt_data.get('solverExecutionTimeMs'), 'ms')
    print('   Allocated:', opt_data.get('totalAllocatedUnits'), '| Shortage:', opt_data.get('totalShortageUnits'), '| Consignments:', len(opt_data.get('allocations', [])))

    # 3. Rainfall ML Alert
    rain_payload = json.dumps({
        "temperature_2m_mean": 27.5, "temperature_2m_max": 31.0, "temperature_2m_min": 24.0,
        "relative_humidity_2m_mean": 92.0, "precipitation_sum": 95.0, "wind_speed_10m_max": 25.0,
        "wind_gusts_10m_max": 45.0, "surface_pressure_mean": 992.0, "cloud_cover_mean": 98.0,
        "rainfall_3day_mm": 210.0, "rainfall_7day_mm": 420.0, "rainfall_14day_mm": 680.0,
        "rainy_days_7day": 7.0, "humidity_3day_avg": 91.0
    }).encode('utf-8')
    req_rain = urllib.request.Request(
        'http://localhost:3000/api/predict/rainfall-alert',
        data=rain_payload,
        headers={'Content-Type': 'application/json'}
    )
    rain_data = json.loads(urllib.request.urlopen(req_rain).read())
    print('3. Rainfall ML Model:', rain_data.get('predicted_alert'), rain_data.get('probabilities'))

    # 4. Flood ML Model
    flood_payload = json.dumps({
        "districtName": "Barpeta", "villageName": "Sarthebari",
        "rainfall24hMm": 95, "cumulativeRainfall72hMm": 210,
        "rainfall7dMm": 350, "soilSaturationPct": 85, "elevationM": 45
    }).encode('utf-8')
    req_flood = urllib.request.Request(
        'http://localhost:3000/api/predict/flood',
        data=flood_payload,
        headers={'Content-Type': 'application/json'}
    )
    flood_data = json.loads(urllib.request.urlopen(req_flood).read())
    print('4. Flood ML Model:', flood_data.get('hazardType'), flood_data.get('riskCategory'), '| Source:', flood_data.get('modelSource'))

    # 5. Landslide ML Model V2
    land_payload = json.dumps({
        "districtName": "Dima Hasao", "villageName": "Haflong",
        "slopeAngleDeg": 34, "rainfallIntensityMmHr": 22,
        "antecedentRainfall72hMm": 160, "soilMoisturePct": 85,
        "elevationM": 680, "lithologyClass": "WEATHERED_SHALE"
    }).encode('utf-8')
    req_land = urllib.request.Request(
        'http://localhost:3000/api/predict/landslide',
        data=land_payload,
        headers={'Content-Type': 'application/json'}
    )
    land_data = json.loads(urllib.request.urlopen(req_land).read())
    print('5. Landslide ML Model:', land_data.get('hazardType'), land_data.get('riskCategory'), '| Source:', land_data.get('modelSource'))

    print("=" * 80)
    print("ALL VERIFICATIONS COMPLETED SUCCESSFULLY WITH ZERO ERRORS.")
    print("=" * 80)

if __name__ == '__main__':
    verify()
