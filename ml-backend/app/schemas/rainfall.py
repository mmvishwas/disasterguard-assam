from pydantic import BaseModel, Field
from typing import Optional, Dict, List

class RainfallAlertPredictionInput(BaseModel):
    temperature_2m_mean: float = Field(25.0, description="Mean temperature 2m (°C)")
    temperature_2m_max: float = Field(29.0, description="Max temperature 2m (°C)")
    temperature_2m_min: float = Field(22.0, description="Min temperature 2m (°C)")
    relative_humidity_2m_mean: float = Field(82.0, description="Mean relative humidity (%)")
    precipitation_sum: float = Field(..., ge=0.0, description="24h precipitation sum (mm)")
    wind_speed_10m_max: float = Field(12.0, ge=0.0, description="Max wind speed 10m (km/h)")
    wind_gusts_10m_max: float = Field(22.0, ge=0.0, description="Max wind gusts 10m (km/h)")
    surface_pressure_mean: float = Field(998.0, description="Mean surface pressure (hPa)")
    cloud_cover_mean: float = Field(65.0, ge=0.0, le=100.0, description="Mean cloud cover (%)")
    rainfall_3day_mm: float = Field(..., ge=0.0, description="Rainfall in past 3 days (mm)")
    rainfall_7day_mm: float = Field(..., ge=0.0, description="Rainfall in past 7 days (mm)")
    rainfall_14day_mm: float = Field(..., ge=0.0, description="Rainfall in past 14 days (mm)")
    rainy_days_7day: float = Field(..., ge=0.0, le=7.0, description="Number of rainy days in past 7 days")
    humidity_3day_avg: float = Field(..., ge=0.0, le=100.0, description="3-day average relative humidity (%)")

class RainfallAlertPredictionResponse(BaseModel):
    model_name: str
    model_version: str
    predicted_alert: str  # LOW, MODERATE, HIGH
    confidence_pct: float
    probabilities: Dict[str, float]
    threshold_applied: Optional[str] = None
    input_features_received: Dict[str, float]
    limitations: List[str]
    disclaimer: str
