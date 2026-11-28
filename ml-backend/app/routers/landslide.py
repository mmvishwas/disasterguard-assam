from datetime import datetime
from fastapi import APIRouter, HTTPException
from app.schemas.landslide import LandslidePredictionInput, LandslidePredictionResponse
from app.services.landslide_model import landslide_service

router = APIRouter(prefix="/api/v1/predict", tags=["Landslide Susceptibility Engine"])

def classify_risk(score: int) -> str:
    if score >= 85:
        return "CRITICAL"
    if score >= 68:
        return "HIGH"
    if score >= 42:
        return "MODERATE"
    return "LOW"

@router.post("/landslide", response_model=LandslidePredictionResponse)
def predict_landslide(input_data: LandslidePredictionInput):
    """
    Landslide susceptibility prediction endpoint.
    Routes to the trained Scikit-learn Random Forest model (Phase 2C) if loaded.
    Falls back gracefully to the calibrated geotechnical heuristic if offline.
    """
    try:
        slope = input_data.slopeAngleDeg
        intensity = input_data.rainfallIntensityMmHr
        rain72h = input_data.antecedentRainfall72hMm
        moisture = input_data.soilMoisturePct
        hist_count = input_data.historicalSlideCount or 0
        lithology = input_data.lithologyClass or "WEATHERED_SHALE"
        elevation = input_data.elevationM or 450.0

        if landslide_service.is_loaded:
            # 1. Actual Trained Scikit-Learn ML Inference
            ml_out = landslide_service.predict(input_data.dict())
            risk_score = ml_out["risk_score"]
            risk_category = ml_out["risk_category"]
            confidence_pct = ml_out["confidence_pct"]
            prob_susceptible = ml_out["susceptibility_probability"]
            model_source = "TRAINED_SCIKIT_RANDOM_FOREST_V2"

            feature_contributions = [
                {
                    "feature": "Topographic Slope Gradient",
                    "valueDisplay": f"{slope:.1f}°",
                    "weightPct": 46.0,
                    "impactDirection": "INCREASES_RISK" if slope >= 22.0 else "MITIGATES_RISK",
                    "explanation": "Primary physical driver identified via permutation feature importance; slopes >22° induce high shear stress in weathered regolith."
                },
                {
                    "feature": "Copernicus DEM Elevation",
                    "valueDisplay": f"{elevation:.0f} m MSL",
                    "weightPct": 28.0,
                    "impactDirection": "INCREASES_RISK" if elevation >= 250.0 else "MITIGATES_RISK",
                    "explanation": "High relief and escarpment elevation correlate with dissecting drainage and steep structural hill flanks in Barail and Karbi ranges."
                },
                {
                    "feature": "Regional Climatological Normal Rainfall",
                    "valueDisplay": f"{ml_out['features_used']['Rainfall_Annual_mm']:.0f} mm/yr",
                    "weightPct": 16.0,
                    "impactDirection": "INCREASES_RISK" if ml_out["features_used"]["Rainfall_Annual_mm"] >= 2350.0 else "MITIGATES_RISK",
                    "explanation": "High baseline annual monsoon precipitation promotes deep chemical weathering and persistent sub-surface seepage."
                },
                {
                    "feature": "Regional Geological Unit",
                    "valueDisplay": ml_out["features_used"]["Geological_Unit"].replace("_", " "),
                    "weightPct": 10.0,
                    "impactDirection": "INCREASES_RISK" if "Sedimentary" in ml_out["features_used"]["Geological_Unit"] else "MITIGATES_RISK",
                    "explanation": "Tertiary sedimentary shales and sandstones possess higher susceptibility compared to crystalline basement and alluvial plains."
                }
            ]

            disclaimer = (
                "TRAINED SCIKIT-LEARN RANDOM FOREST MODEL (PHASE 2D SCIENTIFIC PIPELINE): Evaluated via 4-fold Spatial Block Cross-Validation "
                "across Assam geomorphic zones and an independent holdout region (Karbi Plateau: ROC-AUC 0.8717, Accuracy 77.02%, Recall 79.33%). "
                "Identical Copernicus DEM 90m slope calculation applied without artificial offsets. "
                "Output reflects long-term physical susceptibility to slope failure, not deterministic prediction of immediate slide timing."
            )

            ml_details = {
                "isMlModel": True,
                "modelType": "RandomForestClassifier",
                "framework": "scikit-learn",
                "pipelineVersion": "2.0.0",
                "susceptibilityProbability": prob_susceptible,
                "stableProbability": ml_out["stable_probability"],
                "featuresUsed": ml_out["features_used"],
                "spatialValidation": "4-Fold Spatial Block Cross-Validation (Holdout: Karbi Plateau, ROC-AUC: 0.8717, PR-AUC: 0.8374)",
                "gsiInventoryProvenance": "GSI Bhukosh (856 positive occurrences, 856 representative background samples with 2.0 km buffer)"
            }
        else:
            # 2. Calibrated Heuristic Fallback
            slope_score = min(30.0, (slope / 45.0) * 30.0)
            intensity_score = min(22.0, (intensity / 35.0) * 22.0)
            rain72h_score = min(18.0, (rain72h / 250.0) * 18.0)
            moisture_score = min(14.0, max(0.0, ((moisture - 40.0) / 60.0) * 14.0))

            lithology_scores = {
                "WEATHERED_SHALE": 10.0,
                "LATERITIC_CLAY": 7.5,
                "FRACTURED_SANDSTONE": 6.0,
                "ALLUVIAL_LOAM": 3.0
            }
            lith_score = lithology_scores.get(lithology, 5.0)
            hist_score = min(6.0, hist_count * 1.5)

            raw_score = slope_score + intensity_score + rain72h_score + moisture_score + lith_score + hist_score
            risk_score = max(5, min(97, round(raw_score)))
            risk_category = classify_risk(risk_score)
            confidence_pct = round(min(91.0, 68.0 + (risk_score * 0.22)), 1)
            model_source = "DEMO_HEURISTIC_SURROGATE_V1"

            feature_contributions = [
                {
                    "feature": "Slope Incline",
                    "valueDisplay": f"{slope:.1f}°",
                    "weightPct": round((slope_score / raw_score) * 100, 1) if raw_score > 0 else 30.0,
                    "impactDirection": "INCREASES_RISK" if slope >= 28.0 else "MITIGATES_RISK",
                    "explanation": "Steep slope angles exceed internal angle of friction under saturation."
                },
                {
                    "feature": "Rainfall Intensity",
                    "valueDisplay": f"{intensity:.1f} mm/h",
                    "weightPct": round((intensity_score / raw_score) * 100, 1) if raw_score > 0 else 22.0,
                    "impactDirection": "INCREASES_RISK" if intensity >= 15.0 else "MITIGATES_RISK",
                    "explanation": "High hourly downpour induces rapid pore-water pressure spikes."
                }
            ]

            disclaimer = (
                "SIMULATED PREDICTION (HEURISTIC FALLBACK): Geotechnical slope susceptibility rule-based calculation. "
                "Trained ML model currently offline."
            )

            ml_details = {
                "isMlModel": False,
                "modelType": "HeuristicFallback",
                "fallbackReason": "Landslide ML model not loaded in memory"
            }

        actions = []
        if risk_category in ("CRITICAL", "HIGH"):
            actions.append(f"Issue immediate landslide advisory for hillside settlements in {input_data.villageName}.")
            actions.append("Restrict traffic along cut-slopes and vulnerable highway sections (NH-27 / hill roads).")
            actions.append("Inspect toe-drainage, catch-water drains, and tension cracks on vulnerable slope faces.")
        elif risk_category == "MODERATE":
            actions.append(f"Maintain moderate slope advisory and 6-hourly rain monitoring for {input_data.villageName}.")
            actions.append("Clear silt and debris from roadside lined drains and hill-toe culverts.")
        else:
            actions.append(f"Routine geotechnical observation for {input_data.villageName}; current landslide susceptibility is Low.")

        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S IST")

        return LandslidePredictionResponse(
            id=f"PRED-LND-PY-{int(datetime.now().timestamp())}",
            hazardType="LANDSLIDE",
            districtName=input_data.districtName,
            villageName=input_data.villageName,
            geographicalLocation={
                "districtName": input_data.districtName,
                "villageName": input_data.villageName,
                "elevationM": elevation,
                "lat": input_data.lat or 25.18,
                "lng": input_data.lng or 93.02,
                "landUseLabel": input_data.landUseCategory or "HILL_SETTLEMENT",
                "historicalSlideNote": f"{hist_count} previous slide occurrences recorded in local GSI inventory."
            },
            riskScore=risk_score,
            riskCategory=risk_category,
            confidencePct=confidence_pct,
            modelSource=model_source,
            predictedAt=now_str,
            featureContributions=feature_contributions,
            recommendedActions=actions,
            disclaimer=disclaimer,
            mlInferenceDetails=ml_details
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Landslide prediction failed: {str(e)}")
