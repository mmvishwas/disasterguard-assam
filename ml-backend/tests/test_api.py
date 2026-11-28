import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health_endpoint():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "OK"
    assert "models" in data
    # Rainfall Model
    assert data["models"]["rainfall_alert_rf"]["is_loaded"] is True
    assert data["models"]["rainfall_alert_rf"]["model_name"] == "Random Forest Classifier"
    # Flood Model
    assert data["models"]["flood_inundation_model"]["is_loaded"] is True
    # Landslide Model
    assert data["models"]["landslide_susceptibility_model"]["is_loaded"] is True
    assert data["models"]["landslide_susceptibility_model"]["model_type"] == "Random_Forest"

def test_api_v1_health():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "OK"
    assert data["models"]["landslide_susceptibility_model"]["is_loaded"] is True

def test_rainfall_alert_low_scenario():
    payload = {
        "temperature_2m_mean": 24.0,
        "temperature_2m_max": 28.0,
        "temperature_2m_min": 20.0,
        "relative_humidity_2m_mean": 70.0,
        "precipitation_sum": 0.0,
        "wind_speed_10m_max": 10.0,
        "wind_gusts_10m_max": 18.0,
        "surface_pressure_mean": 1005.0,
        "cloud_cover_mean": 30.0,
        "rainfall_3day_mm": 0.0,
        "rainfall_7day_mm": 5.0,
        "rainfall_14day_mm": 12.0,
        "rainy_days_7day": 1.0,
        "humidity_3day_avg": 72.0
    }
    response = client.post("/api/v1/predict/rainfall-alert", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["predicted_alert"] == "LOW"
    assert "probabilities" in data
    assert data["probabilities"]["LOW"] > 0.8
    assert "disclaimer" in data

def test_rainfall_alert_high_scenario():
    payload = {
        "temperature_2m_mean": 27.5,
        "temperature_2m_max": 31.0,
        "temperature_2m_min": 24.0,
        "relative_humidity_2m_mean": 92.0,
        "precipitation_sum": 95.0,
        "wind_speed_10m_max": 25.0,
        "wind_gusts_10m_max": 45.0,
        "surface_pressure_mean": 992.0,
        "cloud_cover_mean": 98.0,
        "rainfall_3day_mm": 210.0,
        "rainfall_7day_mm": 420.0,
        "rainfall_14day_mm": 680.0,
        "rainy_days_7day": 7.0,
        "humidity_3day_avg": 91.0
    }
    response = client.post("/api/v1/predict/rainfall-alert", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["predicted_alert"] == "HIGH"
    assert data["probabilities"]["HIGH"] > 0.5

def test_flood_prediction_endpoint():
    payload = {
        "districtName": "Barpeta",
        "villageName": "Sarthebari",
        "rainfall24hMm": 110.0,
        "cumulativeRainfall72hMm": 220.0,
        "rainfall7dMm": 380.0,
        "soilSaturationPct": 88.0,
        "elevationM": 42.0,
        "distanceToEmbankmentKm": 0.8,
        "populationDensityPerSqKm": 920.0
    }
    response = client.post("/api/v1/predict/flood", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["hazardType"] == "FLOOD"
    assert data["districtName"] == "Barpeta"
    assert data["riskCategory"] in ("CRITICAL", "HIGH")
    assert data["riskScore"] >= 68
    assert len(data["featureContributions"]) >= 4
    assert "mlInferenceDetails" in data
    assert data["mlInferenceDetails"]["rainfall_rf_model"] == "assam_rainfall_alert_model.joblib"

def test_landslide_prediction_endpoint_high_susceptibility():
    payload = {
        "districtName": "Dima Hasao",
        "villageName": "Jatinga",
        "slopeAngleDeg": 38.0,
        "rainfallIntensityMmHr": 24.0,
        "antecedentRainfall72hMm": 180.0,
        "soilMoisturePct": 85.0,
        "elevationM": 720.0,
        "lithologyClass": "WEATHERED_SHALE",
        "historicalSlideCount": 5
    }
    response = client.post("/api/v1/predict/landslide", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["hazardType"] == "LANDSLIDE"
    assert data["districtName"] == "Dima Hasao"
    assert data["modelSource"] in ("TRAINED_SCIKIT_RANDOM_FOREST_V1", "TRAINED_SCIKIT_RANDOM_FOREST_V2")
    assert data["riskCategory"] in ("CRITICAL", "HIGH")
    assert data["riskScore"] >= 68
    assert len(data["featureContributions"]) >= 4
    assert data["mlInferenceDetails"]["isMlModel"] is True
    assert data["mlInferenceDetails"]["modelType"] == "RandomForestClassifier"
    assert data["mlInferenceDetails"]["susceptibilityProbability"] >= 0.5

def test_landslide_prediction_endpoint_low_susceptibility():
    payload = {
        "districtName": "Kamrup",
        "villageName": "Palasbari",
        "slopeAngleDeg": 3.0,
        "rainfallIntensityMmHr": 2.0,
        "antecedentRainfall72hMm": 15.0,
        "soilMoisturePct": 45.0,
        "elevationM": 48.0,
        "lithologyClass": "ALLUVIAL_LOAM",
        "historicalSlideCount": 0
    }
    response = client.post("/api/v1/predict/landslide", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["hazardType"] == "LANDSLIDE"
    assert data["modelSource"] in ("TRAINED_SCIKIT_RANDOM_FOREST_V1", "TRAINED_SCIKIT_RANDOM_FOREST_V2")
    assert data["riskCategory"] == "LOW"
    assert data["riskScore"] < 42
    assert data["mlInferenceDetails"]["isMlModel"] is True
    assert data["mlInferenceDetails"]["susceptibilityProbability"] < 0.5
