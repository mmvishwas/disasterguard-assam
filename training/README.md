# DisasterGuard Assam — Google Colab ML Training Suite

This directory contains standalone, reproducible Jupyter notebooks designed for **Google Colab (Free CPU Runtime)** to train, evaluate, and export machine learning models for DisasterGuard Assam.

---

## 📁 Notebook Suite Overview

| Notebook | Purpose | Key Algorithms & Methods | Target Variable |
| :--- | :--- | :--- | :--- |
| [`01_rainfall_model_evaluation.ipynb`](./01_rainfall_model_evaluation.ipynb) | Audits and validates the existing 500-tree Random Forest alert model. | Confusion Matrix, ROC-AUC, PR Curves, Permutation Importance | `rainfall_alert` (LOW, MODERATE, HIGH) |
| [`02_flood_dataset_preprocessing.ipynb`](./02_flood_dataset_preprocessing.ipynb) | Joins daily weather features with 916 verified IMD/CWC flood disaster events. | Temporal alignment, Rolling Multi-Day Aggregations, Missing Data Audit | `is_flood_active` (0 / 1), `flood_severity_class` |
| [`03_flood_model_training.ipynb`](./03_flood_model_training.ipynb) | Trains Random Forest & XGBoost classifiers with TimeSeriesSplit CV. | Time-series cross-validation (5 folds), Cost-sensitive learning, Threshold tuning | `is_flood_active` (Binary ground truth) |
| [`04_landslide_dataset_preprocessing.ipynb`](./04_landslide_dataset_preprocessing.ipynb) | Implements presence-background sampling with 2km spatial buffer exclusion. | Spatial stratification, Alluvial baseline vs Steep terrain sampling | `is_landslide_susceptible` (0 / 1) |
| [`05_landslide_model_training.ipynb`](./05_landslide_model_training.ipynb) | Trains geotechnical susceptibility models using Spatial Block Cross-Validation. | Spatial K-Fold by district (Dima Hasao, Karbi, Kamrup, Barak Valley), SHAP interpretation | `is_landslide_susceptible` (0 / 1) |

---

## 🛠️ Environment & Prerequisites

All notebooks run on Google Colab's standard **Free Tier CPU Runtime** with zero required paid APIs or services.

### Installation in Colab
At the top of each notebook, run:
```bash
!pip install -q scikit-learn==1.6.1 pandas numpy xgboost joblib matplotlib seaborn
```

---

## 📥 Dataset Upload & Preparation

To train on Google Colab:
1. Open Google Colab: [colab.research.google.com](https://colab.research.google.com).
2. Upload the notebook.
3. In the Colab file browser (left panel), upload the required CSV datasets from the project's `01_DATASETS/` folder:
   - `01_DATASETS/flood/ASSAM_FLOOD_TRAINING_SET_PREPARED.csv` (or `ASSAM_FLOOD_FEATURES_CLEANED.csv` and `ASSAM_HISTORICAL_FLOOD_EVENTS_GROUND_TRUTH.csv`)
   - `01_DATASETS/landslide/ASSAM_LANDSLIDE_TRAINING_SET_PREPARED.csv` (or `ASSAM_LANDSLIDE_INVENTORY_CLEANED.csv`)
   - `ml-backend/model_assets/assam_rainfall_alert_model.joblib` and `config.json`

---

## 📦 Model Export & Microservice Integration

When training completes in Notebook 03 or 05:
1. The notebook will save the trained model artifact as a `.joblib` file and export an accompanying `config.json` containing:
   - Feature column names in exact order
   - Optimal probability threshold (tuned on validation set for high recall)
   - Cross-validation performance metrics (Precision, Recall, F1, ROC-AUC)
2. Download the `.joblib` and `config.json` files from Colab.
3. Place them in `ml-backend/model_assets/`:
   - `ml-backend/model_assets/assam_flood_prediction_model.joblib`
   - `ml-backend/model_assets/assam_flood_config.json`
   - `ml-backend/model_assets/assam_landslide_susceptibility_model.joblib`
   - `ml-backend/model_assets/assam_landslide_config.json`
4. The FastAPI service (`ml-backend/app/main.py`) will automatically serve them via `/api/v1/predict/flood` and `/api/v1/predict/landslide`.
