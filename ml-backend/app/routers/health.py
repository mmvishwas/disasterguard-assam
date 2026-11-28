from fastapi import APIRouter
from app.config import settings
from app.schemas.health import HealthResponse
from app.services.rainfall_model import rainfall_service
from app.services.flood_model import flood_service
from app.services.landslide_model import landslide_service

router = APIRouter(tags=["Health & Status"])

@router.get("/health", response_model=HealthResponse)
@router.get("/api/v1/health", response_model=HealthResponse)
def get_health():
    return HealthResponse(
        status="OK",
        service=settings.app_name,
        version=settings.version,
        models={
            "rainfall_alert_rf": rainfall_service.get_metadata(),
            "flood_inundation_model": flood_service.get_metadata() if flood_service.is_loaded else {"status": "NOT_LOADED"},
            "landslide_susceptibility_model": landslide_service.get_metadata() if landslide_service.is_loaded else {"status": "NOT_LOADED"}
        }
    )
