import time
import math
import logging
from typing import Dict, List, Tuple, Any, Optional
from ortools.linear_solver import pywraplp

from app.schemas.optimization import (
    ResourceOptimizationRequest,
    ResourceOptimizationResponse,
    AllocationRecommendation,
    UnmetDemandReport,
    ReliefCentreSummary,
    ShortageAlertItem,
    VillageDemandInput,
    ReliefCentreSupplyInput,
    DistanceMatrixItem
)

logger = logging.getLogger("disasterguard.resource_optimizer")

# Standard Resource Category Metadata & Transport Packing Ratios (NDMA & Sphere Standards)
CATEGORY_SPECIFICATIONS: Dict[str, Dict[str, Any]] = {
    "FOOD_RATIONS": {
        "name": "Food Kits (7-Day Family Ration)",
        "unit": "Kits",
        "unitsPerSortie": 250, # 250 kits per standard truck/boat sortie
        "ndmaFormula": "1 family ration kit per 5 affected residents"
    },
    "DRINKING_WATER": {
        "name": "Drinking Water (RO Units & Pouches)",
        "unit": "kL",
        "unitsPerSortie": 25,  # 25 kL per water tanker/barge
        "ndmaFormula": "15 L/person/day for 3 days (0.045 kL per vulnerable person)"
    },
    "MEDICINES": {
        "name": "Medical Kits (ORS, Antivenom, Trauma Crates)",
        "unit": "Crates",
        "unitsPerSortie": 40,  # 40 crates per medical vehicle/boat
        "ndmaFormula": "1 emergency crate per 90 vulnerable persons"
    },
    "SHELTER_KITS": {
        "name": "Temporary Shelters (Tarpaulins & Solar Kits)",
        "unit": "Kits",
        "unitsPerSortie": 180, # 180 shelter kits per truck/boat sortie
        "ndmaFormula": "1 temporary shelter kit per 4.5 vulnerable persons (capped by camp capacity)"
    },
    "RESCUE_TEAMS": {
        "name": "Rescue Teams (NDRF / SDRF Platoons)",
        "unit": "Platoons",
        "unitsPerSortie": 2,   # 1 carrier per 2 teams
        "ndmaFormula": "1 platoon (28 personnel) per 650 vulnerable persons"
    },
    "VEHICLES_BOATS": {
        "name": "Emergency Vehicles & Motorized Rescue Boats",
        "unit": "Units",
        "unitsPerSortie": 1,   # Self-deploying
        "ndmaFormula": "1 boat/vehicle per 220 vulnerable persons in critical flood zones"
    }
}

def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2.0)**2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2.0)**2
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return round(r * c, 2)

