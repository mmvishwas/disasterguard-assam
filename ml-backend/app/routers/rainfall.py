from fastapi import APIRouter, HTTPException
from app.schemas.rainfall import RainfallAlertPredictionInput, RainfallAlertPredictionResponse
from app.services.rainfall_model import rainfall_service

router = APIRouter(prefix="/api/v1/predict", tags=["Rainfall Alert ML Model"])

@router.post("/rainfall-alert", response_model=RainfallAlertPredictionResponse)
def predict_rainfall_alert(payload: RainfallAlertPredictionInput):
    try:
        input_dict = payload.model_dump()
        result = rainfall_service.predict(input_dict)
        return RainfallAlertPredictionResponse(**result)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Inference execution failed: {str(e)}")
