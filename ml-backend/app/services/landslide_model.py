import os
import json
import logging
from typing import Dict, Any, List
import joblib
import pandas as pd
import numpy as np

from app.config import LANDSLIDE_MODEL_PATH, LANDSLIDE_CONFIG_PATH

logger = logging.getLogger("disasterguard.landslide_service")

DISTRICT_RAINFALL_NORMALS = {
    "dima hasao": 2950.0,
    "cachar": 2950.0,
    "karimganj": 2950.0,
    "hailakandi": 2950.0,
    "karbi anglong": 2350.0,
    "west karbi anglong": 2350.0,
    "kamrup metropolitan": 1950.0,
    "kamrup": 1950.0,
    "baksa": 2550.0,
    "chirang": 2550.0,
    "kokrajhar": 2550.0,
    "udalguri": 2550.0,
    "sonitpur": 2550.0,
    "lakhimpur": 2850.0,
    "dhemaji": 2850.0,
    "tinsukia": 2750.0,
    "dibrugarh": 2750.0
}

def map_geological_unit(district: str, elevation: float, lithology_class: str = "", land_use: str = "") -> str:
    combined = f"{district or ''} {lithology_class or ''} {land_use or ''}".upper()
    
    # Precambrian crystalline complex (Karbi plateau & Shillong plateau flank granite/gneiss)
    if any(k in combined for k in ["KARBI", "GRANITE", "GNEISS", "CRYSTALLINE", "SHIELD"]):
        return "Precambrian_Crystalline_Complex"
    
    # Tertiary sedimentary dissected (Barail & Surma shale, sandstone, steep structural ridges)
    if elevation >= 280.0 or any(k in combined for k in ["DIMA", "HASAO", "CACHAR", "HAFLONG", "SHALE", "SANDSTONE", "BARAIL", "SURMA"]):
        return "Tertiary_Sedimentary_Dissected"
    
    # Quaternary alluvial regolith (valley floor, Brahmaputra plain & terrace colluvium)
    return "Quaternary_Alluvial_Regolith"

class LandslideSusceptibilityModelService:
    def __init__(self):
        self.model = None
        self.config = {}
        self.is_loaded = False
        self.load_model()

    def load_model(self):
        try:
            if not os.path.exists(LANDSLIDE_MODEL_PATH) or not os.path.exists(LANDSLIDE_CONFIG_PATH):
                logger.warning("Landslide susceptibility model or config file not found at expected path.")
                return

            with open(LANDSLIDE_CONFIG_PATH, "r", encoding="utf-8") as f:
                self.config = json.load(f)

            self.model = joblib.load(LANDSLIDE_MODEL_PATH)
            self.is_loaded = True
            logger.info("Successfully loaded assam_landslide_susceptibility_model.joblib.")
        except Exception as e:
            logger.error(f"Error loading landslide model: {e}", exc_info=True)
            self.is_loaded = False

    def get_metadata(self) -> Dict[str, Any]:
        if not self.is_loaded:
            return {"status": "NOT_LOADED", "is_loaded": False}
        return {
            "status": "LOADED",
            "is_loaded": self.is_loaded,
            "model_name": self.config.get("model_name", "Assam Landslide Susceptibility Classifier"),
            "version": self.config.get("version", "1.0.0"),
            "model_type": self.config.get("model_type", "Random_Forest"),
            "target": self.config.get("target_variable", "is_landslide_susceptible"),
            "validation_strategy": self.config.get("validation_strategy", {}),
            "holdout_evaluation": self.config.get("holdout_evaluation_metrics", {}),
            "spatial_cv": self.config.get("spatial_cross_validation_metrics", {})
        }

    def predict(self, input_dict: Dict[str, Any]) -> Dict[str, Any]:
        """
        Executes actual Scikit-learn Pipeline inference for geotechnical landslide susceptibility.
        Uses physical terrain features: Elevation_m, Slope_Deg, Rainfall_Annual_mm, Material_Type.
        Excludes geographic coordinates to guarantee out-of-region generalization.
        """
        if not self.is_loaded or self.model is None:
            raise RuntimeError("Landslide susceptibility model is not loaded in memory.")

        slope = float(input_dict.get("slopeAngleDeg", 25.0))
        elevation = input_dict.get("elevationM")
        district = str(input_dict.get("districtName", "")).lower()
        
        # Estimate elevation if not provided
        if elevation is None or elevation <= 0:
            elevation = 550.0 if "dima" in district or "karbi" in district else 150.0
        else:
            elevation = float(elevation)

        # Estimate regional annual rainfall normal
        annual_rainfall = DISTRICT_RAINFALL_NORMALS.get(district, 2450.0)

        # Map lithology, district & land use to broad regional geological unit
        geological_unit = map_geological_unit(
            district,
            elevation,
            input_dict.get("lithologyClass", ""),
            input_dict.get("landUseCategory", "")
        )

        # Construct dataframe matching model preprocessing pipeline
        df_input = pd.DataFrame([{
            "Elevation_m": elevation,
            "Slope_Deg": slope,
            "Rainfall_Annual_mm": annual_rainfall,
            "Geological_Unit": geological_unit
        }])

        probs = self.model.predict_proba(df_input)[0]
        prob_susceptible = float(probs[1]) if len(probs) > 1 else float(probs[0])
        prob_stable = float(probs[0]) if len(probs) > 1 else float(1.0 - prob_susceptible)

        # Dynamic risk score (0-100)
        risk_score = max(5, min(98, round(prob_susceptible * 100)))
        
        if risk_score >= 85:
            risk_category = "CRITICAL"
        elif risk_score >= 68:
            risk_category = "HIGH"
        elif risk_score >= 42:
            risk_category = "MODERATE"
        else:
            risk_category = "LOW"

        confidence_pct = round(max(prob_susceptible, prob_stable) * 100, 1)

        return {
            "risk_score": risk_score,
            "risk_category": risk_category,
            "confidence_pct": confidence_pct,
            "susceptibility_probability": round(prob_susceptible, 4),
            "stable_probability": round(prob_stable, 4),
            "features_used": {
                "Elevation_m": elevation,
                "Slope_Deg": slope,
                "Rainfall_Annual_mm": annual_rainfall,
                "Geological_Unit": geological_unit
            }
        }

landslide_service = LandslideSusceptibilityModelService()
