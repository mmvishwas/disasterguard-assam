import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import health, rainfall, flood, landslide, optimization
from app.services.rainfall_model import rainfall_service
from app.services.flood_model import flood_service
from app.services.landslide_model import landslide_service

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("disasterguard.main")

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing DisasterGuard Scientific ML Microservice...")
    rain_meta = rainfall_service.get_metadata()
    flood_meta = flood_service.get_metadata()
    landslide_meta = landslide_service.get_metadata()
    logger.info(f"Rainfall RF Model Status: loaded={rain_meta.get('is_loaded')}, version={rain_meta.get('version')}")
    logger.info(f"Flood Ensemble Model Status: loaded={flood_meta.get('is_loaded')}, version={flood_meta.get('version')}")
    logger.info(f"Landslide Susceptibility Model Status: loaded={landslide_meta.get('is_loaded')}, version={landslide_meta.get('version')}")
    yield
    logger.info("Shutting down DisasterGuard ML Microservice...")

app = FastAPI(
    title=settings.app_name,
    version=settings.version,
    description="Python ML Microservice for Assam Disaster Early Warning and Relief Command Platform",
    lifespan=lifespan
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register routers
app.include_router(health.router)
app.include_router(rainfall.router)
app.include_router(flood.router)
app.include_router(landslide.router)
app.include_router(optimization.router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host=settings.host, port=settings.port, reload=True)
