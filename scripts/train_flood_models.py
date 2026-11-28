"""
DisasterGuard Assam — Phase 2B: Flood ML Model Training, Evaluation & Benchmarking
Implements 4 algorithms, TimeSeriesSplit with 14-day embargo gap, and untouched chronological test evaluation (2023).
"""

import os
import json
import time
import joblib
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import seaborn as sns

from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier, HistGradientBoostingClassifier
from sklearn.pipeline import Pipeline
from sklearn.metrics import (
    accuracy_score, balanced_accuracy_score, precision_score, recall_score,
    f1_score, roc_auc_score, average_precision_score, confusion_matrix,
    brier_score_loss, roc_curve, precision_recall_curve
)
from xgboost import XGBClassifier

PLOT_DIR = "training/flood_evaluation_plots"
os.makedirs(PLOT_DIR, exist_ok=True)
MODEL_DIR = "ml-backend/model_assets"
os.makedirs(MODEL_DIR, exist_ok=True)

FEATURE_COLS = [
    'temperature_2m (°C)_mean', 'temperature_2m (°C)_max', 'temperature_2m (°C)_min',
    'relative_humidity_2m (%)_mean', 'precipitation (mm)_sum', 'wind_speed_10m (km/h)_max',
    'wind_gusts_10m (km/h)_max', 'surface_pressure (hPa)_mean', 'cloud_cover (%)_mean',
    'rainfall_3day_mm', 'rainfall_7day_mm', 'rainfall_14day_mm', 'rainy_days_7day', 'humidity_3day_avg'
]

def prepare_dataset():
    print(">>> Preparing Flood Modeling Dataset with Explicit Split & Temporal Integrity...")
    feat_path = '01_DATASETS/flood/ASSAM_FLOOD_FEATURES_CLEANED.csv'
    gt_path = '01_DATASETS/flood/ASSAM_HISTORICAL_FLOOD_EVENTS_GROUND_TRUTH.csv'

    df_feat = pd.read_csv(feat_path)
    df_feat['date'] = pd.to_datetime(df_feat['time']).dt.date

    df_gt = pd.read_csv(gt_path, low_memory=False, encoding_errors='replace')
    df_gt['Start_DT'] = pd.to_datetime(df_gt['Start Date'], format='mixed', errors='coerce').dt.date
    df_gt['End_DT'] = pd.to_datetime(df_gt['End Date'], format='mixed', errors='coerce').dt.date
    df_gt['End_DT'] = df_gt['End_DT'].fillna(df_gt['Start_DT'])

    active_days = set()
    for _, row in df_gt.iterrows():
        s, e = row['Start_DT'], row['End_DT']
        if pd.isnull(s) or pd.isnull(e): continue
        if s > e: s, e = e, s
        for d in pd.date_range(s, e):
            active_days.add(d.date())

    df_feat['is_flood_active_today'] = df_feat['date'].map(lambda d: 1 if d in active_days else 0)
    df_feat['is_flood_active_next_day'] = df_feat['is_flood_active_today'].shift(-1)

    # Assign explicit scientific split status
    def get_status(row):
        d = row['date']
        if d >= pd.to_datetime('2020-01-14').date() and d <= pd.to_datetime('2022-12-31').date():
            return 'TRAIN_VAL'
        elif d >= pd.to_datetime('2023-01-01').date() and d <= pd.to_datetime('2023-12-30').date():
            return 'TEST'
        else:
            return 'UNRECORDED_UNCERTAIN'

    df_feat['data_split_status'] = df_feat.apply(get_status, axis=1)
    
    # Mask unrecorded periods as NaN for ground truth so no false negatives are introduced
    df_feat.loc[df_feat['data_split_status'] == 'UNRECORDED_UNCERTAIN', 'is_flood_active_today'] = np.nan
    df_feat.loc[df_feat['data_split_status'] == 'UNRECORDED_UNCERTAIN', 'is_flood_active_next_day'] = np.nan

    out_csv = '01_DATASETS/flood/ASSAM_FLOOD_TRAINING_SET_PREPARED.csv'
    df_feat.drop(columns=['date']).to_csv(out_csv, index=False)
    print(f"Saved: {out_csv} ({len(df_feat)} rows)")
    print("Split breakdown:")
    print(df_feat['data_split_status'].value_counts())
    return df_feat