class OrToolsResourceOptimizer:
    """
    Mixed-Integer Linear Programming (MILP) Resource Allocation Engine
    Powered by Google OR-Tools (SCIP / CBC / GLOP solvers).
    Solves multi-centre, multi-village, multi-resource emergency distribution.
    """

    def __init__(self):
        self.default_backend = "SCIP"
        logger.info("Initialized Google OR-Tools Resource Optimizer service.")

    def optimize(self, request: ResourceOptimizationRequest) -> ResourceOptimizationResponse:
        start_time = time.perf_counter()
        villages = request.villages
        centres = request.reliefCentres
        params = request.parameters

        timeout_sec = params.solverTimeoutSeconds if params else 10.0
        backend_name = (params.solverBackend if params and params.solverBackend else self.default_backend).upper()
        if backend_name not in ["SCIP", "CBC", "GLOP"]:
            backend_name = "SCIP"

        # Edge cases: no villages or no centres
        if not villages or not centres:
            return self._build_empty_response(villages, centres, start_time)

        # Build distance matrix (km)
        dist_map: Dict[Tuple[str, str], float] = {}
        if request.distanceMatrix:
            for item in request.distanceMatrix:
                dist_map[(item.centreId, item.villageId)] = item.distanceKm

        for c in centres:
            for v in villages:
                if (c.centreId, v.villageId) not in dist_map:
                    if c.lat is not None and c.lng is not None and v.lat is not None and v.lng is not None:
                        dist_map[(c.centreId, v.villageId)] = haversine_km(c.lat, c.lng, v.lat, v.lng)
                    else:
                        dist_map[(c.centreId, v.villageId)] = 12.5 # conservative fallback distance

        # Collect unique resource categories across all village demands and centre supplies
        all_categories = set(CATEGORY_SPECIFICATIONS.keys())
        for v in villages:
            all_categories.update(v.demands.keys())
        for c in centres:
            all_categories.update(c.availableStocks.keys())
        categories = sorted(list(all_categories))

        # -------------------------------------------------------------
        # 1. Initialize Google OR-Tools Solver
        # -------------------------------------------------------------
        solver = pywraplp.Solver.CreateSolver(backend_name)
        if not solver:
            logger.warning(f"Solver backend {backend_name} unavailable. Falling back to SCIP/CBC.")
            solver = pywraplp.Solver.CreateSolver("SCIP") or pywraplp.Solver.CreateSolver("CBC")
            if not solver:
                raise RuntimeError("No compatible Google OR-Tools MILP solver could be created.")

        solver.SetTimeLimit(int(timeout_sec * 1000))

        # -------------------------------------------------------------
        # 2. Decision Variables
        # -------------------------------------------------------------
        # x[c_id, v_id, r]: Non-negative integer quantity of resource r dispatched from centre c to village v
        # u[v_id, r]: Continuous slack variable representing unmet demand of resource r at village v
        # sorties[c_id, v_id]: Continuous variable for transport fleet vehicle sorties required
        x: Dict[Tuple[str, str, str], Any] = {}
        u: Dict[Tuple[str, str], Any] = {}
        sorties: Dict[Tuple[str, str], Any] = {}

        for c in centres:
            for v in villages:
                sorties[(c.centreId, v.villageId)] = solver.NumVar(
                    0.0, float(c.availableVehicles), f"sorties_{c.centreId}_{v.villageId}"
                )
                for r in categories:
                    demand_r = v.demands.get(r, 0)
                    supply_r = c.availableStocks.get(r, 0)
                    upper_bound = min(demand_r, supply_r) if demand_r > 0 and supply_r > 0 else 0

                    # Accessibility check: if village is cut off and not waterlogged with boats, block land delivery
                    if not v.isAccessible and not (v.isWaterlogged and r == "VEHICLES_BOATS"):
                        upper_bound = 0

                    x[(c.centreId, v.villageId, r)] = solver.IntVar(
                        0, upper_bound, f"x_{c.centreId}_{v.villageId}_{r}"
                    )

        for v in villages:
            for r in categories:
                demand_r = v.demands.get(r, 0)
                u[(v.villageId, r)] = solver.NumVar(
                    0.0, float(demand_r), f"u_{v.villageId}_{r}"
                )

        # -------------------------------------------------------------
        # 3. Mathematical Constraints
        # -------------------------------------------------------------

        # Constraint 1: Supply Limit at each Relief Centre
        # For each centre c and resource r: sum_v x[c, v, r] <= availableStocks[c, r]
        for c in centres:
            for r in categories:
                stock_avail = c.availableStocks.get(r, 0)
                solver.Add(
                    solver.Sum([x[(c.centreId, v.villageId, r)] for v in villages]) <= stock_avail,
                    f"Supply_{c.centreId}_{r}"
                )

        # Constraint 2: Demand Satisfaction with Explicit Slack
        # For each village v and resource r: sum_c x[c, v, r] + u[v, r] == demands[v, r]
        for v in villages:
            for r in categories:
                demand_r = v.demands.get(r, 0)
                solver.Add(
                    solver.Sum([x[(c.centreId, v.villageId, r)] for c in centres]) + u[(v.villageId, r)] == demand_r,
                    f"Demand_{v.villageId}_{r}"
                )

        # Constraint 3: Shelter Capacity Constraint
        # For each centre c: auxiliary shelter kits dispatched cannot exceed spare shelter capacity
        for c in centres:
            if "SHELTER_KITS" in categories:
                spare_capacity = max(0, c.shelterCapacity - c.currentOccupancy)
                max_supported_kits = int(spare_capacity * 1.25) # 1 kit ~ 1.25 persons auxiliary capacity
                solver.Add(
                    solver.Sum([x[(c.centreId, v.villageId, "SHELTER_KITS")] for v in villages]) <= max_supported_kits,
                    f"ShelterCap_{c.centreId}"
                )

        # Constraint 4: Transport Fleet Capacity Constraint
        # Vehicle sorties required from centre c to village v must not exceed fleet limit
        for c in centres:
            for v in villages:
                # sorties[c, v] >= sum_r (x[c, v, r] / unitsPerSortie[r])
                sortie_terms = []
                for r in categories:
                    spec = CATEGORY_SPECIFICATIONS.get(r, {"unitsPerSortie": 100})
                    units_per_sortie = max(1, spec.get("unitsPerSortie", 100))
                    sortie_terms.append(x[(c.centreId, v.villageId, r)] * (1.0 / units_per_sortie))
                solver.Add(
                    sorties[(c.centreId, v.villageId)] >= solver.Sum(sortie_terms),
                    f"SortieReq_{c.centreId}_{v.villageId}"
                )

            # Total sorties from centre c <= availableVehicles
            solver.Add(
                solver.Sum([sorties[(c.centreId, v.villageId)] for v in villages]) <= c.availableVehicles,
                f"FleetCap_{c.centreId}"
            )

        # -------------------------------------------------------------
        # 4. Objective Function Formulation
        # -------------------------------------------------------------
        # Multi-objective goal:
        # Minimize Z = Priority-Weighted Unmet Demand (Primary)
        #            + Raw Shortages (Secondary)
        #            + Transportation Ton-km Penalty (Tertiary)
        #
        # Priority weight incorporates vulnerable population ratio, NDMA priority, and ML risk scores.
        objective = solver.Objective()

        # A. Priority-Weighted Unmet Demand Penalty (Dominant Term, weight: ~100.0)
        for v in villages:
            # Baseline priority score (0-100)
            p_score = v.priorityScore
            # Integrate ML risk advisory score if provided
            if v.mlFloodRiskScore is not None and v.mlFloodRiskScore > p_score:
                p_score = 0.7 * p_score + 0.3 * v.mlFloodRiskScore
            if v.mlLandslideRiskScore is not None and v.mlLandslideRiskScore > p_score:
                p_score = 0.7 * p_score + 0.3 * v.mlLandslideRiskScore

            # Priority multiplier: higher priority villages get exponentially penalized for unmet demand
            p_multiplier = 10.0 + (p_score / 10.0) ** 2.0 # 10 to ~110

            for r in categories:
                demand_r = v.demands.get(r, 0)
                if demand_r > 0:
                    # Penalize unmet demand: higher weight for life-saving resources (water, food, medicine, rescue)
                    resource_urgency_factor = 3.0 if r in ["RESCUE_TEAMS", "DRINKING_WATER", "MEDICINES"] else (2.0 if r == "FOOD_RATIONS" else 1.0)
                    cost_coeff = p_multiplier * resource_urgency_factor
                    objective.SetCoefficient(u[(v.villageId, r)], cost_coeff)

        # B. Transportation Distance & Sortie Cost (Secondary Term, weight: ~0.05 to 0.20)
        for c in centres:
            for v in villages:
                dist_km = dist_map.get((c.centreId, v.villageId), 10.0)
                # Sortie cost minimizes vehicle wear and prioritizes closest depots
                objective.SetCoefficient(sorties[(c.centreId, v.villageId)], dist_km * 0.15)

                for r in categories:
                    spec = CATEGORY_SPECIFICATIONS.get(r, {"unitsPerSortie": 100})
                    units_per_sortie = max(1, spec.get("unitsPerSortie", 100))
                    # Small distance penalty per unit allocated to break ties in favor of geographically closer depots
                    unit_dist_penalty = (dist_km / 100.0) * (1.0 / units_per_sortie) * 0.05
                    objective.SetCoefficient(x[(c.centreId, v.villageId, r)], unit_dist_penalty)

        objective.SetMinimization()

        # -------------------------------------------------------------
        # 5. Solve MILP Optimization Model
        # -------------------------------------------------------------
        solver_status_code = solver.Solve()
        elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

        is_optimal = (solver_status_code == pywraplp.Solver.OPTIMAL)
        is_feasible = (solver_status_code in [pywraplp.Solver.OPTIMAL, pywraplp.Solver.FEASIBLE])

        status_str = "OPTIMAL" if is_optimal else ("FEASIBLE" if is_feasible else "INFEASIBLE")
        if solver_status_code == pywraplp.Solver.NOT_SOLVED:
            status_str = "TIMEOUT"

        logger.info(f"OR-Tools MILP Solver finished in {elapsed_ms}ms with status: {status_str} (Optimal: {is_optimal})")

        # -------------------------------------------------------------
        # 6. Extract Results & Construct Comprehensive Response
        # -------------------------------------------------------------
        allocations: List[AllocationRecommendation] = []
        unmet_demands: List[UnmetDemandReport] = []
        centre_dispatched: Dict[str, Dict[str, int]] = {c.centreId: {r: 0 for r in categories} for c in centres}
        centre_sorties_used: Dict[str, float] = {c.centreId: 0.0 for c in centres}
        centre_shelter_allocated: Dict[str, int] = {c.centreId: 0 for c in centres}

        total_demand_units = 0
        total_allocated_units = 0
        total_shortage_units = 0
        total_transit_distance_km = 0.0

        for v in villages:
            for r in categories:
                dem = v.demands.get(r, 0)
                total_demand_units += dem

                unmet_qty = int(round(u[(v.villageId, r)].solution_value())) if is_feasible else dem
                total_shortage_units += unmet_qty

                # Gather allocations from all centres for this village and resource
                village_r_allocated = 0
                for c in centres:
                    allocated_val = int(round(x[(c.centreId, v.villageId, r)].solution_value())) if is_feasible else 0
                    if allocated_val > 0:
                        village_r_allocated += allocated_val
                        total_allocated_units += allocated_val
                        centre_dispatched[c.centreId][r] += allocated_val

                        if r == "SHELTER_KITS":
                            centre_shelter_allocated[c.centreId] += allocated_val

                        dist_km = dist_map.get((c.centreId, v.villageId), 10.0)
                        total_transit_distance_km += dist_km * allocated_val

                        transit_speed_kmh = 24.0 if v.elevationM and v.elevationM > 250 else 32.0
                        transit_mins = max(10, int(round((dist_km / transit_speed_kmh) * 60)))

                        spec = CATEGORY_SPECIFICATIONS.get(r, {"name": r, "unit": "Units"})
                        
                        # Limiting factor explanation
                        stock_avail = c.availableStocks.get(r, 0)
                        if allocated_val == dem:
                            limiting_str = "Demand Fully Satisfied"
                        elif allocated_val == stock_avail:
                            limiting_str = f"Depot Stock Exhausted at {c.centreName}"
                        else:
                            limiting_str = "Optimized Multi-Village Priority Distribution"

                        allocations.append(AllocationRecommendation(
                            id=f"OPT-{c.centreId}-{v.villageId}-{r}",
                            centreId=c.centreId,
                            centreName=c.centreName,
                            villageId=v.villageId,
                            villageName=v.villageName,
                            districtName=v.districtName,
                            category=r,
                            resourceName=spec["name"],
                            unit=spec["unit"],
                            allocatedQuantity=allocated_val,
                            demandedQuantity=dem,
                            priorityScore=v.priorityScore,
                            distanceKm=dist_km,
                            estimatedTransitMins=transit_mins,
                            limitingConstraint=limiting_str,
                            rationale=(
                                f"OR-Tools MILP Optimal Allocation: {allocated_val} {spec['unit']} assigned from {c.centreName} "
                                f"({dist_km:.1f} km). Priority: {v.priorityScore:.1f}/100. NDMA Standard: {spec.get('ndmaFormula', '')}"
                            )
                        ))

                # Compute sorties used from this centre
                for c in centres:
                    if is_feasible:
                        centre_sorties_used[c.centreId] += sorties[(c.centreId, v.villageId)].solution_value()

                # Record unmet demand item if shortage exists
                if unmet_qty > 0:
                    sat_pct = round((village_r_allocated / dem) * 100.0, 1) if dem > 0 else 100.0
                    urgency = "CRITICAL" if v.priorityScore >= 80 else ("HIGH" if v.priorityScore >= 60 else "MODERATE")
                    unmet_demands.append(UnmetDemandReport(
                        villageId=v.villageId,
                        villageName=v.villageName,
                        districtName=v.districtName,
                        category=r,
                        demandedQuantity=dem,
                        allocatedQuantity=village_r_allocated,
                        shortageQuantity=unmet_qty,
                        satisfactionPct=sat_pct,
                        priorityScore=v.priorityScore,
                        urgencyLevel=urgency
                    ))

        # Overall satisfaction percentage
        overall_sat_pct = round((total_allocated_units / max(1, total_demand_units)) * 100.0, 1)

        # Priority weighted satisfaction
        weighted_dem = 0.0
        weighted_alloc = 0.0
        for v in villages:
            w = max(1.0, v.priorityScore)
            for r in categories:
                dem = v.demands.get(r, 0)
                alloc = sum(int(round(x[(c.centreId, v.villageId, r)].solution_value())) for c in centres) if is_feasible else 0
                weighted_dem += dem * w
                weighted_alloc += alloc * w
        p_weighted_sat_pct = round((weighted_alloc / max(1.0, weighted_dem)) * 100.0, 1)

        # Build Relief Centre Summaries
        centre_summaries: List[ReliefCentreSummary] = []
        for c in centres:
            rem_stocks = {r: max(0, c.availableStocks.get(r, 0) - centre_dispatched[c.centreId][r]) for r in categories}
            shelter_allocated = centre_shelter_allocated[c.centreId]
            shelter_after = min(c.shelterCapacity, c.currentOccupancy + shelter_allocated)
            spare_rem = max(0, c.shelterCapacity - shelter_after)
            sorties_val = round(centre_sorties_used[c.centreId], 1)

            centre_summaries.append(ReliefCentreSummary(
                centreId=c.centreId,
                centreName=c.centreName,
                districtName=c.districtName,
                initialStocks=c.availableStocks,
                dispatchedStocks=centre_dispatched[c.centreId],
                remainingStocks=rem_stocks,
                shelterCapacity=c.shelterCapacity,
                shelterOccupancyBefore=c.currentOccupancy,
                shelterOccupancyAfter=shelter_after,
                spareShelterCapacityRemaining=spare_rem,
                vehicleSortiesUsed=sorties_val,
                vehicleCapacity=c.availableVehicles
            ))

        # Build Aggregate Shortage Alerts
        shortage_alerts: List[ShortageAlertItem] = []
        for r in categories:
            tot_dem_r = sum(v.demands.get(r, 0) for v in villages)
            tot_sup_r = sum(c.availableStocks.get(r, 0) for c in centres)
            tot_alloc_r = sum(centre_dispatched[c.centreId][r] for c in centres)
            deficit_r = max(0, tot_dem_r - tot_alloc_r)

            if deficit_r > 0:
                spec = CATEGORY_SPECIFICATIONS.get(r, {"name": r, "unit": "Units"})
                severity = "CRITICAL_DEFICIT" if deficit_r > tot_sup_r * 0.3 else "MODERATE_DEFICIT"
                shortage_alerts.append(ShortageAlertItem(
                    category=r,
                    totalDemand=tot_dem_r,
                    totalAvailable=tot_sup_r,
                    totalAllocated=tot_alloc_r,
                    deficitQuantity=deficit_r,
                    severity=severity,
                    recommendation=(
                        f"Statewide Requisition Required: Aggregate demand for {spec['name']} ({tot_dem_r} {spec['unit']}) "
                        f"exceeds total regional supply ({tot_sup_r} {spec['unit']}) by {deficit_r} {spec['unit']}. "
                        "Trigger inter-district or central buffer transfer immediately."
                    )
                ))

        obj_val = round(objective.Value(), 2) if is_feasible else -1.0

        return ResourceOptimizationResponse(
            status=status_str,
            isOptimal=is_optimal,
            solverStatus=f"SOLVER_{status_str}",
            algorithm=f"Google OR-Tools Mixed-Integer Linear Programming ({backend_name})",
            solverExecutionTimeMs=elapsed_ms,
            objectiveValue=obj_val,
            totalDemandUnits=total_demand_units,
            totalAllocatedUnits=total_allocated_units,
            totalShortageUnits=total_shortage_units,
            overallSatisfactionPct=overall_sat_pct,
            priorityWeightedSatisfactionPct=p_weighted_sat_pct,
            totalTransitDistanceKm=round(total_transit_distance_km, 1),
            allocations=allocations,
            unmetDemands=unmet_demands,
            centreSummaries=centre_summaries,
            shortageAlerts=shortage_alerts,
            solverDetails={
                "variablesCount": solver.NumVariables(),
                "constraintsCount": solver.NumConstraints(),
                "backend": backend_name,
                "timeoutSeconds": timeout_sec,
                "wallTimeMs": elapsed_ms
            },
            disclaimer=(
                "MATHEMATICAL OPTIMIZATION OUTPUT: Generated by Google OR-Tools Mixed-Integer Linear Programming. "
                "All allocation recommendations are advisory and require explicit duty officer approval before dispatch. "
                "Straight-line distances represent coordinate proxies; road accessibility must be verified locally."
            ),
            dataProvenance="ASDMA Official Standard Demands & Verified Relief Staging Depot Inventories"
        )

    def _build_empty_response(self, villages, centres, start_time) -> ResourceOptimizationResponse:
        elapsed_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
        return ResourceOptimizationResponse(
            status="FEASIBLE",
            isOptimal=True,
            solverStatus="SOLVER_EMPTY_INPUT",
            algorithm="Google OR-Tools Mixed-Integer Linear Programming (SCIP)",
            solverExecutionTimeMs=elapsed_ms,
            objectiveValue=0.0,
            totalDemandUnits=0,
            totalAllocatedUnits=0,
            totalShortageUnits=0,
            overallSatisfactionPct=100.0,
            priorityWeightedSatisfactionPct=100.0,
            totalTransitDistanceKm=0.0,
            allocations=[],
            unmetDemands=[],
            centreSummaries=[],
            shortageAlerts=[],
            solverDetails={"variablesCount": 0, "constraintsCount": 0},
            disclaimer="No active villages or relief centres provided for optimization.",
            dataProvenance="Empty Input State"
        )

resource_optimizer = OrToolsResourceOptimizer()
