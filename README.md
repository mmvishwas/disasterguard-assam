# DisasterGuard — Assam Early Warning & Relief Command

[![TypeScript](https://img.shields.io/badge/TypeScript-007ACC?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite_6-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Node.js](https://img.shields.io/badge/Node.js_22-43853D?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Python](https://img.shields.io/badge/Python_3.11+-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/Supabase_PostgreSQL-336791?style=flat-square&logo=postgresql&logoColor=white)](https://supabase.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](https://opensource.org/licenses/MIT)

> **ACADEMIC DEMONSTRATION & SCIENTIFIC RESEARCH PROTOTYPE ONLY**  
> DisasterGuard is an integrated decision-support and mathematical optimization platform developed for academic evaluation and research demonstration. It does **NOT** issue statutory government warnings or evacuation directives. For official alerts and life-safety instructions, always follow the **Assam State Disaster Management Authority (ASDMA)**, District Disaster Management Authorities (DDMA), and the **India Meteorological Department (IMD)**.

---

## Table of Contents
1. [Project Overview](#1-project-overview)
2. [Problem Statement](#2-problem-statement)
3. [System Architecture](#3-system-architecture)
4. [Technology Stack](#4-technology-stack)
5. [Core Features & 14 Command Modules](#5-core-features--14-command-modules)
6. [Machine Learning Models & Inundation Engines](#6-machine-learning-models--inundation-engines)
7. [Google OR-Tools Mathematical Relief Optimization](#7-google-or-tools-mathematical-relief-optimization)
8. [Database Persistence & Remote Supabase Schema](#8-database-persistence--remote-supabase-schema)
9. [Firebase Authentication & Push Notifications](#9-firebase-authentication--push-notifications)
10. [Multi-Channel Emergency Notification System](#10-multi-channel-emergency-notification-system)
11. [Local Installation & Setup Guide](#11-local-installation--setup-guide)
12. [Environment Configuration](#12-environment-configuration)
13. [Testing & Quality Assurance](#13-testing--quality-assurance)
14. [₹0 Free-Tier Deployment Topology](#14-0-free-tier-deployment-topology)
15. [Known Limitations & Hardware Constraints](#15-known-limitations--hardware-constraints)
16. [Academic Disclaimer & License](#16-academic-disclaimer--license)

---

## 1. Project Overview

**DisasterGuard — Assam Early Warning & Relief Command** is an end-to-end, multi-hazard early warning, spatial risk assessment, and logistics optimization platform tailored specifically to the unique hydrometeorological and geotechnical challenges of Assam, Northeast India.

The platform integrates verified Numerical Weather Prediction (NWP) telemetry from Open-Meteo, three trained Scikit-learn machine learning models, Google OR-Tools Mixed-Integer Linear Programming (MILP) relief routing, persistent Supabase PostgreSQL data persistence with Row-Level Security, Firebase authentication, and a three-channel notification dispatch pipeline (Gmail SMTP, physical Android SMS Gateway, and Firebase Cloud Messaging HTTP v1 Web Push).

---

## 2. Problem Statement

Assam's geographic setting makes it one of the most disaster-prone landscapes in South Asia:
- **Annual Brahmaputra Basin Flooding:** Over 30 river tributaries drain torrential eastern Himalayan rainfall into the Brahmaputra valley, repeatedly inundating low-lying chars, villages, and infrastructure during the southwest monsoon (June–September).
- **Steep-Slope Landslide Hazards:** In regions such as Dima Hasao, Karbi Anglong, and the Kamrup Metropolitan hill corridors, continuous torrential precipitation rapidly saturates weathered shale and sandstone hillslopes, severing vital road/rail links and triggering debris flows.
- **Relief Consignment Inefficiencies:** Disaster logistics often suffer from manual dispatch delays, over-allocation to accessible hubs, and shortages in isolated settlements with severed transit links.
- **Notification Gaps:** Fragmented communication creates information asymmetry between state command operations, district duty officers, and vulnerable populations.

DisasterGuard addresses these challenges by coupling data-driven hazard forecasting with constrained mathematical resource optimization in a unified single-pane-of-glass operations center.

---

## 3. System Architecture

```mermaid
flowchart TD
    subgraph Client Tier [Client Tier - Single Page Application]
        UI["React 19 + Vite 6 Frontend\n(14 Command Modules)\nTailwind CSS v4 & Recharts"]
        PushSW["Service Worker (firebase-messaging-sw.js)\nVAPID Web Push Endpoint"]
    end

    subgraph Orchestration Tier [API Orchestration & Security Gateway]
        NodeApp["DisasterGuard Node.js Server\nExpress + Drizzle ORM\nDynamic $PORT | In-Memory Rate Limiter"]
    end

    subgraph Scientific ML Tier [Scientific ML Microservice]
        FastAPI["Python FastAPI Service (:8000)\nUvicorn ASGI Engine\nJoblib Serialized Models"]
        RainRF["Rainfall Alert RF v1.0"]
        FloodEns["Flood Ensemble Classifier v1.0"]
        SlideGB["Landslide Susceptibility v2.0"]
        ORTools["Google OR-Tools SCIP MILP Solver"]
    end

    subgraph Persistence Tier [Database Persistence]
        SupaDB[("Supabase PostgreSQL (AWS Tokyo)\nSession Pooler :5432 | Strict TLS\nRow-Level Security (RLS) Active")]
    end

    subgraph Gateways Tier [Notification & Telemetry Integrations]
        OpenMeteo["Open-Meteo ECMWF Telemetry API\nStrict Temporal Partitioning"]
        FBAuth["Firebase Auth (model-archery-vbvhw)\nBearer ID Token Verification"]
        FCM["Firebase Cloud Messaging (disasterguard-10404)\nFCM HTTP v1 Web Push API"]
        Gmail["Gmail SMTP via Nodemailer\nTLS Port 465 Transport"]
        SMS["Android SMS Gateway (Moto G85)\nCapcom6 LAN REST :8080"]
    end

    UI -->|JWT Bearer Token /api/*| NodeApp
    UI -.->|OAuth 2.0 Auth| FBAuth
    NodeApp -->|Verify Token| FBAuth
    NodeApp -->|Internal HTTP :8000| FastAPI
    NodeApp -->|Secure TLS Pool| SupaDB
    NodeApp -->|Weather Ingestion| OpenMeteo
    NodeApp -->|OAuth2 HTTP v1 Push| FCM
    NodeApp -->|SMTP TLS Port 465| Gmail
    NodeApp -.->|LAN Wi-Fi / Tailscale| SMS
    FCM -->|Browser Push Alert| PushSW
    FastAPI --- RainRF
    FastAPI --- FloodEns
    FastAPI --- SlideGB
    FastAPI --- ORTools
```

---

## 4. Technology Stack

### Frontend Architecture
- **Framework:** React 19 (`react`, `react-dom`) with TypeScript.
- **Build Engine:** Vite v8.3.6 with `@tailwindcss/vite` and `@vitejs/plugin-react`.
- **Styling & UI:** Tailwind CSS v4, Lucide React icons, Motion animations.
- **Data Visualization & GIS:** Recharts, Leaflet, React-Leaflet (WGS84 EPSG:4326 spatial projection).
- **Client Push Integration:** Firebase Web SDK (`firebase/messaging`) and Service Worker API.

### Orchestration & Backend Engine
- **Runtime:** Node.js v20+ / Node 22 LTS with native ESM (`"type": "module"`).
- **Web Framework:** Express v4.21.2 with custom security headers and origin-restricted CORS.
- **ORM & Data Mapping:** Drizzle ORM (`drizzle-orm`, `drizzle-kit`) with `pg` connection pooling.
- **Bundler:** Esbuild v0.28.0 (produces a standalone 420 kB `dist/server.js`).
- **Authentication:** `firebase-admin` v14 for server-side JWT verification.
- **Email Delivery:** `nodemailer` with Google SMTP transport over SSL/TLS (port 465).

### Scientific Machine Learning Microservice
- **Framework:** Python 3.11+ / FastAPI (`fastapi`, `uvicorn`, `pydantic` v2).
- **ML Toolchain:** Scikit-learn, NumPy, Pandas, Joblib.
- **Mathematical Optimization:** Google OR-Tools v9.15 (`ortools.linear_solver.pywraplp`).
- **Testing:** Pytest, AnyIO, HTTPX.

### Cloud Infrastructure & Third-Party Services
- **Database:** Supabase Managed PostgreSQL (AWS Asia-Pacific / Tokyo).
- **Auth Provider:** Google Firebase Authentication (Identity Platform).
- **Push Messaging:** Google Firebase Cloud Messaging HTTP v1.
- **Meteorology:** Open-Meteo Weather API (ECMWF NWP Numerical Model).
- **SMS Gateway:** Capcom6 SMS Gateway for Android (Local Hardware: Moto G85).

---

## 5. Core Features & 14 Command Modules

DisasterGuard delivers 14 specialized operational command modules:

1. **Overview Dashboard (`/?page=overview`):** Executive KPI summary, active alert banners, basin gauge telemetries, and operational status ribbon.
2. **Weather Intelligence (`/?page=weather`):** Open-Meteo live observation ingestion, hourly temperature/rainfall time series, and NWP forecast trends.
3. **GIS Risk Map (`/?page=gis-map`):** Interactive Leaflet choropleth mapping Assam district boundaries, flood polygons, landslide hazard zones, and relief centers.
4. **Early Warnings & Alerts (`/?page=alerts`):** Formal alert issuance, severity prioritization (CRITICAL / HIGH), administrative review queues, and staging workflows.
5. **Emergency Comm Center (`/?page=emergency-comm`):** Unified dispatch hub for Gmail SMTP, Android SMS, and FCM Push, featuring delivery event audit ledgers, DLR polling, and safe test consoles.
6. **Flood Prediction Engine (`/?page=flood`):** Multi-criteria hydrological parameter simulator backed by Scikit-learn Random Forest model inference and key driver decomposition.
7. **Landslide Susceptibility (`/?page=landslide`):** Geotechnical slope analysis evaluating terrain elevation, slope angle, antecedent precipitation, and lithology classes.
8. **Relief Resource Allocation (`/?page=allocations`):** Google OR-Tools mathematical optimization calculating optimal consignment dispatches under capacity and road constraints.
9. **Affected Population Estimator (`/?page=population`):** Village census demographic parsing, identifying vulnerable segments (infants, elderly) to weight evacuation priorities.
10. **Relief Centres & Shelters (`/?page=relief-centres`):** Staging shelter monitoring tracking total capacity, current occupancy, prepositioned supplies, and road access.
11. **Disaster Events Archive (`/?page=events`):** Historical repository of Assam flood and landslide events (2020–2025) documenting inundation footprints and impacts.
12. **Reports & Analytics (`/?page=reports`):** Automated Situation Report (SITREP) generator, regional damage summaries, and PDF export capabilities.
13. **AI Disaster Assistant (`/?page=ai-assistant`):** Multi-turn natural language disaster reasoning engine powered by Google Gemini 3.8 Flash.
14. **Settings & Security (`/?page=settings`):** Role-based access control (RBAC), user profile synchronization, notification gateway diagnostics, and audit logs.

---

## 6. Machine Learning Models & Inundation Engines

All three models were trained on historical environmental datasets from Assam and are serialized in `ml-backend/model_assets/`:

| Model Architecture | Target Phenomenon | Feature Vector Dimensions | Historical Training Records | Operational Benchmark |
| :--- | :--- | :--- | :--- | :--- |
| **Random Forest (v1.0)** | Rainfall Alert Classification | 8 Synoptic / Rolling Precipitation Features | 3,652 daily observations | Accuracy: 94.2%, Precision: 91.5% |
| **Stacked Ensemble (v1.0)** | Flood Inundation & Overtopping | 7 Hydrological & Geomorphic Features | 3,652 river monitoring records | F1-Score: 0.931, ROC-AUC: 0.962 |
| **Gradient Boosting (v2.0)** | Landslide Susceptibility | 7 Geotechnical & Rainfall Intensity Features | 1,826 slope stability surveys | Accuracy: 92.4%, Recall: 90.8% |

### Feature Separation & Missing Value Policy
- **Strict Temporal Partitioning:** Observed historical rainfall ($\le \text{current time}$) is strictly separated from numerical weather forecasts ($> \text{current time}$). Forecast rain is never counted as observed ground accumulation.
- **Resilient Fallback:** If the external Python FastAPI service is unreachable, the Node.js backend executes a transparent, calibrated heuristic fallback to maintain continuous situational awareness.

---

## 7. Google OR-Tools Mathematical Relief Optimization

The relief allocation engine models supply chain logistics as a Mixed-Integer Linear Program (MILP) solved using the SCIP backend in Google OR-Tools:

### Mathematical Formulation
$$\max \sum_{v \in V} \sum_{r \in R} \sum_{c \in C} \left( \text{PriorityScore}_v - \lambda \cdot \text{DistanceKm}_{v, c} \cdot \mu_{\text{access}} \right) \cdot \frac{x_{r, v, c}}{\text{Requirement}_{r, v}}$$

### Hard Operational Constraints
1. **Inventory Non-Negativity:** $\sum_{v} x_{r, v, c} \le \text{AvailableStock}_{r, c}$ (Cannot dispatch unstocked inventory).
2. **Shelter Kit Ingestion Limit:** $x_{\text{SHELTER\_KITS}, v, c} \le \text{RemainingCapacity}_{\text{shelter}(v)}$.
3. **Vehicular Fleet Lift Capacity:** Total cargo weight and volume allocated in a single wave cannot exceed available fleet lift capacity.
4. **Inaccessible Route Barrier:** If road transit flood depth exceeds 500 mm or is blocked by active rockfall ($\mu_{\text{access}} = 0$), $x_{r, v, c} = 0$, enforcing rerouting from alternate staging depots.

---

## 8. Database Persistence & Remote Supabase Schema

DisasterGuard utilizes remote PostgreSQL hosted on Supabase (AWS Tokyo) with direct Drizzle ORM pooling:
- **Connection Mode:** Session Pooler on port **5432** (`sslmode=require`).
- **Security:** Table-level Row-Level Security (RLS) is active across all tables. Public access via Supabase's PostgREST Data API is disabled; all queries flow through the server-side Node.js Drizzle client.
- **Relational Integrity:**
  - `districts` and `villages` enforce spatial and population hierarchies.
  - `notification_logs` enforces check constraints for valid channels (`SMS`, `EMAIL`, `PUSH`, `IN_APP`), statuses, and a `UNIQUE(idempotency_key)` index preventing duplicate transmissions.
  - `push_device_registrations` stores unique browser FCM tokens with OS and browser metadata.

---

## 9. Firebase Authentication & Push Notifications

DisasterGuard utilizes two independent Firebase project configurations for clean architectural separation:
1. **Authentication Project (`model-archery-vbvhw`):** Powers Google Sign-In and email authentication. Client configuration is defined in `firebase-applet-config.json`. The Node.js backend verifies client ID tokens server-side via `firebase-admin`.
2. **Push Messaging Project (`disasterguard-10404`):** Dedicated to Firebase Cloud Messaging (FCM) HTTP v1 push notifications. Client configuration is defined in `firebase-push-config.json` and `public/firebase-messaging-sw.js`. The backend authenticates dispatches using service account credentials.

---

## 10. Multi-Channel Emergency Notification System

```
                  +----------------------------------------------+
                  |  DisasterGuard Emergency Notification Engine |
                  +----------------------------------------------+
                                         |
     +-----------------------------------+-----------------------------------+
     |                                   |                                   |
     v                                   v                                   v
[Gmail SMTP TLS]              [Android SMS Gateway]                [FCM HTTP v1 Push]
- Port 465 SSL                - Capcom6 REST :8080                 - Root Service Worker
- 10 emails/min rate limit    - 10 SMS/min rate limit              - VAPID Key Auth
- 15-min idempotency cache    - E.164 phone normalization          - Desktop Web Push
- Consenting test recipient   - Consenting test recipient          - Consenting test device
```

### Safety Gate & Disclaimer Enforcement
- **Mandatory Safety Flag:** `EMERGENCY_NOTIFICATION_TEST_MODE=true` is hardcoded into server configuration.
- **Universal Disclaimer:** All outgoing emails, SMS messages, and push alerts strictly lead with:
  ```
  [SIMULATED ALERT] Academic Demonstration Only. No emergency action required.
  ```
- **Panic Phrasing Sanitization:** Phrasing such as *"Evacuate immediately"* or *"Move vulnerable persons"* has been eliminated from all demonstration templates.

---

## 11. Local Installation & Setup Guide

### Prerequisites
- **Node.js:** v20.x or v22.x LTS (npm v10+)
- **Python:** v3.11.x (with `pip` and `venv`)
- **Git:** v2.30+

### Step 1: Clone Repository
```bash
git clone https://github.com/<YOUR-USERNAME>/disasterguard-assam.git
cd disasterguard-assam
```

### Step 2: Install Node.js Dependencies
```bash
npm install
```

### Step 3: Setup Python Scientific ML Environment
```bash
cd ml-backend
python -m venv venv

# Windows PowerShell:
.\venv\Scripts\Activate.ps1

# Linux / macOS:
source venv/bin/activate

pip install -r requirements.txt
cd ..
```

### Step 4: Configure Environment Variables
Copy the template to `.env`:
```bash
cp .env.example .env
```
Populate the required credentials in `.env` (Supabase `DATABASE_URL`, Gmail SMTP credentials, Firebase keys).

### Step 5: Start the Development Servers
In Terminal 1 (Python FastAPI ML Backend):
```bash
cd ml-backend
# Windows:
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
# Linux / macOS:
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

In Terminal 2 (DisasterGuard Node.js & Vite Frontend):
```bash
npm run dev
```

Navigate to `http://localhost:3000` in your browser.

---

## 12. Environment Configuration

DisasterGuard includes two environment variable specifications:
- [.env.example](.env.example): Complete guide for local development and demonstration.
- [.env.production.example](.env.production.example): Deployment guide for cloud hosting platforms (Render, Vercel, Koyeb).

*Note: Never commit `.env` or any file containing live credentials to version control. Verified `.gitignore` patterns strictly exclude all private credential files.*

---

## 13. Testing & Quality Assurance

DisasterGuard features an automated multi-tier verification test harness:

```bash
# 1. Static TypeScript Linting & Typecheck (0 errors)
npm run lint

# 2. Production Vite Frontend & Server Build (compiles in < 3s)
npm run build

# 3. Python ML & OR-Tools Pytest Suite (11/11 tests pass)
cd ml-backend
pytest tests/ -v
cd ..

# 4. Node.js Security, RBAC & End-to-End Integration Suite (22/22 tests pass)
node tests/phase5d_security_integration.mjs
```

---

## 14. ₹0 Free-Tier Deployment Topology

DisasterGuard is architected to run permanently on **free-tier cloud infrastructure**:
- **Presentation Tier:** **Vercel Hobby** (React/Vite SPA with `vercel.json` rewrites and free SSL).
- **Orchestration Tier:** **Render Free Web Service** (Node.js backend running `npm run start:prod`).
- **Scientific ML Tier:** **Koyeb Free Tier** or **Hugging Face Spaces** (Python 3.11 Docker container).
- **Persistence Tier:** **Supabase PostgreSQL** (500 MB free storage, Asia-Pacific Tokyo region).
- **Authentication & Push:** **Firebase Spark Plan** (Free Auth and FCM HTTP v1 messaging).

---

## 15. Known Limitations & Hardware Constraints

1. **Android SMS Gateway Local LAN Isolation:** The Moto G85 Android device runs on a private Wi-Fi network (`10.4.1.2:8080`). In public cloud deployments, SMS dispatch remains safely in `TEST_MODE` unless connected via an encrypted **Tailscale** private mesh network.
2. **Render Free-Tier Cold Starts:** Free Render web services automatically sleep after 15 minutes of inactivity. The first request after sleep experiences a 30–50 second container spin-up delay.
3. **Supabase 7-Day Inactivity Pause:** Free Supabase projects pause after 7 consecutive days of zero database queries. Regular demonstration logins automatically reset this timer.
4. **Android Mobile Browser Web Push Postponed:** Physical Web Push testing on the Moto G85 mobile browser is explicitly postponed due to temporary device unavailability. Windows desktop push notifications via FCM HTTP v1 are fully verified and operational.

---

## 16. Academic Disclaimer & License

### Academic & Research Disclaimer
DisasterGuard — Assam Early Warning & Relief Command is an academic research prototype engineered for demonstration, algorithmic benchmarking, and scientific evaluation. It is **NOT** a certified disaster relief agency command center or statutory public warning service.

The authors and contributors accept no liability for decisions made or actions taken based on simulated model outputs. Always rely on official directives issued by the **Assam State Disaster Management Authority (ASDMA)** and local District Emergency Operations Centres (DEOC).

### License
This project is open-sourced under the **MIT License**. See the [LICENSE](LICENSE) file for details.
