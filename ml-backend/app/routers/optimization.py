from fastapi import APIRouter, HTTPException
from typing import Dict, Any
from app.schemas.optimization import (
    ResourceOptimizationRequest,
    ResourceOptimizationResponse
)
from app.services.resource_optimizer import resource_optimizer

router = APIRouter(prefix="/api/v1/optimize", tags=["Relief Resource Optimization Engine"])

@router.get("/health")
def get_optimization_health() -> Dict[str, Any]:
    """
    Health check and solver status for Google OR-Tools optimization engine.
    """
    from ortools.linear_solver import pywraplp
    import ortools

    scip_avail = pywraplp.Solver.CreateSolver("SCIP") is not None
    cbc_avail = pywraplp.Solver.CreateSolver("CBC") is not None
    glop_avail = pywraplp.Solver.CreateSolver("GLOP") is not None

    return {
        "status": "OK",
        "service": "Google OR-Tools Mathematical Optimization Engine",
        "version": ortools.__version__,
        "supported_backends": {
            "SCIP": scip_avail,
            "CBC": cbc_avail,
            "GLOP": glop_avail
        },
        "default_backend": resource_optimizer.default_backend,
        "is_operational": scip_avail or cbc_avail
    }

@router.post("/resources", response_model=ResourceOptimizationResponse)
def optimize_resources(request: ResourceOptimizationRequest):
    """
    Mixed-Integer Linear Programming (MILP) Resource Allocation Optimization.
    Distributes food, water, medical kits, shelters, rescue teams, and boats
    across affected villages while satisfying physical supply, transport, and shelter caps.
    """
    try:
        response = resource_optimizer.optimize(request)
        return response
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Mathematical optimization solver encountered an error: {str(e)}"
        )
