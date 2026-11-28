from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

class LandslidePredictionInput(BaseModel):
    districtName: str = Field(..., example="Dima Hasao")
    villageName: str = Field(..., example="Haflong")
    slopeAngleDeg: float = Field(..., ge=0.0, le=90.0, example=34.0)
    rainfallIntensityMmHr: float = Field(..., ge=0.0, example=18.5)
    antecedentRainfall72hMm: float = Field(..., ge=0.0, example=145.0)
    soilMoisturePct: float = Field(..., ge=0.0, le=100.0, example=82.0)
    elevationM: Optional[float] = Field(None, example=680.0)
    landUseCategory: Optional[str] = Field(None, example="ROAD_RAIL_CUT_SLOPE")
    historicalSlideCount: Optional[int] = Field(None, ge=0, example=4)
    historicalSlideSummary: Optional[str] = Field(None)
    lat: Optional[float] = Field(None)
    lng: Optional[float] = Field(None)
    vegetationCoverPct: Optional[float] = Field(None, ge=0.0, le=100.0)
    lithologyClass: Optional[str] = Field(None, example="WEATHERED_SHALE")

class LandslidePredictionResponse(BaseModel):
    id: str
    hazardType: str = "LANDSLIDE"
    districtName: str
    villageName: str
    geographicalLocation: Optional[Dict[str, Any]] = None
    riskScore: int
    riskCategory: str  # CRITICAL, HIGH, MODERATE, LOW
    confidencePct: float
    modelSource: str = "EXTERNAL_FASTAPI_SCIKIT_STUB"
    predictedAt: str
    featureContributions: List[Dict[str, Any]]
    recommendedActions: List[str]
    disclaimer: str
    mlInferenceDetails: Optional[Dict[str, Any]] = None
