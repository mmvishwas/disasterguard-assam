from pydantic import BaseModel, Field
from typing import Dict, Any

class HealthResponse(BaseModel):
    status: str = Field(..., example="OK")
    service: str = Field(..., example="DisasterGuard ML Microservice")
    version: str = Field(..., example="1.0.0")
    models: Dict[str, Any]
