from datetime import datetime
from fastapi import APIRouter, HTTPException
from app.schemas.flood import FloodPredictionInput, FloodPredictionResponse, FeatureContribution, FloodInputFeatureSummaryItem
from app.services.rainfall_model import rainfall_service
from app.services.flood_model import flood_service

router = APIRouter(prefix="/api/v1/predict", tags=["Flood Prediction Engine"])

def classify_risk(score: int) -> str:
    if score >= 85:
        return "CRITICAL"
    if score >= 68:
        return "HIGH"
    if score >= 42:
        return "MODERATE"
    return "LOW"

@router.post("/flood", response_model=FloodPredictionResponse)
def predict_flood(input_data: FloodPredictionInput):
    """
    Flood risk prediction endpoint.
    Blends the Random Forest next-day flood forecasting model with hydrological factors
    (24h rainfall, 72h accumulation, soil saturation, river distance, elevation).
    """
    try:
        rain24 = input_data.rainfall24hMm
        rain3d = input_data.cumulativeRainfall72hMm
        rain7d = input_data.rainfall7dMm if input_data.rainfall7dMm is not None else rain3d * 1.65
        soil_sat = input_data.soilSaturationPct
        elevation = input_data.elevationM
        dist_river = input_data.distanceToEmbankmentKm
        pop_density = input_data.populationDensityPerSqKm or 680.0

        # Execute Random Forest rainfall alert model
        ml_weather_input = {
            "temperature_2m_mean": 26.5,
            "temperature_2m_max": 30.0,
            "temperature_2m_min": 23.5,
            "relative_humidity_2m_mean": 85.0,
            "precipitation_sum": rain24,
            "wind_speed_10m_max": 14.0,
            "wind_gusts_10m_max": 24.0,
            "surface_pressure_mean": 997.0,
            "cloud_cover_mean": 75.0,
            "rainfall_3day_mm": rain3d,
            "rainfall_7day_mm": rain7d,
            "rainfall_14day_mm": rain7d * 1.8,
            "rainy_days_7day": 5.0,
            "humidity_3day_avg": 84.0
        }

        # 1. Rainfall Alert Inference
        rf_result = rainfall_service.predict(ml_weather_input)
        rf_alert = rf_result.get("predicted_alert", "LOW")
        rf_high_prob = rf_result.get("probabilities", {}).get("HIGH", 0.0)

        # 2. Flood Forecasting ML Inference (if model loaded)
        if flood_service.is_loaded:
            flood_ml_result = flood_service.predict(ml_weather_input)
            prob_flood_next_day = flood_ml_result.get("flood_probability", 0.0)
            flood_class = flood_ml_result.get("predicted_class", "NO_FLOOD")
            model_source_tag = "EXTERNAL_FASTAPI_SCIKIT_FLOOD_V1"
        else:
            prob_flood_next_day = rf_high_prob * 0.8
            flood_class = "FLOOD_ACTIVE" if prob_flood_next_day >= 0.5 else "NO_FLOOD"
            model_source_tag = "EXTERNAL_FASTAPI_SCIKIT_STUB"

        # Hydrological component calculations
        ml_flood_comp = prob_flood_next_day * 40.0
        rain24_comp = min(15.0, (rain24 / 190.0) * 15.0)
        rain3d_comp = min(12.0, (rain3d / 440.0) * 12.0)
        soil_comp = min(12.0, max(0.0, ((soil_sat - 35.0) / 65.0) * 12.0))

        if elevation <= 45.0:
            elev_comp = 8.0
        elif elevation <= 95.0:
            elev_comp = 6.5
        elif elevation <= 150.0:
            elev_comp = 4.0
        else:
            elev_comp = max(1.0, 8.0 - (elevation - 150.0) / 60.0)

        dist_comp = min(9.0, max(0.0, ((4.0 - dist_river) / 4.0) * 9.0))
        density_comp = min(4.0, (pop_density / 1400.0) * 4.0)

        raw_score = ml_flood_comp + rain24_comp + rain3d_comp + soil_comp + elev_comp + dist_comp + density_comp

        if rf_alert == "HIGH":
            raw_score += 4.0

        risk_score = max(6, min(98, round(raw_score)))
        risk_category = classify_risk(risk_score)

        # Feature contributions
        feature_contributions = [
            FeatureContribution(
                feature="ML Flood Forecast (24h Ahead)",
                valueDisplay=f"P(Flood)={prob_flood_next_day:.1%} ({flood_class})",
                weightPct=round((ml_flood_comp / raw_score) * 100, 1) if raw_score > 0 else 40.0,
                impactDirection="INCREASES_RISK" if prob_flood_next_day >= 0.4 else "MITIGATES_RISK",
                explanation=f"Random Forest ML forecast predicts {flood_class} for next 24h with P={prob_flood_next_day:.1%}."
            ),
            FeatureContribution(
                feature="24h Rainfall Surge (RF ML)",
                valueDisplay=f"{rain24:.1f} mm (ML: {rf_alert})",
                weightPct=round((rain24_comp / raw_score) * 100, 1) if raw_score > 0 else 15.0,
                impactDirection="INCREASES_RISK" if rain24 >= 65 else "MITIGATES_RISK",
                explanation=f"Atmospheric precipitation alert is {rf_alert} (P(HIGH)={rf_high_prob:.1%})."
            ),
            FeatureContribution(
                feature="72h Antecedent Rainfall",
                valueDisplay=f"{rain3d:.1f} mm",
                weightPct=round((rain3d_comp / raw_score) * 100, 1) if raw_score > 0 else 12.0,
                impactDirection="INCREASES_RISK" if rain3d >= 150 else "MITIGATES_RISK",
                explanation="3-day cumulative precipitation saturates alluvial catchments."
            ),
            FeatureContribution(
                feature="Soil Saturation Index",
                valueDisplay=f"{soil_sat:.1f}%",
                weightPct=round((soil_comp / raw_score) * 100, 1) if raw_score > 0 else 12.0,
                impactDirection="INCREASES_RISK" if soil_sat >= 75 else "MITIGATES_RISK",
                explanation="High soil moisture reduces infiltration capacity, accelerating surface runoff."
            ),
            FeatureContribution(
                feature="Embankment Proximity",
                valueDisplay=f"{dist_river:.2f} km",
                weightPct=round((dist_comp / raw_score) * 100, 1) if raw_score > 0 else 9.0,
                impactDirection="INCREASES_RISK" if dist_river <= 1.5 else "MITIGATES_RISK",
                explanation="Close proximity to primary river embankment increases breach exposure."
            ),
            FeatureContribution(
                feature="Floodplain Elevation",
                valueDisplay=f"{elevation:.1f} m MSL",
                weightPct=round((elev_comp / raw_score) * 100, 1) if raw_score > 0 else 8.0,
                impactDirection="INCREASES_RISK" if elevation <= 55 else "MITIGATES_RISK",
                explanation="Low terrain elevation retains floodwaters during Brahmaputra backwater surges."
            ),
        ]

        feature_summary = [
            FloodInputFeatureSummaryItem(
                key="flood_next_day_prob",
                label="Next-Day Flood Inundation Probability",
                rawValue=prob_flood_next_day,
                unit="%",
                formattedValue=f"{prob_flood_next_day:.1%}",
                statusNote=f"Model: {flood_class}"
            ),
            FloodInputFeatureSummaryItem(
                key="rainfall_24h_mm",
                label="Rainfall (Last 24 Hours)",
                rawValue=rain24,
                unit="mm",
                formattedValue=f"{rain24:.1f} mm",
                statusNote=f"Alert: {rf_alert} (P={rf_high_prob:.1%})"
            ),
            FloodInputFeatureSummaryItem(
                key="cumulative_rainfall_72h_mm",
                label="Cumulative Rainfall (Last 72 Hours)",
                rawValue=rain3d,
                unit="mm",
                formattedValue=f"{rain3d:.1f} mm",
                statusNote="Heavy accumulation" if rain3d >= 150 else "Moderate accumulation"
            ),
            FloodInputFeatureSummaryItem(
                key="soil_saturation_pct",
                label="Soil Moisture Saturation",
                rawValue=soil_sat,
                unit="%",
                formattedValue=f"{soil_sat:.1f}%",
                statusNote="Critical waterlogging" if soil_sat >= 85 else "Elevated moisture"
            )
        ]

        recommended_actions = []
        if risk_category in ("CRITICAL", "HIGH"):
            recommended_actions.append(f"Deploy SDRF rescue boats to {input_data.villageName} low-lying wards.")
            recommended_actions.append("Issue Stage-3 community evacuation advisory for households within 1.5 km of embankment.")
            recommended_actions.append("Pre-position water purification units and food rations at nearest designated camp.")
        elif risk_category == "MODERATE":
            recommended_actions.append("Place village disaster management committee (VDMC) on standby.")
            recommended_actions.append("Inspect river embankment integrity every 6 hours.")
        else:
            recommended_actions.append("Continue standard automated hydro-meteorological gauge monitoring.")

        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S IST")

        return FloodPredictionResponse(
            id=f"PRED-FLD-PY-{int(datetime.now().timestamp())}",
            hazardType="FLOOD",
            districtName=input_data.districtName,
            villageName=input_data.villageName,
            riskScore=risk_score,
            riskCategory=risk_category,
            confidencePct=round(min(94.0, 72.0 + (risk_score * 0.2)), 1),
            modelSource=model_source_tag,
            predictedAt=now_str,
            featureContributions=feature_contributions,
            inputFeatureSummary=feature_summary,
            recommendedActions=recommended_actions,
            disclaimer=(
                "Hydrological hazard risk assessment generated by DisasterGuard Python ML microservice. "
                "Powered by Random Forest Flood Next-Day Forecasting Model trained on verified IMD flood inventory records."
            ),
            mlInferenceDetails={
                "rainfall_rf_model": "assam_rainfall_alert_model.joblib",
                "flood_model": "assam_flood_prediction_model.joblib",
                "prediction_target": "is_flood_active_next_day (24h horizon)",
                "flood_next_day_prob": prob_flood_next_day,
                "flood_class": flood_class,
                "rainfall_alert_class": rf_alert,
                "rainfall_alert_prob_high": rf_high_prob
            }
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Flood prediction failed: {str(e)}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Flood prediction failed: {str(e)}")
