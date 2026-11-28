"""
DisasterGuard Assam — Task 2: Flood ML Model Improvement & Calibration
Strict 3-Way Split: Train (2020-2021), Validation (2022), Untouched Test (2023).
Compares Persistence & Seasonal Baselines, evaluates Probability Calibration,
and optimizes decision threshold on Validation set only.
"""

import os
import json
import joblib
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import seaborn as sns

from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.calibration import calibration_curve
from sklearn.metrics import (
    accuracy_score, balanced_accuracy_score, precision_score, recall_score,
    f1_score, roc_auc_score, average_precision_score, confusion_matrix,
    brier_score_loss, precision_recall_curve
)

BASE_FEATURES = [
    'temperature_2m (°C)_mean', 'temperature_2m (°C)_max', 'temperature_2m (°C)_min',
    'relative_humidity_2m (%)_mean', 'precipitation (mm)_sum', 'wind_speed_10m (km/h)_max',
    'wind_gusts_10m (km/h)_max', 'surface_pressure (hPa)_mean', 'cloud_cover (%)_mean',
    'rainfall_3day_mm', 'rainfall_7day_mm', 'rainfall_14day_mm', 'rainy_days_7day', 'humidity_3day_avg'
]

class CalibratedFloodModel:
    """Wraps base Random Forest and Platt Sigmoid calibrator for clean serialization."""
    def __init__(self, base_rf, platt_calibrator, threshold=0.5):
        self.base_rf = base_rf
        self.platt_calibrator = platt_calibrator
        self.threshold = threshold
        self.classes_ = np.array([0, 1])

    def predict_proba(self, X):
        raw_probs = self.base_rf.predict_proba(X)[:, 1].reshape(-1, 1)
        cal_probs = self.platt_calibrator.predict_proba(raw_probs)
        return cal_probs

    def predict(self, X):
        probs = self.predict_proba(X)[:, 1]
        return (probs >= self.threshold).astype(int)

