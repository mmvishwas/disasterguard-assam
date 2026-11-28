import os
import json
import logging
from typing import Dict, Any, Tuple
import joblib
import pandas as pd
import numpy as np

from app.config import RAINFALL_MODEL_PATH, RAINFALL_CONFIG_PATH

logger = logging.getLogger("disasterguard.rainfall_service")

class RainfallAlertModelService:
    def __init__(self):
        self.model = None
        self.config = {}
        self.is_loaded = False
        self.load_model()

    def load_model(self):
        try:
            if not os.path.exists(RAINFALL_MODEL_PATH) or not os.path.exists(RAINFALL_CONFIG_PATH):
                logger.warning("Rainfall alert model or config file not found at expected path.")
                return

            with open(RAINFALL_CONFIG_PATH, "r", encoding="utf-8") as f:
                self.config = json.load(f)

            # Load natively compatible model (original v1.6.1 preserved at assam_rainfall_alert_model_v1.6.1.joblib)
            self.model = joblib.load(RAINFALL_MODEL_PATH)

            self.is_loaded = True
            logger.info("Successfully loaded assam_rainfall_alert_model.joblib.")
        except Exception as e:
            logger.error(f"Error loading rainfall model: {e}", exc_info=True)
            self.is_loaded = False

    def get_metadata(self) -> Dict[str, Any]:
        return {
            "is_loaded": self.is_loaded,
            "model_name": self.config.get("model_name", "Random Forest Classifier"),
            "version": self.config.get("model_version", "1.0"),
            "features_count": len(self.config.get("features", [])),
            "classes": self.config.get("classes", ["LOW", "MODERATE", "HIGH"]),
            "evaluation": self.config.get("evaluation", {})
        }

    def predict(self, feature_dict: Dict[str, float]) -> Dict[str, Any]:
        """
        Executes inference against the 14-feature Random Forest model.
        Maps inputs to the exact column names expected by the model.
        """
        if not self.is_loaded or self.model is None:
            raise RuntimeError("Rainfall alert model is not loaded in memory.")

        expected_features = self.config.get("features", [])
        
        # Build 1-row DataFrame with exact feature names
        row_data = {}
        mapping = {
            "temperature_2m (°C)_mean": feature_dict.get("temperature_2m_mean", 25.0),
            "temperature_2m (°C)_max": feature_dict.get("temperature_2m_max", 29.0),
            "temperature_2m (°C)_min": feature_dict.get("temperature_2m_min", 22.0),
            "relative_humidity_2m (%)_mean": feature_dict.get("relative_humidity_2m_mean", 82.0),
            "precipitation (mm)_sum": feature_dict.get("precipitation_sum", 0.0),
            "wind_speed_10m (km/h)_max": feature_dict.get("wind_speed_10m_max", 12.0),
            "wind_gusts_10m (km/h)_max": feature_dict.get("wind_gusts_10m_max", 22.0),
            "surface_pressure (hPa)_mean": feature_dict.get("surface_pressure_mean", 998.0),
            "cloud_cover (%)_mean": feature_dict.get("cloud_cover_mean", 65.0),
            "rainfall_3day_mm": feature_dict.get("rainfall_3day_mm", 0.0),
            "rainfall_7day_mm": feature_dict.get("rainfall_7day_mm", 0.0),
            "rainfall_14day_mm": feature_dict.get("rainfall_14day_mm", 0.0),
            "rainy_days_7day": feature_dict.get("rainy_days_7day", 0.0),
            "humidity_3day_avg": feature_dict.get("humidity_3day_avg", 80.0)
        }

        for feat in expected_features:
            row_data[feat] = [mapping.get(feat, 0.0)]

        df_input = pd.DataFrame(row_data)

        # Execute prediction
        raw_pred = self.model.predict(df_input)[0]
        raw_probs = self.model.predict_proba(df_input)[0]
        
        prob_dict = {
            cls_name: round(float(p), 4) 
            for cls_name, p in zip(self.model.classes_, raw_probs)
        }

        # Apply high probability alert threshold if configured
        high_thresh = self.config.get("high_probability_threshold", 0.1)
        final_prediction = raw_pred
        threshold_applied = "Standard Argmax Probability"

        # If probability of HIGH exceeds high_thresh (0.10) in monsoon conditions, elevate
        high_prob = prob_dict.get("HIGH", 0.0)
        if high_prob >= high_thresh and raw_pred != "HIGH":
            final_prediction = "HIGH"
            threshold_applied = f"Elevated to HIGH: P(HIGH)={high_prob:.2%} >= threshold ({high_thresh:.0%})"

        confidence = round(float(prob_dict.get(final_prediction, max(raw_probs))) * 100, 2)

        return {
            "model_name": self.config.get("model_name", "Random Forest Classifier"),
            "model_version": self.config.get("model_version", "1.0"),
            "predicted_alert": final_prediction,
            "confidence_pct": confidence,
            "probabilities": prob_dict,
            "threshold_applied": threshold_applied,
            "input_features_received": {k: float(v[0]) for k, v in row_data.items()},
            "limitations": self.config.get("limitations", [
                "Atmospheric rainfall anomaly classifier, not a direct flood inundation model."
            ]),
            "disclaimer": (
                "Verified research model for experimental rainfall category forecasting. "
                "Official warnings must be confirmed by IMD/ASDMA."
            )
        }

rainfall_service = RainfallAlertModelService()
