from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

class FloodPredictionInput(BaseModel):
    districtName: str = Field(..., example="Kamrup Metropolitan")
    villageName: str = Field(..., example="Guwahati")
    rainfall24hMm: float = Field(..., ge=0.0, example=85.5)
    cumulativeRainfall72hMm: float = Field(..., ge=0.0, example=190.0)
    rainfall7dMm: Optional[float] = Field(None, ge=0.0, example=310.0)
    riverLevelM: Optional[float] = Field(None, example=49.2)
    dangerLevelM: Optional[float] = Field(None, example=49.68)
    soilSaturationPct: float = Field(..., ge=0.0, le=100.0, example=78.0)
    elevationM: Optional[float] = Field(50.0, example=55.0)
    distanceToEmbankmentKm: Optional[float] = Field(1.5, ge=0.0, example=1.2)
    populationDensityPerSqKm: Optional[float] = Field(None, example=850.0)

class FeatureContribution(BaseModel):
    feature: str
    valueDisplay: str
    weightPct: float
    normalizedScore: Optional[float] = None
    impactDirection: str
    explanation: str

class FloodInputFeatureSummaryItem(BaseModel):
    key: str
    label: str
    rawValue: Any
    unit: str
    formattedValue: str
    statusNote: str

class FloodPredictionResponse(BaseModel):
    id: str
    hazardType: str = "FLOOD"
    districtName: str
    villageName: str
    riskScore: int
    riskCategory: str  # CRITICAL, HIGH, MODERATE, LOW
    confidencePct: float
    modelSource: str = "EXTERNAL_FASTAPI_SCIKIT_STUB"
    predictedAt: str
    featureContributions: List[FeatureContribution]
    inputFeatureSummary: List[FloodInputFeatureSummaryItem]
    recommendedActions: List[str]
    disclaimer: str
    mlInferenceDetails: Optional[Dict[str, Any]] = None
