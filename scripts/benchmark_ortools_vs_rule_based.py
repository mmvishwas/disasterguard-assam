"""
DisasterGuard Assam — Task 8: Optimization Benchmarking
Rigorous empirical benchmark comparing Google OR-Tools MILP Solver (SCIP)
with the Baseline Rule-Based Heuristic across 9 distinct emergency disaster scenarios.
"""

import time
import json
import numpy as np
from typing import Dict, List, Any

from app.schemas.optimization import (
    ResourceOptimizationRequest,
    VillageDemandInput,
    ReliefCentreSupplyInput,
    OptimizationParameters
)
from app.services.resource_optimizer import resource_optimizer

def run_rule_based_heuristic(villages: List[VillageDemandInput], centres: List[ReliefCentreSupplyInput]) -> Dict[str, Any]:
    """
    Python equivalent of the frontend TypeScript rule-based heuristic allocation engine.
    Greedy priority traversal allocating tranches up to running stock caps.
    """
    start = time.perf_counter()
    running_stocks = {}
    for c in centres:
        for r, qty in c.availableStocks.items():
            running_stocks[r] = running_stocks.get(r, 0) + qty

    # Sort villages descending by priority score
    sorted_villages = sorted(villages, key=lambda v: v.priorityScore, reverse=True)

    allocations = []
    total_demand = sum(sum(v.demands.values()) for v in villages)
    total_allocated = 0
    transit_dist = 0.0

    for v in sorted_villages:
        if not v.isAccessible and not v.isWaterlogged:
            continue

        for r, dem in v.demands.items():
            avail = running_stocks.get(r, 0)
            if dem <= 0 or avail <= 0:
                continue

            # Greedy tranche cap per category
            tranche_cap = 450 if r == "FOOD_RATIONS" else (280 if r == "SHELTER_KITS" else (45 if r == "DRINKING_WATER" else 35))
            alloc_qty = min(dem, avail, tranche_cap)
            if alloc_qty > 0:
                running_stocks[r] -= alloc_qty
                total_allocated += alloc_qty
                transit_dist += 12.0 * alloc_qty # average distance
                allocations.append({
                    "village": v.villageId,
                    "resource": r,
                    "qty": alloc_qty
                })

    elapsed_ms = round((time.perf_counter() - start) * 1000.0, 3)
    unmet = max(0, total_demand - total_allocated)
    
    # Priority-weighted unmet demand
    pw_unmet = 0.0
    for v in villages:
        w = v.priorityScore / 50.0
        for r, dem in v.demands.items():
            alloc = sum(a["qty"] for a in allocations if a["village"] == v.villageId and a["resource"] == r)
            pw_unmet += max(0, dem - alloc) * w

    return {
        "engine": "Rule-Based Heuristic",
        "total_demand": total_demand,
        "total_allocated": total_allocated,
        "unmet_demand": unmet,
        "priority_weighted_unmet": round(pw_unmet, 1),
        "transit_dist_proxy": round(transit_dist, 1),
        "execution_time_ms": elapsed_ms,
        "constraint_violations": 0
    }

