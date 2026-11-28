import os
from pathlib import Path
from pydantic import BaseModel

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_ASSETS_DIR = BASE_DIR / "model_assets"

RAINFALL_MODEL_PATH = MODEL_ASSETS_DIR / "assam_rainfall_alert_model.joblib"
RAINFALL_CONFIG_PATH = MODEL_ASSETS_DIR / "assam_rainfall_alert_config.json"

FLOOD_MODEL_PATH = MODEL_ASSETS_DIR / "assam_flood_prediction_model.joblib"
FLOOD_CONFIG_PATH = MODEL_ASSETS_DIR / "assam_flood_config.json"

LANDSLIDE_MODEL_PATH = MODEL_ASSETS_DIR / "assam_landslide_susceptibility_model.joblib"
LANDSLIDE_CONFIG_PATH = MODEL_ASSETS_DIR / "assam_landslide_config.json"

class Settings(BaseModel):
    app_name: str = "DisasterGuard ML Microservice"
    version: str = "1.0.0"
    host: str = os.getenv("ML_HOST", "0.0.0.0")
    port: int = int(os.getenv("ML_PORT", "8000"))
    environment: str = os.getenv("ENVIRONMENT", "development")
    cors_origins: list[str] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "*"
    ]

settings = Settings()
