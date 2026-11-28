"""
DisasterGuard Assam — Task 1: Rainfall ML Model Validation Script
Evaluates model integrity, tree counts, temporal leakage, and chronological vs random split.
"""

import json
import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score, balanced_accuracy_score, precision_score, recall_score,
    f1_score, confusion_matrix, classification_report
)
from sklearn.model_selection import train_test_split, TimeSeriesSplit

def validate_rainfall_model():
    print("=" * 80)
    print("TASK 1: RAINFALL ML MODEL SCIENTIFIC VALIDATION")
    print("=" * 80)

    model_path = "ml-backend/model_assets/assam_rainfall_alert_model.joblib"
    config_path = "ml-backend/model_assets/assam_rainfall_alert_config.json"
    data_path = "01_DATASETS/flood/ASSAM_RAINFALL_ALERT_CLEANED.csv"

    # 1. Load model and config
    model = joblib.load(model_path)
    with open(config_path, "r", encoding="utf-8") as f:
        config = json.load(f)

    print(f"Model Class: {type(model).__name__}")
    print(f"Trees (n_estimators parameter): {model.n_estimators}")
    print(f"Actual estimators in forest: {len(model.estimators_)}")
    print(f"Max depth: {model.max_depth}")
    print(f"Classes: {model.classes_}")
    print(f"Reported config accuracy: {config['evaluation']['accuracy']:.4f}")
    print(f"Reported config balanced accuracy: {config['evaluation']['balanced_accuracy']:.4f}")
    print(f"Reported config macro F1: {config['evaluation']['macro_f1']:.4f}")

    # 2. Load dataset
    df = pd.read_csv(data_path)
    df['time'] = pd.to_datetime(df['time'])
    df = df.sort_values('time').reset_index(drop=True)
    df = df.dropna(subset=['rainfall_alert'] + config['features']).copy()
    
    print(f"\nDataset size: {len(df)} records ({df['time'].min().date()} to {df['time'].max().date()})")
    print(f"Target distribution:\n{df['rainfall_alert'].value_counts().to_dict()}")

    X = df[config['features']]
    y = df['rainfall_alert']

    # 3. Test Random Split (evaluating original training methodology)
    X_train_rnd, X_test_rnd, y_train_rnd, y_test_rnd = train_test_split(
        X, y, test_size=0.20, random_state=42, stratify=y
    )
    
    y_pred_rnd = model.predict(X_test_rnd)
    print("\n--- REPRODUCING ORIGINAL METHODOLOGY (Random 80/20 Stratified Split) ---")
    print(f"Random Split Accuracy:          {accuracy_score(y_test_rnd, y_pred_rnd):.4f}")
    print(f"Random Split Balanced Accuracy: {balanced_accuracy_score(y_test_rnd, y_pred_rnd):.4f}")
    print(f"Random Split Macro F1:          {f1_score(y_test_rnd, y_pred_rnd, average='macro'):.4f}")
    print("\nConfusion Matrix (Random Split):")
    print(pd.DataFrame(
        confusion_matrix(y_test_rnd, y_pred_rnd, labels=model.classes_),
        index=[f"True_{c}" for c in model.classes_],
        columns=[f"Pred_{c}" for c in model.classes_]
    ))

    # 4. Chronological Validation (Evaluating Temporal Generalization)
    # Train: 2020 to ~mid 2025 (first 80%), Test: Last 20% (~2025-2026)
    n_train = int(len(df) * 0.80)
    train_df = df.iloc[:n_train].copy()
    test_df = df.iloc[n_train:].copy()

    X_train_chrono, y_train_chrono = train_df[config['features']], train_df['rainfall_alert']
    X_test_chrono, y_test_chrono = test_df[config['features']], test_df['rainfall_alert']

    print("\n--- STRICT CHRONOLOGICAL EVALUATION (Train 2020-mid 2025, Test mid 2025-2026) ---")
    print(f"Training period: {train_df['time'].min().date()} to {train_df['time'].max().date()} ({len(train_df)} rows)")
    print(f"Testing period:  {test_df['time'].min().date()} to {test_df['time'].max().date()} ({len(test_df)} rows)")
    print(f"Test target counts:\n{y_test_chrono.value_counts().to_dict()}")

    y_pred_chrono = model.predict(X_test_chrono)
    print(f"\nChronological Accuracy:          {accuracy_score(y_test_chrono, y_pred_chrono):.4f}")
    print(f"Chronological Balanced Accuracy: {balanced_accuracy_score(y_test_chrono, y_pred_chrono):.4f}")
    print(f"Chronological Macro F1:          {f1_score(y_test_chrono, y_pred_chrono, average='macro'):.4f}")
    print("\nConfusion Matrix (Chronological Test):")
    print(pd.DataFrame(
        confusion_matrix(y_test_chrono, y_pred_chrono, labels=model.classes_),
        index=[f"True_{c}" for c in model.classes_],
        columns=[f"Pred_{c}" for c in model.classes_]
    ))

    # 5. Threshold Analysis for HIGH Alert (Config specifies high_probability_threshold: 0.1)
    probs_chrono = model.predict_proba(X_test_chrono)
    high_idx = list(model.classes_).index('HIGH')
    high_probs = probs_chrono[:, high_idx]
    y_true_high = (y_test_chrono == 'HIGH').astype(int)

    for thresh in [0.05, 0.10, 0.20, 0.30, 0.50]:
        y_pred_high = (high_probs >= thresh).astype(int)
        cm_high = confusion_matrix(y_true_high, y_pred_high)
        tn, fp, fn, tp = cm_high.ravel() if cm_high.shape == (2, 2) else (cm_high[0, 0], 0, 0, 0)
        rec = recall_score(y_true_high, y_pred_high, zero_division=0)
        prec = precision_score(y_true_high, y_pred_high, zero_division=0)
        f1 = f1_score(y_true_high, y_pred_high, zero_division=0)
        print(f"Threshold {thresh:.2f}: TP={tp}, FP={fp}, FN={fn}, TN={tn} | Recall={rec:.4f}, Prec={prec:.4f}, F1={f1:.4f}")

    # 6. TimeSeriesSplit (5-fold with gap)
    print("\n--- 5-FOLD PURGED TIME-SERIES CROSS-VALIDATION ---")
    tscv = TimeSeriesSplit(n_splits=5, gap=14)
    fold_scores = []
    for f_idx, (tr_idx, val_idx) in enumerate(tscv.split(X)):
        X_val, y_val = X.iloc[val_idx], y.iloc[val_idx]
        y_val_pred = model.predict(X_val)
        acc = accuracy_score(y_val, y_val_pred)
        bal_acc = balanced_accuracy_score(y_val, y_val_pred)
        f1_m = f1_score(y_val, y_val_pred, average='macro', zero_division=0)
        fold_scores.append((acc, bal_acc, f1_m))
        print(f"  Fold {f_idx+1}: Accuracy={acc:.4f}, Balanced_Acc={bal_acc:.4f}, Macro_F1={f1_m:.4f}")
    
    mean_acc = np.mean([s[0] for s in fold_scores])
    mean_bal = np.mean([s[1] for s in fold_scores])
    mean_f1 = np.mean([s[2] for s in fold_scores])
    print(f"\nMean TimeSeriesSplit Accuracy: {mean_acc:.4f}, Balanced Acc: {mean_bal:.4f}, Macro F1: {mean_f1:.4f}")

if __name__ == "__main__":
    validate_rainfall_model()