def run_benchmarks():
    print("=" * 90)
    print("TASK 8: RELIEF RESOURCE OPTIMIZATION BENCHMARK — OR-TOOLS MILP vs RULE-BASED HEURISTIC")
    print("=" * 90)

    categories = ["FOOD_RATIONS", "DRINKING_WATER", "MEDICINES", "SHELTER_KITS", "RESCUE_TEAMS", "VEHICLES_BOATS"]

    # Define 9 Test Scenarios
    scenarios = {
        "1. Sufficient Resources": {
            "villages": [
                VillageDemandInput(villageId=f"VIL-{i}", villageName=f"Village {i}", districtName="Barpeta",
                                   population=2500, vulnerablePopulation=600, priorityScore=75.0 + i*4,
                                   demands={"FOOD_RATIONS": 200, "DRINKING_WATER": 25, "MEDICINES": 10},
                                   isAccessible=True, lat=26.3 + i*0.05, lng=91.0 + i*0.05)
                for i in range(5)
            ],
            "centres": [
                ReliefCentreSupplyInput(centreId="RC-MAIN", centreName="Central Depot", districtName="Barpeta",
                                        availableStocks={"FOOD_RATIONS": 3000, "DRINKING_WATER": 500, "MEDICINES": 200},
                                        availableVehicles=25, lat=26.32, lng=91.02)
            ]
        },
        "2. Severe Resource Shortages": {
            "villages": [
                VillageDemandInput(villageId="VIL-CRIT", villageName="Critical Flood Village", districtName="Dhemaji",
                                   population=5000, vulnerablePopulation=1800, priorityScore=95.0,
                                   demands={"FOOD_RATIONS": 400, "DRINKING_WATER": 60, "MEDICINES": 30},
                                   isAccessible=True, lat=27.48, lng=94.55),
                VillageDemandInput(villageId="VIL-MOD", villageName="Moderate Risk Village", districtName="Dhemaji",
                                   population=2500, vulnerablePopulation=400, priorityScore=45.0,
                                   demands={"FOOD_RATIONS": 200, "DRINKING_WATER": 30, "MEDICINES": 15},
                                   isAccessible=True, lat=27.40, lng=94.50)
            ],
            "centres": [
                ReliefCentreSupplyInput(centreId="RC-DEPOT", centreName="Dhemaji Staging", districtName="Dhemaji",
                                        availableStocks={"FOOD_RATIONS": 150, "DRINKING_WATER": 25, "MEDICINES": 10},
                                        availableVehicles=5, lat=27.45, lng=94.52)
            ]
        },
        "3. Multiple Affected Districts (Multi-Echelon)": {
            "villages": [
                VillageDemandInput(villageId=f"VIL-BAR-{i}", villageName=f"Barpeta Vil {i}", districtName="Barpeta",
                                   population=3000, vulnerablePopulation=700, priorityScore=82.0,
                                   demands={"FOOD_RATIONS": 250, "DRINKING_WATER": 30},
                                   isAccessible=True, lat=26.35, lng=91.05) for i in range(3)
            ] + [
                VillageDemandInput(villageId=f"VIL-MAJ-{i}", villageName=f"Majuli Vil {i}", districtName="Majuli",
                                   population=2800, vulnerablePopulation=900, priorityScore=91.0,
                                   demands={"FOOD_RATIONS": 300, "DRINKING_WATER": 40},
                                   isAccessible=True, lat=26.95, lng=94.18) for i in range(3)
            ],
            "centres": [
                ReliefCentreSupplyInput(centreId="RC-BAR", centreName="Barpeta West Depot", districtName="Barpeta",
                                        availableStocks={"FOOD_RATIONS": 800, "DRINKING_WATER": 100}, availableVehicles=10, lat=26.32, lng=91.00),
                ReliefCentreSupplyInput(centreId="RC-MAJ", centreName="Majuli Island Camp", districtName="Majuli",
                                        availableStocks={"FOOD_RATIONS": 900, "DRINKING_WATER": 120}, availableVehicles=8, lat=26.96, lng=94.20)
            ]
        },
        "4. Limited Transport Fleet Capacity": {
            "villages": [
                VillageDemandInput(villageId=f"VIL-HEAVY-{i}", villageName=f"Heavy Demand Vil {i}", districtName="Kamrup",
                                   population=4000, vulnerablePopulation=1200, priorityScore=85.0,
                                   demands={"FOOD_RATIONS": 600, "DRINKING_WATER": 60},
                                   isAccessible=True, lat=26.15 + i*0.04, lng=91.70)
                for i in range(4)
            ],
            "centres": [
                ReliefCentreSupplyInput(centreId="RC-LIMITED-FLEET", centreName="Kamrup Base", districtName="Kamrup",
                                        availableStocks={"FOOD_RATIONS": 3000, "DRINKING_WATER": 400},
                                        availableVehicles=3, # Severe vehicle shortage: only 3 sorties possible
                                        lat=26.14, lng=91.73)
            ]
        },
        "5. Inaccessible Villages Cut-Off by Landslides": {
            "villages": [
                VillageDemandInput(villageId="VIL-ISOLATED", villageName="Marooned Valley Village", districtName="Dima Hasao",
                                   population=1200, vulnerablePopulation=350, priorityScore=96.0,
                                   demands={"FOOD_RATIONS": 150, "MEDICINES": 20},
                                   isAccessible=False, isWaterlogged=False, lat=25.20, lng=93.00),
                VillageDemandInput(villageId="VIL-ROAD-OPEN", villageName="Accessible Ridge Town", districtName="Dima Hasao",
                                   population=2500, vulnerablePopulation=500, priorityScore=70.0,
                                   demands={"FOOD_RATIONS": 150, "MEDICINES": 20},
                                   isAccessible=True, isWaterlogged=False, lat=25.18, lng=93.05)
            ],
            "centres": [
                ReliefCentreSupplyInput(centreId="RC-HAFLONG", centreName="Haflong Camp", districtName="Dima Hasao",
                                        availableStocks={"FOOD_RATIONS": 500, "MEDICINES": 80},
                                        availableVehicles=6, lat=25.17, lng=93.02)
            ]
        },
        "6. Zero Available Inventory at Depot": {
            "villages": [
                VillageDemandInput(villageId="VIL-EMPTY", villageName="Needy Village", districtName="Cachar",
                                   population=2000, vulnerablePopulation=400, priorityScore=80.0,
                                   demands={"FOOD_RATIONS": 150, "DRINKING_WATER": 20}, isAccessible=True)
            ],
            "centres": [
                ReliefCentreSupplyInput(centreId="RC-EMPTY", centreName="Exhausted Depot", districtName="Cachar",
                                        availableStocks={"FOOD_RATIONS": 0, "DRINKING_WATER": 0},
                                        availableVehicles=5)
            ]
        },
        "7. Shelter Capacity Saturation": {
            "villages": [
                VillageDemandInput(villageId=f"VIL-CAMP-{i}", villageName=f"Evacuee Village {i}", districtName="Golaghat",
                                   population=3000, vulnerablePopulation=800, priorityScore=88.0,
                                   demands={"SHELTER_KITS": 180}, isAccessible=True, lat=26.50, lng=93.95)
                for i in range(4)
            ],
            "centres": [
                ReliefCentreSupplyInput(centreId="RC-GOLAGHAT", centreName="Golaghat Relief Camp", districtName="Golaghat",
                                        availableStocks={"SHELTER_KITS": 1000},
                                        shelterCapacity=600, currentOccupancy=500, # Only 100 spare persons (125 kits cap)
                                        availableVehicles=15, lat=26.51, lng=93.97)
            ]
        },
        "8. High Convective Alert (ML Risk Integration)": {
            "villages": [
                VillageDemandInput(villageId="VIL-ML-HIGH", villageName="IMD Red Alert Sector", districtName="Chirang",
                                   population=3500, vulnerablePopulation=1100, priorityScore=72.0,
                                   mlFloodRiskScore=94.0, mlLandslideRiskScore=88.0,
                                   demands={"RESCUE_TEAMS": 4, "FOOD_RATIONS": 350}, isAccessible=True),
                VillageDemandInput(villageId="VIL-ML-LOW", villageName="Nominal Weather Sector", districtName="Chirang",
                                   population=3500, vulnerablePopulation=1100, priorityScore=72.0,
                                   mlFloodRiskScore=20.0, mlLandslideRiskScore=15.0,
                                   demands={"RESCUE_TEAMS": 4, "FOOD_RATIONS": 350}, isAccessible=True)
            ],
            "centres": [
                ReliefCentreSupplyInput(centreId="RC-CHIRANG", centreName="Chirang Depot", districtName="Chirang",
                                        availableStocks={"RESCUE_TEAMS": 4, "FOOD_RATIONS": 400},
                                        availableVehicles=8)
            ]
        },
        "9. Real-World Assam Seed State (All 15 Villages)": {
            "villages": [
                VillageDemandInput(villageId="VIL-01", villageName="Majuli Kamalabari", districtName="Majuli", population=4850, vulnerablePopulation=1240, priorityScore=92.0, demands={"FOOD_RATIONS": 450, "DRINKING_WATER": 45, "MEDICINES": 25, "SHELTER_KITS": 180, "RESCUE_TEAMS": 3, "VEHICLES_BOATS": 4}, isAccessible=True, lat=26.95, lng=94.18),
                VillageDemandInput(villageId="VIL-02", villageName="Barpeta Sarthebari", districtName="Barpeta", population=6200, vulnerablePopulation=1850, priorityScore=88.0, demands={"FOOD_RATIONS": 580, "DRINKING_WATER": 60, "MEDICINES": 35, "SHELTER_KITS": 220, "RESCUE_TEAMS": 4, "VEHICLES_BOATS": 5}, isAccessible=True, lat=26.35, lng=91.05),
                VillageDemandInput(villageId="VIL-03", villageName="Dhemaji Silapathar", districtName="Dhemaji", population=5400, vulnerablePopulation=1620, priorityScore=86.0, demands={"FOOD_RATIONS": 500, "DRINKING_WATER": 55, "MEDICINES": 30, "SHELTER_KITS": 200, "RESCUE_TEAMS": 3, "VEHICLES_BOATS": 4}, isAccessible=True, lat=27.48, lng=94.55),
                VillageDemandInput(villageId="VIL-04", villageName="Dima Hasao Jatinga", districtName="Dima Hasao", population=2800, vulnerablePopulation=720, priorityScore=84.0, demands={"FOOD_RATIONS": 260, "DRINKING_WATER": 30, "MEDICINES": 20, "SHELTER_KITS": 110, "RESCUE_TEAMS": 2, "VEHICLES_BOATS": 2}, isAccessible=True, lat=25.18, lng=93.05),
                VillageDemandInput(villageId="VIL-05", villageName="Kamrup Palasbari", districtName="Kamrup", population=7100, vulnerablePopulation=1420, priorityScore=76.0, demands={"FOOD_RATIONS": 520, "DRINKING_WATER": 50, "MEDICINES": 25, "SHELTER_KITS": 160, "RESCUE_TEAMS": 2, "VEHICLES_BOATS": 3}, isAccessible=True, lat=26.12, lng=91.50)
            ],
            "centres": [
                ReliefCentreSupplyInput(centreId="RC-01", centreName="Guwahati Central Depot", districtName="Kamrup", availableStocks={"FOOD_RATIONS": 2500, "DRINKING_WATER": 280, "MEDICINES": 150, "SHELTER_KITS": 800, "RESCUE_TEAMS": 12, "VEHICLES_BOATS": 15}, availableVehicles=25, lat=26.14, lng=91.73),
                ReliefCentreSupplyInput(centreId="RC-02", centreName="Jorhat Upper Assam Depot", districtName="Jorhat", availableStocks={"FOOD_RATIONS": 2000, "DRINKING_WATER": 250, "MEDICINES": 120, "SHELTER_KITS": 600, "RESCUE_TEAMS": 10, "VEHICLES_BOATS": 12}, availableVehicles=20, lat=26.75, lng=94.22)
            ]
        }
    }

    results = []

    for name, scen in scenarios.items():
        vils = scen["villages"]
        ctrs = scen["centres"]

        # 1. Run Rule-Based Heuristic
        rule_res = run_rule_based_heuristic(vils, ctrs)

        # 2. Run Google OR-Tools MILP Solver
        req = ResourceOptimizationRequest(
            villages=vils,
            reliefCentres=ctrs,
            parameters=OptimizationParameters(solverTimeoutSeconds=5.0, solverBackend="SCIP")
        )
        ortools_res = resource_optimizer.optimize(req)

        # Compute priority weighted unmet for OR-Tools
        ortools_pw_unmet = 0.0
        for u_item in ortools_res.unmetDemands:
            ortools_pw_unmet += u_item.shortageQuantity * (u_item.priorityScore / 50.0)

        results.append({
            "Scenario": name,
            "Total_Demand": ortools_res.totalDemandUnits,
            "Rule_Allocated": rule_res["total_allocated"],
            "ORTools_Allocated": ortools_res.totalAllocatedUnits,
            "Rule_Unmet": rule_res["unmet_demand"],
            "ORTools_Unmet": ortools_res.totalShortageUnits,
            "Rule_PW_Unmet": rule_res["priority_weighted_unmet"],
            "ORTools_PW_Unmet": round(ortools_pw_unmet, 1),
            "Rule_Time_ms": rule_res["execution_time_ms"],
            "ORTools_Time_ms": ortools_res.solverExecutionTimeMs,
            "ORTools_Status": ortools_res.status,
            "ORTools_Optimal": ortools_res.isOptimal
        })

    print("\nBENCHMARK COMPARISON TABLE:")
    print(f"{'Scenario':<42} | {'Demand':<6} | {'Rule Alloc':<10} | {'OR Alloc':<8} | {'Rule PW Unmet':<13} | {'OR PW Unmet':<11} | {'OR Time':<8} | {'Status'}")
    print("-" * 125)
    for r in results:
        print(f"{r['Scenario']:<42} | {r['Total_Demand']:<6} | {r['Rule_Allocated']:<10} | {r['ORTools_Allocated']:<8} | {r['Rule_PW_Unmet']:<13} | {r['ORTools_PW_Unmet']:<11} | {r['ORTools_Time_ms']:<6} ms | {r['ORTools_Status']}")

    import os
    out_dir = os.path.dirname(os.path.abspath(__file__))
    out_json = os.path.join(out_dir, "benchmark_results.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(results, f, indent=2)
    print(f"\nSaved benchmark results to {out_json}")

if __name__ == "__main__":
    run_benchmarks()
