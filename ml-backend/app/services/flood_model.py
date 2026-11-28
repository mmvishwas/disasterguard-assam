import os
import json
import logging
from typing import Dict, Any, List
import joblib
import pandas as pd
import numpy as np

from app.config import FLOOD_MODEL_PATH, FLOOD_CONFIG_PATH

logger = logging.getLogger("disasterguard.flood_service")

class FloodPredictionModelService:
    def __init__(self):
        self.model = None
        self.config = {}
        self.is_loaded = False
        self.load_model()

    def load_model(self):
        try:
            if not os.path.exists(FLOOD_MODEL_PATH) or not os.path.exists(FLOOD_CONFIG_PATH):
                logger.warning("Flood prediction model or config file not found at expected path.")
                return

            with open(FLOOD_CONFIG_PATH, "r", encoding="utf-8") as f:
                self.config = json.load(f)

            self.model = joblib.load(FLOOD_MODEL_PATH)
            self.is_loaded = True
            logger.info("Successfully loaded assam_flood_prediction_model.joblib.")
        except Exception as e:
            logger.error(f"Error loading flood model: {e}", exc_info=True)
            self.is_loaded = False

    def get_metadata(self) -> Dict[str, Any]:
        return {
            "is_loaded": self.is_loaded,
            "model_name": self.config.get("model_name", "Random Forest Classifier (Flood Next-Day Forecasting)"),
            "version": self.config.get("model_version", "1.0"),
            "features_count": len(self.config.get("features", [])),
            "classes": self.config.get("classes", ["NO_FLOOD", "FLOOD_ACTIVE"]),
            "default_threshold": self.config.get("default_threshold", 0.7967),
            "evaluation": self.config.get("evaluation_2023_test", {})
        }

    def predict(self, feature_dict: Dict[str, float]) -> Dict[str, Any]:
        """
        Executes flood occurrence inference for next-day (t+1) early warning.
        Expects 14 meteorological features.
        """
        if not self.is_loaded or self.model is None:
            raise RuntimeError("Flood prediction model is not loaded in memory.")

        expected_features = self.config.get("features", [])

        # Default mapping
        mapping = {
            "temperature_2m (°C)_mean": feature_dict.get("temperature_2m_mean", 26.5),
            "temperature_2m (°C)_max": feature_dict.get("temperature_2m_max", 30.0),
            "temperature_2m (°C)_min": feature_dict.get("temperature_2m_min", 23.5),
            "relative_humidity_2m (%)_mean": feature_dict.get("relative_humidity_2m_mean", 85.0),
            "precipitation (mm)_sum": feature_dict.get("precipitation_sum", 0.0),
            "wind_speed_10m (km/h)_max": feature_dict.get("wind_speed_10m_max", 14.0),
            "wind_gusts_10m (km/h)_max": feature_dict.get("wind_gusts_10m_max", 24.0),
            "surface_pressure (hPa)_mean": feature_dict.get("surface_pressure_mean", 997.0),
            "cloud_cover (%)_mean": feature_dict.get("cloud_cover_mean", 75.0),
            "rainfall_3day_mm": feature_dict.get("rainfall_3day_mm", 0.0),
            "rainfall_7day_mm": feature_dict.get("rainfall_7day_mm", 0.0),
            "rainfall_14day_mm": feature_dict.get("rainfall_14day_mm", 0.0),
            "rainy_days_7day": feature_dict.get("rainy_days_7day", 0.0),
            "humidity_3day_avg": feature_dict.get("humidity_3day_avg", 84.0)
        }

        row_data = {feat: [mapping.get(feat, 0.0)] for feat in expected_features}
        df_input = pd.DataFrame(row_data)

        # Predict probabilities
        probs = self.model.predict_proba(df_input)[0]
        prob_flood = float(probs[1]) if len(probs) > 1 else float(probs[0])
        prob_no_flood = float(probs[0]) if len(probs) > 1 else float(1.0 - prob_flood)

        threshold = self.config.get("default_threshold", 0.5)
        predicted_class = "FLOOD_ACTIVE" if prob_flood >= threshold else "NO_FLOOD"

        return {
            "model_name": self.config.get("model_name"),
            "model_version": self.config.get("model_version"),
            "prediction_target": self.config.get("prediction_target"),
            "prediction_horizon": self.config.get("prediction_horizon"),
            "predicted_class": predicted_class,
            "flood_probability": round(prob_flood, 4),
            "no_flood_probability": round(prob_no_flood, 4),
            "threshold_applied": threshold
        }

flood_service = FloodPredictionModelService()
