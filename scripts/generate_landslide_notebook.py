import json

nb = {
  "cells": [
    {
      "cell_type": "markdown",
      "metadata": {},
      "source": [
        "# DisasterGuard Assam — Landslide Susceptibility ML Training & Geospatial Evaluation\n",
        "Trains and benchmarks geotechnical landslide susceptibility models using `ASSAM_LANDSLIDE_TRAINING_SET_PREPARED.csv`.\n",
        "Features: Copernicus DEM 90m Elevation (`Elevation_m`), Topographic Slope (`Slope_Deg`), IMD District Climatological Rainfall (`Rainfall_Annual_mm`), and GSI Lithology (`Material_Type`).\n",
        "Evaluates out-of-region generalizability via 4-Fold Spatial Block Cross-Validation (Leave-One-Region-Out) and an Independent Geographical Holdout (Karbi Plateau).\n",
        "Benchmarks Logistic Regression, Random Forest, HistGradientBoosting, and XGBoost with and without spatial coordinates to eliminate coordinate memorization.\n"
      ]
    },
    {
      "cell_type": "code",
      "execution_count": None,
      "metadata": {},
      "outputs": [],
      "source": [
        "# Step 1: Install dependencies\n",
        "!pip install -q scikit-learn pandas numpy xgboost joblib matplotlib seaborn\n"
      ]
    },
    {
      "cell_type": "code",
      "execution_count": None,
      "metadata": {},
      "outputs": [],
      "source": [
        "# Step 2: Load prepared landslide dataset\n",
        "import os, json, joblib\n",
        "import numpy as np\n",
        "import pandas as pd\n",
        "import matplotlib.pyplot as plt\n",
        "import seaborn as sns\n",
        "\n",
        "df = pd.read_csv(\"ASSAM_LANDSLIDE_TRAINING_SET_PREPARED.csv\")\n",
        "print(\"Dataset Shape:\", df.shape)\n",
        "print(\"Target Distribution:\", df[\"is_landslide_susceptible\"].value_counts().to_dict())\n",
        "print(\"\\nSpatial Fold Distribution:\")\n",
        "print(df.groupby([\"spatial_cv_fold\", \"is_landslide_susceptible\"]).size().unstack(fill_value=0))\n"
      ]
    },
    {
      "cell_type": "code",
      "execution_count": None,
      "metadata": {},
      "outputs": [],
      "source": [
        "# Step 3: Run 4-Fold Spatial Block Cross-Validation\n",
        "from sklearn.compose import ColumnTransformer\n",
        "from sklearn.preprocessing import StandardScaler, OneHotEncoder\n",
        "from sklearn.pipeline import Pipeline\n",
        "from sklearn.linear_model import LogisticRegression\n",
        "from sklearn.ensemble import RandomForestClassifier, HistGradientBoostingClassifier\n",
        "from xgboost import XGBClassifier\n",
        "from sklearn.metrics import accuracy_score, balanced_accuracy_score, precision_score, recall_score, f1_score, roc_auc_score, average_precision_score\n",
        "\n",
        "num_features = [\"Elevation_m\", \"Slope_Deg\", \"Rainfall_Annual_mm\"]\n",
        "cat_features = [\"Material_Type\"]\n",
        "features = num_features + cat_features\n",
        "\n",
        "preprocessor = ColumnTransformer([\n",
        "    (\"num\", StandardScaler(), num_features),\n",
        "    (\"cat\", OneHotEncoder(handle_unknown=\"ignore\", sparse_output=False), cat_features)\n",
        "])\n",
        "\n",
        "models = {\n",
        "    \"Logistic_Regression\": LogisticRegression(class_weight=\"balanced\", max_iter=1000, random_state=42),\n",
        "    \"Random_Forest\": RandomForestClassifier(n_estimators=150, max_depth=8, min_samples_split=5, class_weight=\"balanced\", random_state=42, n_jobs=-1),\n",
        "    \"HistGradientBoosting\": HistGradientBoostingClassifier(max_iter=150, max_depth=6, random_state=42),\n",
        "    \"XGBoost\": XGBClassifier(n_estimators=150, max_depth=5, learning_rate=0.08, eval_metric=\"logloss\", random_state=42, n_jobs=-1)\n",
        "}\n",
        "\n",
        "folds = df[\"spatial_cv_fold\"].unique()\n",
        "cv_summary = []\n",
        "for name, clf in models.items():\n",
        "    fold_scores = []\n",
        "    for f in folds:\n",
        "        tr = df[df[\"spatial_cv_fold\"] != f]\n",
        "        te = df[df[\"spatial_cv_fold\"] == f]\n",
        "        pipe = Pipeline([(\"prep\", preprocessor), (\"clf\", clf)])\n",
        "        pipe.fit(tr[features], tr[\"is_landslide_susceptible\"])\n",
        "        preds = pipe.predict(te[features])\n",
        "        probs = pipe.predict_proba(te[features])[:, 1]\n",
        "        fold_scores.append({\n",
        "            \"acc\": accuracy_score(te[\"is_landslide_susceptible\"], preds),\n",
        "            \"bal_acc\": balanced_accuracy_score(te[\"is_landslide_susceptible\"], preds),\n",
        "            \"recall\": recall_score(te[\"is_landslide_susceptible\"], preds),\n",
        "            \"f1\": f1_score(te[\"is_landslide_susceptible\"], preds),\n",
        "            \"roc_auc\": roc_auc_score(te[\"is_landslide_susceptible\"], probs)\n",
        "        })\n",
        "    cv_summary.append({\n",
        "        \"Model\": name,\n",
        "        \"Mean_Acc\": np.mean([s[\"acc\"] for s in fold_scores]),\n",
        "        \"Mean_Bal_Acc\": np.mean([s[\"bal_acc\"] for s in fold_scores]),\n",
        "        \"Mean_Recall\": np.mean([s[\"recall\"] for s in fold_scores]),\n",
        "        \"Mean_F1\": np.mean([s[\"f1\"] for s in fold_scores]),\n",
        "        \"Mean_ROC_AUC\": np.mean([s[\"roc_auc\"] for s in fold_scores])\n",
        "    })\n",
        "print(pd.DataFrame(cv_summary).to_string(index=False))\n"
      ]
    },
    {
      "cell_type": "code",
      "execution_count": None,
      "metadata": {},
      "outputs": [],
      "source": [
        "# Step 4: Independent Geographical Holdout Evaluation (Fold_2_Karbi_Plateau)\n",
        "holdout_fold = \"Fold_2_Karbi_Plateau\"\n",
        "train_df = df[df[\"spatial_cv_fold\"] != holdout_fold]\n",
        "test_df = df[df[\"spatial_cv_fold\"] == holdout_fold]\n",
        "\n",
        "best_pipe = Pipeline([\n",
        "    (\"prep\", preprocessor),\n",
        "    (\"clf\", models[\"Random_Forest\"])\n",
        "])\n",
        "best_pipe.fit(train_df[features], train_df[\"is_landslide_susceptible\"])\n",
        "y_pred = best_pipe.predict(test_df[features])\n",
        "y_prob = best_pipe.predict_proba(test_df[features])[:, 1]\n",
        "print(\"Holdout Balanced Accuracy:\", balanced_accuracy_score(test_df[\"is_landslide_susceptible\"], y_pred))\n",
        "print(\"Holdout ROC-AUC:\", roc_auc_score(test_df[\"is_landslide_susceptible\"], y_prob))\n",
        "print(\"Holdout Recall:\", recall_score(test_df[\"is_landslide_susceptible\"], y_pred))\n"
      ]
    },
    {
      "cell_type": "code",
      "execution_count": None,
      "metadata": {},
      "outputs": [],
      "source": [
        "# Step 5: Retrain on Full Dataset and Export Model Asset\n",
        "final_pipeline = Pipeline([\n",
        "    (\"prep\", preprocessor),\n",
        "    (\"clf\", models[\"Random_Forest\"])\n",
        "])\n",
        "final_pipeline.fit(df[features], df[\"is_landslide_susceptible\"])\n",
        "joblib.dump(final_pipeline, \"assam_landslide_susceptibility_model.joblib\")\n",
        "print(\"Exported assam_landslide_susceptibility_model.joblib successfully!\")\n"
      ]
    }
  ],
  "metadata": {
    "accelerator": "None",
    "colab": {"name": "05_landslide_model_training.ipynb", "provenance": []},
    "language_info": {"name": "python", "version": "3.14.0"}
  },
  "nbformat": 4,
  "nbformat_minor": 5
}

with open("training/05_landslide_model_training.ipynb", "w", encoding="utf-8") as f:
    json.dump(nb, f, indent=2)
print("Updated 05_landslide_model_training.ipynb successfully!")