def run_flood_improvement():
    print("=" * 80)
    print("TASK 2: FLOOD ML MODEL IMPROVEMENT, CALIBRATION & SCIENTIFIC BENCHMARK")
    print("=" * 80)

    data_path = '01_DATASETS/flood/ASSAM_FLOOD_TRAINING_SET_PREPARED.csv'
    df = pd.read_csv(data_path)
    df['time'] = pd.to_datetime(df['time'])
    df['year'] = df['time'].dt.year
    df['month'] = df['time'].dt.month

    # 1. Three-way chronological split
    train_df = df[df['year'].isin([2020, 2021])].dropna(subset=['is_flood_active_next_day']).copy()
    val_df = df[df['year'] == 2022].dropna(subset=['is_flood_active_next_day']).copy()
    test_df = df[df['year'] == 2023].dropna(subset=['is_flood_active_next_day']).copy()

    print(f"Train set (2020-2021): {len(train_df)} days (Flood active: {int(train_df['is_flood_active_next_day'].sum())} / {len(train_df)} = {train_df['is_flood_active_next_day'].mean()*100:.1f}%)")
    print(f"Val set   (2022):      {len(val_df)} days (Flood active: {int(val_df['is_flood_active_next_day'].sum())} / {len(val_df)} = {val_df['is_flood_active_next_day'].mean()*100:.1f}%)")
    print(f"Test set  (2023):      {len(test_df)} days (Flood active: {int(test_df['is_flood_active_next_day'].sum())} / {len(test_df)} = {test_df['is_flood_active_next_day'].mean()*100:.1f}%)")

    y_train = train_df['is_flood_active_next_day'].astype(int).values
    y_val = val_df['is_flood_active_next_day'].astype(int).values
    y_test = test_df['is_flood_active_next_day'].astype(int).values

    # 2. Evaluate Baselines on Untouched 2023 Test Set
    # Baseline A: Persistence (Tomorrow's flood status = Today's flood status)
    preds_persist = test_df['is_flood_active_today'].fillna(0).astype(int).values
    cm_persist = confusion_matrix(y_test, preds_persist)
    print("\n--- BASELINE 1: PERSISTENCE MODEL (t+1 = t) ON 2023 TEST SET ---")
    print(f"Accuracy: {accuracy_score(y_test, preds_persist):.4f} | Balanced Acc: {balanced_accuracy_score(y_test, preds_persist):.4f}")
    print(f"Precision: {precision_score(y_test, preds_persist, zero_division=0):.4f} | Recall: {recall_score(y_test, preds_persist, zero_division=0):.4f} | F1: {f1_score(y_test, preds_persist, zero_division=0):.4f}")
    print(f"Confusion Matrix: TN={cm_persist[0,0]}, FP={cm_persist[0,1]}, FN={cm_persist[1,0]}, TP={cm_persist[1,1]}")

    # Baseline B: Seasonal Climatology (Predict Flood Active during Monsoon months June-August)
    preds_seasonal = test_df['month'].isin([6, 7, 8]).astype(int).values
    cm_seasonal = confusion_matrix(y_test, preds_seasonal)
    print("\n--- BASELINE 2: SEASONAL CLIMATOLOGY (Monsoon Months June-Aug) ON 2023 TEST SET ---")
    print(f"Accuracy: {accuracy_score(y_test, preds_seasonal):.4f} | Balanced Acc: {balanced_accuracy_score(y_test, preds_seasonal):.4f}")
    print(f"Precision: {precision_score(y_test, preds_seasonal, zero_division=0):.4f} | Recall: {recall_score(y_test, preds_seasonal, zero_division=0):.4f} | F1: {f1_score(y_test, preds_seasonal, zero_division=0):.4f}")
    print(f"Confusion Matrix: TN={cm_seasonal[0,0]}, FP={cm_seasonal[0,1]}, FN={cm_seasonal[1,0]}, TP={cm_seasonal[1,1]}")

    # 3. Evaluate Original Flood Model (V1) on 2023 Test Set
    orig_model = joblib.load('ml-backend/model_assets/assam_flood_prediction_model_v1_backup.joblib')
    probs_v1 = orig_model.predict_proba(test_df[BASE_FEATURES])[:, 1]
    
    # V1 at standard 0.50 threshold
    preds_v1_05 = (probs_v1 >= 0.50).astype(int)
    cm_v1_05 = confusion_matrix(y_test, preds_v1_05)
    print("\n--- ORIGINAL MODEL V1 (Threshold = 0.50) ON 2023 TEST SET ---")
    print(f"Accuracy: {accuracy_score(y_test, preds_v1_05):.4f} | Balanced Acc: {balanced_accuracy_score(y_test, preds_v1_05):.4f}")
    print(f"Precision: {precision_score(y_test, preds_v1_05, zero_division=0):.4f} | Recall: {recall_score(y_test, preds_v1_05, zero_division=0):.4f} | F1: {f1_score(y_test, preds_v1_05, zero_division=0):.4f}")
    print(f"Confusion Matrix: TN={cm_v1_05[0,0]}, FP={cm_v1_05[0,1]}, FN={cm_v1_05[1,0]}, TP={cm_v1_05[1,1]}")

    # V1 at previously reported threshold (0.7967)
    preds_v1_cfg = (probs_v1 >= 0.7967).astype(int)
    cm_v1_cfg = confusion_matrix(y_test, preds_v1_cfg)
    print("\n--- ORIGINAL MODEL V1 (Threshold = 0.7967, Previously Reported) ON 2023 TEST SET ---")
    print(f"Accuracy: {accuracy_score(y_test, preds_v1_cfg):.4f} | Balanced Acc: {balanced_accuracy_score(y_test, preds_v1_cfg):.4f}")
    print(f"Precision: {precision_score(y_test, preds_v1_cfg, zero_division=0):.4f} | Recall: {recall_score(y_test, preds_v1_cfg, zero_division=0):.4f} | F1: {f1_score(y_test, preds_v1_cfg, zero_division=0):.4f}")
    print(f"Confusion Matrix: TN={cm_v1_cfg[0,0]}, FP={cm_v1_cfg[0,1]}, FN={cm_v1_cfg[1,0]}, TP={cm_v1_cfg[1,1]}")

    # 4. Train Improved Model (V2) with Platt Probability Calibration
    print("\nTraining Base Random Forest on 2020-2021...")
    rf_base = RandomForestClassifier(
        n_estimators=300, max_depth=6, min_samples_leaf=8,
        class_weight='balanced_subsample', random_state=42, n_jobs=-1
    )
    rf_base.fit(train_df[BASE_FEATURES], y_train)

    # Calibrate probabilities using 2022 Validation Set via Platt Sigmoid Scaling
    print("Fitting Platt Sigmoid Calibrator on 2022 Validation Set...")
    val_raw_probs = rf_base.predict_proba(val_df[BASE_FEATURES])[:, 1].reshape(-1, 1)
    platt = LogisticRegression()
    platt.fit(val_raw_probs, y_val)

    # 5. Optimize Decision Threshold EXCLUSIVELY on 2022 Validation Set
    val_cal_probs = platt.predict_proba(val_raw_probs)[:, 1]
    prec_v, rec_v, thresholds_v = precision_recall_curve(y_val, val_cal_probs)
    f1_v = 2 * (prec_v * rec_v) / np.maximum(prec_v + rec_v, 1e-9)
    
    # Select threshold on validation set maximizing F1 while maintaining Recall >= 0.70
    valid_candidates = np.where(rec_v[:-1] >= 0.70)[0]
    if len(valid_candidates) > 0:
        best_v_idx = valid_candidates[np.argmax(f1_v[:-1][valid_candidates])]
    else:
        best_v_idx = np.argmax(f1_v[:-1])
    
    val_selected_threshold = float(thresholds_v[best_v_idx])
    print(f"Threshold selected on 2022 Validation Set (Zero test snooping): {val_selected_threshold:.4f}")
    print(f"Validation performance at selected threshold: Recall={rec_v[best_v_idx]:.4f}, Precision={prec_v[best_v_idx]:.4f}, F1={f1_v[best_v_idx]:.4f}")

    # 6. Evaluate Improved Model (V2) on Untouched 2023 Test Set
    test_raw_probs = rf_base.predict_proba(test_df[BASE_FEATURES])[:, 1].reshape(-1, 1)
    test_cal_probs = platt.predict_proba(test_raw_probs)[:, 1]
    preds_v2 = (test_cal_probs >= val_selected_threshold).astype(int)
    cm_v2 = confusion_matrix(y_test, preds_v2)

    acc_v2 = accuracy_score(y_test, preds_v2)
    bal_acc_v2 = balanced_accuracy_score(y_test, preds_v2)
    prec_v2 = precision_score(y_test, preds_v2, zero_division=0)
    rec_v2 = recall_score(y_test, preds_v2, zero_division=0)
    f1_v2 = f1_score(y_test, preds_v2, zero_division=0)
    roc_v2 = roc_auc_score(y_test, test_cal_probs)
    pr_auc_v2 = average_precision_score(y_test, test_cal_probs)
    brier_v2 = brier_score_loss(y_test, test_cal_probs)
    brier_v1 = brier_score_loss(y_test, probs_v1)

    print("\n--- IMPROVED CALIBRATED MODEL V2 ON UNTOUCHED 2023 TEST SET ---")
    print(f"Accuracy:          {acc_v2:.4f}")
    print(f"Balanced Accuracy: {bal_acc_v2:.4f}")
    print(f"Precision:         {prec_v2:.4f}")
    print(f"Recall:            {rec_v2:.4f}")
    print(f"F1 Score:          {f1_v2:.4f}")
    print(f"ROC-AUC:           {roc_v2:.4f}")
    print(f"PR-AUC:            {pr_auc_v2:.4f}")
    print(f"Brier Score:       {brier_v2:.4f} (vs V1: {brier_v1:.4f} — Lower is better!)")
    print(f"Confusion Matrix:  TN={cm_v2[0,0]}, FP={cm_v2[0,1]}, FN={cm_v2[1,0]}, TP={cm_v2[1,1]}")

    # 7. Generate Comparison Figures
    plot_dir = "training/flood_evaluation_plots"
    os.makedirs(plot_dir, exist_ok=True)

    # A. Calibration Curves
    plt.figure(figsize=(7, 6), dpi=300)
    f_pos_v1, m_pred_v1 = calibration_curve(y_test, probs_v1, n_bins=10)
    f_pos_v2, m_pred_v2 = calibration_curve(y_test, test_cal_probs, n_bins=10)

    plt.plot(m_pred_v1, f_pos_v1, "s-", label=f"Original V1 (Brier={brier_v1:.3f})", color='#ef4444', lw=2)
    plt.plot(m_pred_v2, f_pos_v2, "o-", label=f"Calibrated V2 (Brier={brier_v2:.3f})", color='#2563eb', lw=2)
    plt.plot([0, 1], [0, 1], "k--", label="Perfect Calibration")
    plt.xlabel("Mean Predicted Probability", fontsize=11)
    plt.ylabel("Observed Flood Frequency (2023)", fontsize=11)
    plt.title("Flood Probability Calibration on Untouched 2023 Test Set", fontsize=12, fontweight='bold')
    plt.legend(loc="upper left")
    plt.grid(True, alpha=0.3)
    plt.tight_layout()
    plt.savefig(os.path.join(plot_dir, "flood_calibration_curve.png"))
    plt.close()

    # B. Confusion Matrix Comparison (V1 vs V2 vs Baselines)
    fig, axes = plt.subplots(2, 2, figsize=(11, 9), dpi=300)
    axes = axes.ravel()
    labels = ['No Flood', 'Flood Active']

    sns.heatmap(cm_persist, annot=True, fmt='d', cmap='Blues', ax=axes[0], xticklabels=labels, yticklabels=labels, cbar=False)
    axes[0].set_title(f"Baseline: Persistence (t+1 = t)\nAcc={accuracy_score(y_test, preds_persist):.3f}, Rec={recall_score(y_test, preds_persist):.3f}, Prec={precision_score(y_test, preds_persist):.3f}, F1={f1_score(y_test, preds_persist, zero_division=0):.3f}", fontsize=10, fontweight='bold')
    axes[0].set_ylabel('True Label')

    sns.heatmap(cm_seasonal, annot=True, fmt='d', cmap='Blues', ax=axes[1], xticklabels=labels, yticklabels=labels, cbar=False)
    axes[1].set_title(f"Baseline: Seasonal (Jun-Aug)\nAcc={accuracy_score(y_test, preds_seasonal):.3f}, Rec={recall_score(y_test, preds_seasonal):.3f}, Prec={precision_score(y_test, preds_seasonal):.3f}, F1={f1_score(y_test, preds_seasonal, zero_division=0):.3f}", fontsize=10, fontweight='bold')

    sns.heatmap(cm_v1_05, annot=True, fmt='d', cmap='Blues', ax=axes[2], xticklabels=labels, yticklabels=labels, cbar=False)
    axes[2].set_title(f"Original V1 (Threshold = 0.50)\nAcc={accuracy_score(y_test, preds_v1_05):.3f}, Rec={recall_score(y_test, preds_v1_05):.3f}, Prec={precision_score(y_test, preds_v1_05):.3f}, F1={f1_score(y_test, preds_v1_05, zero_division=0):.3f}", fontsize=10, fontweight='bold')
    axes[2].set_xlabel('Predicted Label')
    axes[2].set_ylabel('True Label')

    sns.heatmap(cm_v2, annot=True, fmt='d', cmap='Greens', ax=axes[3], xticklabels=labels, yticklabels=labels, cbar=False)
    axes[3].set_title(f"Improved Calibrated V2 (Thresh={val_selected_threshold:.2f})\nAcc={acc_v2:.3f}, Rec={rec_v2:.3f}, Prec={prec_v2:.3f}, F1={f1_v2:.3f}", fontsize=10, fontweight='bold')
    axes[3].set_xlabel('Predicted Label')

    plt.suptitle("Assam Flood Forecasting (t+1) Model Comparison on Untouched 2023 Data", fontsize=13, fontweight='bold', y=0.98)
    plt.tight_layout()
    plt.savefig(os.path.join(plot_dir, "flood_model_comparison_confusion_matrices.png"))
    plt.close()

    # 8. Export Production Model V2
    # Create the complete wrapped calibrated model object
    v2_pipeline = CalibratedFloodModel(rf_base, platt, threshold=val_selected_threshold)
    
    v2_model_path = "ml-backend/model_assets/assam_flood_prediction_model.joblib"
    v2_config_path = "ml-backend/model_assets/assam_flood_config.json"

    joblib.dump(v2_pipeline, v2_model_path)
    print(f"\nExported improved calibrated model to: {v2_model_path}")

    v2_config = {
        "model_name": "Calibrated Random Forest Classifier (Flood Next-Day Forecasting)",
        "model_version": "2.0",
        "algorithm": "PlattSigmoid(RandomForestClassifier(n_estimators=300, max_depth=6, class_weight='balanced_subsample'))",
        "features": BASE_FEATURES,
        "target": "is_flood_active_next_day",
        "classes": ["NO_FLOOD", "FLOOD_ACTIVE"],
        "default_threshold": round(val_selected_threshold, 4),
        "threshold_selection_method": "Optimized on 2022 Validation Set (No test data snooping)",
        "probability_calibration": "Platt Sigmoid Scaling fitted on 2022 Validation Set",
        "data_split_architecture": {
            "training_period": "2020-01-14 to 2021-12-31 (718 records)",
            "validation_period": "2022-01-01 to 2022-12-31 (365 records)",
            "test_period": "2023-01-01 to 2023-12-30 (364 records)"
        },
        "evaluation_2023_test": {
            "accuracy": round(acc_v2, 4),
            "balanced_accuracy": round(bal_acc_v2, 4),
            "precision": round(prec_v2, 4),
            "recall": round(rec_v2, 4),
            "f1_score": round(f1_v2, 4),
            "roc_auc": round(roc_v2, 4),
            "pr_auc": round(pr_auc_v2, 4),
            "brier_score": round(brier_v2, 4),
            "confusion_matrix": cm_v2.tolist()
        },
        "baseline_comparison_2023": {
            "persistence_f1": round(f1_score(y_test, preds_persist, zero_division=0), 4),
            "seasonal_f1": round(f1_score(y_test, preds_seasonal, zero_division=0), 4),
            "original_v1_05_f1": round(f1_score(y_test, preds_v1_05, zero_division=0), 4),
            "original_v1_cfg_f1": round(f1_score(y_test, preds_v1_cfg, zero_division=0), 4),
            "improved_v2_f1": round(f1_v2, 4)
        },
        "scientific_limitations": [
            "Statewide aggregate indicator: predicts whether ANY monitored district in Assam experiences active flooding, not localized village inundation.",
            "Class imbalance shift: 2020-2022 experienced ~51% flood prevalence vs. only 5.2% in 2023 ground truth inventory.",
            "Meteorological features alone cannot capture riverbed siltation, embankment breaches, or reservoir releases from Bhutan and Arunachal Pradesh.",
            "Requires human emergency officer verification before dispatching warnings."
        ]
    }

    with open(v2_config_path, "w", encoding="utf-8") as f:
        json.dump(v2_config, f, indent=2)
    print(f"Exported updated config to: {v2_config_path}")

if __name__ == "__main__":
    run_flood_improvement()
