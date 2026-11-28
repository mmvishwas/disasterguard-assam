import pytest
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_optimization_health():
    response = client.get("/api/v1/optimize/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "OK"
    assert "version" in data
    assert data["supported_backends"]["SCIP"] is True
    assert data["is_operational"] is True

def test_standard_sufficient_resources_optimization():
    payload = {
        "villages": [
            {
                "villageId": "VIL-01",
                "villageName": "Majuli Island Center",
                "districtName": "Majuli",
                "population": 3000,
                "vulnerablePopulation": 800,
                "priorityScore": 85.0,
                "demands": {
                    "FOOD_RATIONS": 200,
                    "DRINKING_WATER": 30,
                    "MEDICINES": 10
                },
                "isAccessible": True,
                "lat": 26.95,
                "lng": 94.18
            },
            {
                "villageId": "VIL-02",
                "villageName": "Jorhat Flood Plain",
                "districtName": "Jorhat",
                "population": 2500,
                "vulnerablePopulation": 500,
                "priorityScore": 65.0,
                "demands": {
                    "FOOD_RATIONS": 150,
                    "DRINKING_WATER": 20,
                    "MEDICINES": 8
                },
                "isAccessible": True,
                "lat": 26.75,
                "lng": 94.22
            }
        ],
        "reliefCentres": [
            {
                "centreId": "RC-01",
                "centreName": "Majuli District Staging Depot",
                "districtName": "Majuli",
                "availableStocks": {
                    "FOOD_RATIONS": 1000,
                    "DRINKING_WATER": 100,
                    "MEDICINES": 50
                },
                "shelterCapacity": 1000,
                "currentOccupancy": 200,
                "availableVehicles": 15,
                "lat": 26.96,
                "lng": 94.20
            }
        ],
        "parameters": {
            "solverTimeoutSeconds": 5.0,
            "solverBackend": "SCIP"
        }
    }

    response = client.post("/api/v1/optimize/resources", json=payload)
    assert response.status_code == 200
    data = response.json()

    assert data["status"] in ["OPTIMAL", "FEASIBLE"]
    assert data["isOptimal"] is True
    assert data["totalDemandUnits"] == (200 + 30 + 10) + (150 + 20 + 8)
    assert data["totalAllocatedUnits"] == data["totalDemandUnits"]
    assert data["totalShortageUnits"] == 0
    assert data["overallSatisfactionPct"] == 100.0
    assert len(data["allocations"]) > 0
    assert len(data["unmetDemands"]) == 0

def test_severe_shortage_prioritization():
    # Only 100 food kits available for 500 total demand across high vs low priority villages
    payload = {
        "villages": [
            {
                "villageId": "VIL-CRITICAL",
                "villageName": "High Risk Marooned Village",
                "districtName": "Dhemaji",
                "population": 4000,
                "vulnerablePopulation": 1200,
                "priorityScore": 95.0,
                "demands": {
                    "FOOD_RATIONS": 300
                },
                "isAccessible": True,
                "lat": 27.48,
                "lng": 94.55
            },
            {
                "villageId": "VIL-MODERATE",
                "villageName": "Low Risk Peripheral Village",
                "districtName": "Dhemaji",
                "population": 2000,
                "vulnerablePopulation": 300,
                "priorityScore": 40.0,
                "demands": {
                    "FOOD_RATIONS": 200
                },
                "isAccessible": True,
                "lat": 27.42,
                "lng": 94.50
            }
        ],
        "reliefCentres": [
            {
                "centreId": "RC-DHEMAJI",
                "centreName": "Dhemaji Emergency Depot",
                "districtName": "Dhemaji",
                "availableStocks": {
                    "FOOD_RATIONS": 100  # Severe deficit: 100 vs 500 demand
                },
                "availableVehicles": 5,
                "lat": 27.47,
                "lng": 94.54
            }
        ]
    }

    response = client.post("/api/v1/optimize/resources", json=payload)
    assert response.status_code == 200
    data = response.json()

    assert data["status"] in ["OPTIMAL", "FEASIBLE"]
    assert data["totalAllocatedUnits"] == 100
    assert data["totalShortageUnits"] == 400
    assert len(data["shortageAlerts"]) > 0
    assert data["shortageAlerts"][0]["category"] == "FOOD_RATIONS"
    assert data["shortageAlerts"][0]["deficitQuantity"] == 400

    # Verify that the high priority village received the allocation over the low priority village
    critical_alloc = next((a for a in data["allocations"] if a["villageId"] == "VIL-CRITICAL"), None)
    moderate_alloc = next((a for a in data["allocations"] if a["villageId"] == "VIL-MODERATE"), None)
    assert critical_alloc is not None
    assert critical_alloc["allocatedQuantity"] == 100
    assert moderate_alloc is None or moderate_alloc["allocatedQuantity"] == 0

def test_inaccessible_village_constraint():
    payload = {
        "villages": [
            {
                "villageId": "VIL-CUTOFF",
                "villageName": "Cutoff Flooded Island",
                "districtName": "Barpeta",
                "population": 1500,
                "vulnerablePopulation": 400,
                "priorityScore": 92.0,
                "demands": {
                    "FOOD_RATIONS": 150
                },
                "isAccessible": False,
                "isWaterlogged": False
            }
        ],
        "reliefCentres": [
            {
                "centreId": "RC-BARPETA",
                "centreName": "Barpeta Staging Depot",
                "districtName": "Barpeta",
                "availableStocks": {
                    "FOOD_RATIONS": 500
                },
                "availableVehicles": 5
            }
        ]
    }

    response = client.post("/api/v1/optimize/resources", json=payload)
    assert response.status_code == 200
    data = response.json()

    # Zero allocated to cut-off road village without specialized transport
    assert data["totalAllocatedUnits"] == 0
    assert data["totalShortageUnits"] == 150