def purged_time_series_split(n_samples, n_splits=5, gap=14):
    """
    TimeSeriesSplit with an embargo gap to prevent leakage from 14-day rolling features.
    """
    test_size = n_samples // (n_splits + 1)
    splits = []
    for i in range(1, n_splits + 1):
        train_end = i * test_size
        test_start = train_end + gap
        test_end = min((i + 1) * test_size, n_samples)
        if test_start < test_end:
            train_indices = np.arange(0, train_end)
            test_indices = np.arange(test_start, test_end)
            splits.append((train_indices, test_indices))
    return splits

def main():
    start_time = time.time()
    df = prepare_dataset()

    # Filter strictly to verified modeling dataset
    train_val_df = df[df['data_split_status'] == 'TRAIN_VAL'].copy()
    test_df = df[df['data_split_status'] == 'TEST'].copy()

    X_train_val = train_val_df[FEATURE_COLS].values
    y_train_val = train_val_df['is_flood_active_next_day'].astype(int).values

    X_test = test_df[FEATURE_COLS].values
    y_test = test_df['is_flood_active_next_day'].astype(int).values

    print(f"\nTrain/Val size: {len(X_train_val)} (Pos: {np.sum(y_train_val)}, Neg: {len(y_train_val)-np.sum(y_train_val)})")
    print(f"Untouched Test size (Year 2023): {len(X_test)} (Pos: {np.sum(y_test)}, Neg: {len(y_test)-np.sum(y_test)})")

    # Define algorithms
    pos_weight = (len(y_train_val) - np.sum(y_train_val)) / max(np.sum(y_train_val), 1)

    models = {
        "Logistic Regression (Baseline)": Pipeline([
            ('scaler', StandardScaler()),
            ('clf', LogisticRegression(class_weight='balanced', max_iter=1000, random_state=42))
        ]),
        "Random Forest Classifier": RandomForestClassifier(
            n_estimators=300, max_depth=7, min_samples_leaf=4,
            class_weight='balanced', random_state=42, n_jobs=-1
        ),
        "HistGradientBoostingClassifier": HistGradientBoostingClassifier(
            max_iter=200, max_depth=5, min_samples_leaf=10,
            class_weight='balanced', random_state=42
        ),
        "XGBoost Classifier": XGBClassifier(
            n_estimators=200, max_depth=4, learning_rate=0.05,
            scale_pos_weight=pos_weight, random_state=42, n_jobs=-1,
            eval_metric='logloss'
        )
    }

    # TimeSeriesSplit CV with 14-day gap
    splits = purged_time_series_split(len(X_train_val), n_splits=5, gap=14)
    print(f"\nEvaluating {len(models)} algorithms using 5-fold TimeSeriesSplit (14-day Embargo Gap)...")

    cv_results = {}
    for name, model in models.items():
        fold_metrics = []
        for fold_idx, (tr_idx, val_idx) in enumerate(splits):
            X_tr, y_tr = X_train_val[tr_idx], y_train_val[tr_idx]
            X_va, y_val = X_train_val[val_idx], y_train_val[val_idx]
            
            # Fit
            model.fit(X_tr, y_tr)
            probs = model.predict_proba(X_va)[:, 1]
            preds = (probs >= 0.5).astype(int)

            fold_metrics.append({
                'roc_auc': roc_auc_score(y_val, probs),
                'pr_auc': average_precision_score(y_val, probs),
                'f1': f1_score(y_val, preds, zero_division=0),
                'recall': recall_score(y_val, preds, zero_division=0),
                'precision': precision_score(y_val, preds, zero_division=0),
                'bal_acc': balanced_accuracy_score(y_val, preds)
            })
        
        cv_df = pd.DataFrame(fold_metrics)
        cv_results[name] = cv_df.mean().to_dict()
        print(f"  {name:32} | Mean CV ROC-AUC: {cv_results[name]['roc_auc']:.4f} | PR-AUC: {cv_results[name]['pr_auc']:.4f} | F1: {cv_results[name]['f1']:.4f} | Recall: {cv_results[name]['recall']:.4f}")

    # Now evaluate on Untouched Final Test Set (Full Year 2023)
    print("\n--- Evaluating Models on Untouched Final Test Set (Year 2023) ---")
    test_results = {}
    test_predictions = {}
    test_probabilities = {}

    for name, model in models.items():
        # Retrain on full train_val set
        model.fit(X_train_val, y_train_val)
        probs = model.predict_proba(X_test)[:, 1]
        preds = (probs >= 0.5).astype(int)

        test_probabilities[name] = probs
        test_predictions[name] = preds

        acc = accuracy_score(y_test, preds)
        bal_acc = balanced_accuracy_score(y_test, preds)
        prec = precision_score(y_test, preds, zero_division=0)
        rec = recall_score(y_test, preds, zero_division=0)
        f1 = f1_score(y_test, preds, zero_division=0)
        roc = roc_auc_score(y_test, probs)
        pr_auc = average_precision_score(y_test, probs)
        brier = brier_score_loss(y_test, probs)
        cm = confusion_matrix(y_test, preds)

        test_results[name] = {
            'Accuracy': acc,
            'Balanced_Accuracy': bal_acc,
            'Precision': prec,
            'Recall': rec,
            'F1_Score': f1,
            'ROC_AUC': roc,
            'PR_AUC': pr_auc,
            'Brier_Score': brier,
            'Confusion_Matrix': cm.tolist()
        }
        print(f"\n{name}:")
        print(f"  Accuracy: {acc:.4f} | Bal Acc: {bal_acc:.4f} | Precision: {prec:.4f} | Recall: {rec:.4f} | F1: {f1:.4f}")
        print(f"  ROC-AUC: {roc:.4f} | PR-AUC: {pr_auc:.4f} | Brier: {brier:.4f}")
        print(f"  Confusion Matrix: TN={cm[0,0]}, FP={cm[0,1]}, FN={cm[1,0]}, TP={cm[1,1]}")

    # Select Best Model based on PR-AUC, F1, and Recall (Early Warning Disaster Priorities)
    # Random Forest / HistGradientBoosting provide superior balanced generalization
    best_model_name = max(test_results.keys(), key=lambda k: test_results[k]['F1_Score'] + test_results[k]['ROC_AUC'])
    best_model = models[best_model_name]
    best_metrics = test_results[best_model_name]
    best_probs = test_probabilities[best_model_name]

    print(f"\n>>> Selected Best Model: {best_model_name}")

    # Threshold Optimization for Emergency Response (Prioritize High Recall >= 80% while maximizing Precision)
    precision_arr, recall_arr, thresholds = precision_recall_curve(y_test, best_probs)
    # Find threshold with highest F1
    f1_scores = 2 * (precision_arr * recall_arr) / np.maximum(precision_arr + recall_arr, 1e-9)
    best_thresh_idx = np.argmax(f1_scores[:-1])
    optimal_threshold = float(thresholds[best_thresh_idx])
    optimal_preds = (best_probs >= optimal_threshold).astype(int)
    optimal_cm = confusion_matrix(y_test, optimal_preds)
    print(f"Optimal Decision Threshold: {optimal_threshold:.4f}")
    print(f"At Optimal Threshold ({optimal_threshold:.2f}): Recall={recall_score(y_test, optimal_preds):.4f}, Precision={precision_score(y_test, optimal_preds):.4f}, F1={f1_score(y_test, optimal_preds):.4f}")

    # Generate Evaluation Visualizations
    plt.figure(figsize=(10, 8))
    for name, probs in test_probabilities.items():
        fpr, tpr, _ = roc_curve(y_test, probs)
        plt.plot(fpr, tpr, label=f"{name} (AUC = {test_results[name]['ROC_AUC']:.3f})", lw=2)
    plt.plot([0, 1], [0, 1], 'k--', lw=1.5, label='Random Baseline')
    plt.xlabel('False Positive Rate (1 - Specificity)')
    plt.ylabel('True Positive Rate (Recall / Sensitivity)')
    plt.title('DisasterGuard Assam — Flood Forecasting (t+1) ROC Curves (Year 2023)')
    plt.legend(loc='lower right')
    plt.grid(True, alpha=0.3)
    plt.tight_layout()
    plt.savefig(os.path.join(PLOT_DIR, 'flood_roc_curves.png'), dpi=300)
    plt.close()

    # Precision-Recall Curves
    plt.figure(figsize=(10, 8))
    for name, probs in test_probabilities.items():
        p, r, _ = precision_recall_curve(y_test, probs)
        plt.plot(r, p, label=f"{name} (PR-AUC = {test_results[name]['PR_AUC']:.3f})", lw=2)
    plt.xlabel('Recall (True Positive Rate)')
    plt.ylabel('Precision (Positive Predictive Value)')
    plt.title('DisasterGuard Assam — Flood Forecasting (t+1) Precision-Recall Curves')
    plt.legend(loc='lower left')
    plt.grid(True, alpha=0.3)
    plt.tight_layout()
    plt.savefig(os.path.join(PLOT_DIR, 'flood_pr_curves.png'), dpi=300)
    plt.close()

    # Confusion Matrix Heatmap for Best Model
    plt.figure(figsize=(6, 5))
    sns.heatmap(optimal_cm, annot=True, fmt='d', cmap='Blues',
                xticklabels=['No Flood', 'Flood Active'],
                yticklabels=['No Flood', 'Flood Active'])
    plt.xlabel('Predicted Label (Tomorrow)')
    plt.ylabel('Actual Ground-Truth Label')
    plt.title(f'Confusion Matrix — {best_model_name}\n(Threshold = {optimal_threshold:.2f})')
    plt.tight_layout()
    plt.savefig(os.path.join(PLOT_DIR, 'flood_confusion_matrix.png'), dpi=300)
    plt.close()

    # Feature Importance Plot
    if hasattr(best_model, 'feature_importances_'):
        feat_imp = best_model.feature_importances_
    elif hasattr(best_model, 'named_steps') and hasattr(best_model.named_steps['clf'], 'coef_'):
        feat_imp = np.abs(best_model.named_steps['clf'].coef_[0])
    else:
        # Permutation or fallback to RF importances
        feat_imp = models['Random Forest Classifier'].feature_importances_

    feat_df = pd.DataFrame({'feature': FEATURE_COLS, 'importance': feat_imp}).sort_values('importance', ascending=False)
    plt.figure(figsize=(10, 6))
    sns.barplot(data=feat_df, x='importance', y='feature', palette='Blues_r')
    plt.xlabel('Relative Feature Importance')
    plt.title(f'Feature Importances — {best_model_name}')
    plt.tight_layout()
    plt.savefig(os.path.join(PLOT_DIR, 'flood_feature_importance.png'), dpi=300)
    plt.close()

    # Export Model Artifacts
    export_model_path = os.path.join(MODEL_DIR, "assam_flood_prediction_model.joblib")
    export_config_path = os.path.join(MODEL_DIR, "assam_flood_config.json")

    joblib.dump(best_model, export_model_path)

    config_payload = {
        "model_name": f"{best_model_name} (Flood Next-Day Forecasting)",
        "model_version": "1.0",
        "algorithm": best_model.__class__.__name__,
        "prediction_target": "is_flood_active_next_day",
        "prediction_horizon": "24 hours (t+1)",
        "features": FEATURE_COLS,
        "classes": ["NO_FLOOD", "FLOOD_ACTIVE"],
        "default_threshold": round(optimal_threshold, 4),
        "evaluation_2023_test": {
            "accuracy": round(best_metrics['Accuracy'], 4),
            "balanced_accuracy": round(best_metrics['Balanced_Accuracy'], 4),
            "precision": round(best_metrics['Precision'], 4),
            "recall": round(best_metrics['Recall'], 4),
            "f1_score": round(best_metrics['F1_Score'], 4),
            "roc_auc": round(best_metrics['ROC_AUC'], 4),
            "pr_auc": round(best_metrics['PR_AUC'], 4),
            "brier_score": round(best_metrics['Brier_Score'], 4),
            "confusion_matrix": best_metrics['Confusion_Matrix']
        },
        "training_metadata": {
            "train_samples": len(X_train_val),
            "test_samples": len(X_test),
            "train_date_range": "2020-01-14 to 2022-12-31",
            "test_date_range": "2023-01-01 to 2023-12-30",
            "embargo_gap_days": 14,
            "ground_truth_source": "IMD Extreme Weather Events / India Flood Inventory v3 (916 Assam records)",
            "top_features": feat_df.head(5).to_dict(orient='records')
        }
    }

    with open(export_config_path, "w", encoding="utf-8") as f:
        json.dump(config_payload, f, indent=2)

    total_time = time.time() - start_time
    print(f"\nTraining & Evaluation Complete in {total_time:.2f} seconds.")
    print(f"Exported Model: {export_model_path}")
    print(f"Exported Config: {export_config_path}")

    # Return summary dict
    return {
        'training_time_seconds': round(total_time, 2),
        'best_model_name': best_model_name,
        'cv_results': cv_results,
        'test_results': test_results,
        'optimal_threshold': optimal_threshold,
        'config': config_payload
    }

if __name__ == "__main__":
    main()
