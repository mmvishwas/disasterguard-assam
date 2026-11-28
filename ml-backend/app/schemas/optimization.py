from typing import List, Dict, Optional, Any
from pydantic import BaseModel, Field

class VillageDemandInput(BaseModel):
    villageId: str = Field(..., example="VIL-MAJ-01")
    villageName: str = Field(..., example="Majuli Kamalabari")
    districtName: str = Field(..., example="Majuli")
    population: int = Field(..., ge=0, example=4850)
    vulnerablePopulation: int = Field(..., ge=0, example=1240)
    priorityScore: float = Field(..., ge=0.0, le=100.0, example=88.5)
    demands: Dict[str, int] = Field(..., example={
        "FOOD_RATIONS": 450,
        "DRINKING_WATER": 45,
        "MEDICINES": 25,
        "SHELTER_KITS": 180,
        "RESCUE_TEAMS": 3,
        "VEHICLES_BOATS": 4
    })
    isAccessible: bool = Field(True, example=True)
    isWaterlogged: bool = Field(False, example=False)
    elevationM: Optional[float] = Field(None, example=45.0)
    lat: Optional[float] = Field(None, example=26.95)
    lng: Optional[float] = Field(None, example=94.18)
    mlFloodRiskScore: Optional[float] = Field(None, ge=0.0, le=100.0)
    mlLandslideRiskScore: Optional[float] = Field(None, ge=0.0, le=100.0)

class ReliefCentreSupplyInput(BaseModel):
    centreId: str = Field(..., example="RC-MAJ-01")
    centreName: str = Field(..., example="Majuli Sub-Divisional Staging Camp")
    districtName: str = Field(..., example="Majuli")
    availableStocks: Dict[str, int] = Field(..., example={
        "FOOD_RATIONS": 2500,
        "DRINKING_WATER": 350,
        "MEDICINES": 180,
        "SHELTER_KITS": 650,
        "RESCUE_TEAMS": 12,
        "VEHICLES_BOATS": 16
    })
    shelterCapacity: int = Field(1200, ge=0, example=1200)
    currentOccupancy: int = Field(450, ge=0, example=450)
    availableVehicles: int = Field(20, ge=0, example=20)
    lat: Optional[float] = Field(None, example=26.96)
    lng: Optional[float] = Field(None, example=94.20)

class DistanceMatrixItem(BaseModel):
    centreId: str = Field(..., example="RC-MAJ-01")
    villageId: str = Field(..., example="VIL-MAJ-01")
    distanceKm: float = Field(..., ge=0.0, example=6.4)
    estimatedTransitMins: Optional[int] = Field(None, ge=0, example=18)

class OptimizationParameters(BaseModel):
    solverTimeoutSeconds: float = Field(10.0, ge=0.5, le=60.0)
    solverBackend: str = Field("SCIP", example="SCIP")
    enforceFairness: bool = Field(True, example=True)
    allowPartialAllocations: bool = Field(True, example=True)
    minPriorityThreshold: float = Field(0.0, ge=0.0, le=100.0)

class ResourceOptimizationRequest(BaseModel):
    villages: List[VillageDemandInput]
    reliefCentres: List[ReliefCentreSupplyInput]
    distanceMatrix: Optional[List[DistanceMatrixItem]] = None
    parameters: Optional[OptimizationParameters] = None

class AllocationRecommendation(BaseModel):
    id: str
    centreId: str
    centreName: str
    villageId: str
    villageName: str
    districtName: str
    category: str
    resourceName: str
    unit: str
    allocatedQuantity: int
    demandedQuantity: int
    priorityScore: float
    distanceKm: float
    estimatedTransitMins: int
    limitingConstraint: str
    rationale: str

class UnmetDemandReport(BaseModel):
    villageId: str
    villageName: str
    districtName: str
    category: str
    demandedQuantity: int
    allocatedQuantity: int
    shortageQuantity: int
    satisfactionPct: float
    priorityScore: float
    urgencyLevel: str

class ReliefCentreSummary(BaseModel):
    centreId: str
    centreName: str
    districtName: str
    initialStocks: Dict[str, int]
    dispatchedStocks: Dict[str, int]
    remainingStocks: Dict[str, int]
    shelterCapacity: int
    shelterOccupancyBefore: int
    shelterOccupancyAfter: int
    spareShelterCapacityRemaining: int
    vehicleSortiesUsed: float
    vehicleCapacity: int

class ShortageAlertItem(BaseModel):
    category: str
    totalDemand: int
    totalAvailable: int
    totalAllocated: int
    deficitQuantity: int
    severity: str
    recommendation: str

class ResourceOptimizationResponse(BaseModel):
    status: str  # OPTIMAL, FEASIBLE, INFEASIBLE, TIMEOUT, ERROR
    isOptimal: bool
    solverStatus: str
    algorithm: str
    solverExecutionTimeMs: float
    objectiveValue: float
    totalDemandUnits: int
    totalAllocatedUnits: int
    totalShortageUnits: int
    overallSatisfactionPct: float
    priorityWeightedSatisfactionPct: float
    totalTransitDistanceKm: float
    allocations: List[AllocationRecommendation]
    unmetDemands: List[UnmetDemandReport]
    centreSummaries: List[ReliefCentreSummary]
    shortageAlerts: List[ShortageAlertItem]
    solverDetails: Dict[str, Any]
    disclaimer: str
    dataProvenance: str
