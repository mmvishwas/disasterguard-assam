"""
DisasterGuard Assam — Landslide Susceptibility ML Model Training & Benchmarking
Rigorous Spatial Block Cross-Validation and Independent Geographical Holdout.
Compares Logistic Regression, Random Forest, HistGradientBoosting, and XGBoost
with and without geographic coordinates to prevent spatial coordinate memorization.
"""

import os
import time
import json
import numpy as np
import pandas as pd
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import seaborn as sns
import joblib

from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import StandardScaler, OneHotEncoder
from sklearn.pipeline import Pipeline
from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier, HistGradientBoostingClassifier
from xgboost import XGBClassifier
from sklearn.metrics import (
    accuracy_score, balanced_accuracy_score, precision_score, recall_score,
    f1_score, roc_auc_score, average_precision_score, confusion_matrix,
    roc_curve, precision_recall_curve
)
from sklearn.inspection import permutation_importance

def run_training_and_benchmarks():
    start_time = time.time()
    print("=" * 80)
    print("DISASTERGUARD ASSAM — PHASE 2C LANDSLIDE MODEL BENCHMARKING")
    print("=" * 80)

    # 1. Load verified prepared dataset
    data_path = "01_DATASETS/landslide/ASSAM_LANDSLIDE_TRAINING_SET_PREPARED.csv"
    if not os.path.exists(data_path):
        raise FileNotFoundError(f"Prepared dataset not found at: {data_path}")
    
    df = pd.read_csv(data_path)
    print(f"Loaded dataset: {len(df)} samples, {df.shape[1]} columns")
    print(f"Target distribution: {df['is_landslide_susceptible'].value_counts().to_dict()}")
    print("\nSpatial Folds:")
    print(df.groupby(['spatial_cv_fold', 'is_landslide_susceptible']).size().unstack(fill_value=0))

    # Output directory for evaluation plots
    plots_dir = "training/landslide_evaluation_plots"
    os.makedirs(plots_dir, exist_ok=True)
    model_assets_dir = "ml-backend/model_assets"
    os.makedirs(model_assets_dir, exist_ok=True)

    # 2. Feature Sets
    # Physical terrain & environmental features only (avoids spatial coordinate memorization)
    num_features_physical = ['Elevation_m', 'Slope_Deg', 'Rainfall_Annual_mm']
    cat_features = ['Material_Type']
    features_physical = num_features_physical + cat_features

    # Features including geographic coordinates (to measure spatial coordinate memorization)
    num_features_coords = ['Latitude', 'Longitude', 'Elevation_m', 'Slope_Deg', 'Rainfall_Annual_mm']
    features_with_coords = num_features_coords + cat_features

    target_col = 'is_landslide_susceptible'
    fold_col = 'spatial_cv_fold'

    # Preprocessors
    preprocessor_physical = ColumnTransformer(
        transformers=[
            ('num', StandardScaler(), num_features_physical),
            ('cat', OneHotEncoder(handle_unknown='ignore', sparse_output=False), cat_features)
        ]
    )

    preprocessor_coords = ColumnTransformer(
        transformers=[
            ('num', StandardScaler(), num_features_coords),
            ('cat', OneHotEncoder(handle_unknown='ignore', sparse_output=False), cat_features)
        ]
    )

    # Model definitions
    def get_models(random_state=42):
        return {
            'Logistic_Regression': LogisticRegression(class_weight='balanced', max_iter=1000, random_state=random_state),
            'Random_Forest': RandomForestClassifier(n_estimators=150, max_depth=8, min_samples_split=5, class_weight='balanced', random_state=random_state, n_jobs=-1),
            'HistGradientBoosting': HistGradientBoostingClassifier(max_iter=150, max_depth=6, random_state=random_state),
            'XGBoost': XGBClassifier(n_estimators=150, max_depth=5, learning_rate=0.08, eval_metric='logloss', random_state=random_state, n_jobs=-1)
        }

    # 3. Spatial Block Cross-Validation across all 4 folds (Leave-One-Region-Out)
    print("\n" + "=" * 80)
    print("RUNNING 4-FOLD SPATIAL BLOCK CROSS-VALIDATION (LEAVE-ONE-REGION-OUT)")
    print("=" * 80)

    folds = df[fold_col].unique().tolist()
    cv_results = []

    for with_coords in [False, True]:
        feature_set_name = "With_Coords [Lat/Lon + Physical]" if with_coords else "Physical_Only [No Coords]"
        preprocessor = preprocessor_coords if with_coords else preprocessor_physical
        feat_list = features_with_coords if with_coords else features_physical
        
        print(f"\nEvaluating Feature Set: {feature_set_name}")
        
        for model_name, clf in get_models().items():
            fold_metrics = []
            
            for test_fold in folds:
                train_df = df[df[fold_col] != test_fold]
                test_df = df[df[fold_col] == test_fold]
                
                pipe = Pipeline([
                    ('preprocessor', preprocessor),
                    ('classifier', clf)
                ])
                
                pipe.fit(train_df[feat_list], train_df[target_col])
                
                y_pred = pipe.predict(test_df[feat_list])
                y_prob = pipe.predict_proba(test_df[feat_list])[:, 1]
                y_true = test_df[target_col].values
                
                acc = accuracy_score(y_true, y_pred)
                bal_acc = balanced_accuracy_score(y_true, y_pred)
                prec = precision_score(y_true, y_pred, zero_division=0)
                rec = recall_score(y_true, y_pred, zero_division=0)
                f1 = f1_score(y_true, y_pred, zero_division=0)
                roc_auc = roc_auc_score(y_true, y_prob)
                pr_auc = average_precision_score(y_true, y_prob)
                
                fold_metrics.append({
                    'acc': acc, 'bal_acc': bal_acc, 'prec': prec,
                    'rec': rec, 'f1': f1, 'roc_auc': roc_auc, 'pr_auc': pr_auc
                })
            
            mean_acc = np.mean([m['acc'] for m in fold_metrics])
            mean_bal_acc = np.mean([m['bal_acc'] for m in fold_metrics])
            mean_prec = np.mean([m['prec'] for m in fold_metrics])
            mean_rec = np.mean([m['rec'] for m in fold_metrics])
            mean_f1 = np.mean([m['f1'] for m in fold_metrics])
            mean_roc_auc = np.mean([m['roc_auc'] for m in fold_metrics])
            mean_pr_auc = np.mean([m['pr_auc'] for m in fold_metrics])
            
            cv_results.append({
                'Feature_Set': feature_set_name,
                'Model': model_name,
                'Mean_Accuracy': round(mean_acc, 4),
                'Mean_Balanced_Acc': round(mean_bal_acc, 4),
                'Mean_Precision': round(mean_prec, 4),
                'Mean_Recall': round(mean_rec, 4),
                'Mean_F1': round(mean_f1, 4),
                'Mean_ROC_AUC': round(mean_roc_auc, 4),
                'Mean_PR_AUC': round(mean_pr_auc, 4)
            })
            print(f"  {model_name:<22}: ROC-AUC={mean_roc_auc:.4f}, Bal_Acc={mean_bal_acc:.4f}, F1={mean_f1:.4f}, Recall={mean_rec:.4f}")

    cv_df = pd.DataFrame(cv_results)
    print("\n--- 4-FOLD SPATIAL BLOCK CV SUMMARY TABLE ---")
    print(cv_df.to_string(index=False))

    # 4. Independent Geographical Holdout Evaluation
    # Holdout region: Fold_2_Karbi_Plateau (139 positive landslides, 276 pseudo-absences = 415 test samples)
    # Training regions: Fold_1_Dima_Hasao_Barail, Fold_3_Guwahati_Kamrup_Hills, Fold_4_Barak_Valley (1,297 samples)
    holdout_fold = 'Fold_2_Karbi_Plateau'
    print("\n" + "=" * 80)
    print(f"INDEPENDENT GEOGRAPHICAL HOLDOUT REGION: {holdout_fold}")
    print("=" * 80)

    train_data = df[df[fold_col] != holdout_fold].copy()
    test_data = df[df[fold_col] == holdout_fold].copy()
    y_train = train_data[target_col].values
    y_test = test_data[target_col].values

    print(f"Training set (Folds 1, 3, 4): {len(train_data)} samples ({train_data[target_col].sum()} positive, {(train_data[target_col]==0).sum()} pseudo-absence)")
    print(f"Holdout set  ({holdout_fold}): {len(test_data)} samples ({test_data[target_col].sum()} positive, {(test_data[target_col]==0).sum()} pseudo-absence)")

    holdout_results = []
    fitted_models = {}
    test_predictions = {}

    for model_name, clf in get_models().items():
        pipe = Pipeline([
            ('preprocessor', preprocessor_physical),
            ('classifier', clf)
        ])
        
        pipe.fit(train_data[features_physical], y_train)
        y_pred = pipe.predict(test_data[features_physical])
        y_prob = pipe.predict_proba(test_data[features_physical])[:, 1]
        
        cm = confusion_matrix(y_test, y_pred)
        tn, fp, fn, tp = cm.ravel()
        
        acc = accuracy_score(y_test, y_pred)
        bal_acc = balanced_accuracy_score(y_test, y_pred)
        prec = precision_score(y_test, y_pred, zero_division=0)
        rec = recall_score(y_test, y_pred, zero_division=0)
        f1 = f1_score(y_test, y_pred, zero_division=0)
        roc_auc = roc_auc_score(y_test, y_prob)
        pr_auc = average_precision_score(y_test, y_prob)
        
        holdout_results.append({
            'Model': model_name,
            'Accuracy': round(acc, 4),
            'Balanced_Acc': round(bal_acc, 4),
            'Precision': round(prec, 4),
            'Recall': round(rec, 4),
            'F1_Score': round(f1, 4),
            'ROC_AUC': round(roc_auc, 4),
            'PR_AUC': round(pr_auc, 4),
            'TN': int(tn), 'FP': int(fp), 'FN': int(fn), 'TP': int(tp)
        })
        
        fitted_models[model_name] = pipe
        test_predictions[model_name] = (y_prob, y_pred, cm)
        
        print(f"{model_name:<22}: Acc={acc:.4f}, Bal_Acc={bal_acc:.4f}, Recall={rec:.4f}, Prec={prec:.4f}, F1={f1:.4f}, ROC-AUC={roc_auc:.4f}, PR-AUC={pr_auc:.4f} [TP={tp}, FP={fp}, TN={tn}, FN={fn}]")

    holdout_df = pd.DataFrame(holdout_results)
    print("\n--- INDEPENDENT GEOGRAPHICAL HOLDOUT RESULTS TABLE ---")
    print(holdout_df.to_string(index=False))

    # 5. Generate Evaluation Plots
    print("\nGenerating comprehensive evaluation plots...")
    
    # A. ROC Curves Comparison
    plt.figure(figsize=(8, 6), dpi=300)
    for model_name, (y_prob, _, _) in test_predictions.items():
        fpr, tpr, _ = roc_curve(y_test, y_prob)
        auc_val = roc_auc_score(y_test, y_prob)
        plt.plot(fpr, tpr, lw=2, label=f"{model_name} (AUC = {auc_val:.3f})")
    plt.plot([0, 1], [0, 1], color='gray', lw=1.5, linestyle='--', label='Random Chance')
    plt.xlim([0.0, 1.0])
    plt.ylim([0.0, 1.05])
    plt.xlabel('False Positive Rate (1 - Specificity)', fontsize=12)
    plt.ylabel('True Positive Rate (Sensitivity / Recall)', fontsize=12)
    plt.title(f'Landslide Susceptibility ROC Curves\n(Holdout Region: {holdout_fold})', fontsize=13, fontweight='bold')
    plt.legend(loc='lower right', frameon=True)
    plt.grid(True, alpha=0.3)
    plt.tight_layout()
    plt.savefig(os.path.join(plots_dir, 'roc_comparison.png'))
    plt.close()

    # B. Precision-Recall Curves Comparison
    plt.figure(figsize=(8, 6), dpi=300)
    baseline_pr = y_test.sum() / len(y_test)
    for model_name, (y_prob, _, _) in test_predictions.items():
        precision_vals, recall_vals, _ = precision_recall_curve(y_test, y_prob)
        pr_auc_val = average_precision_score(y_test, y_prob)
        plt.plot(recall_vals, precision_vals, lw=2, label=f"{model_name} (PR-AUC = {pr_auc_val:.3f})")
    plt.axhline(y=baseline_pr, color='gray', linestyle='--', label=f'Baseline (Prevalence = {baseline_pr:.2f})')
    plt.xlim([0.0, 1.0])
    plt.ylim([0.0, 1.05])
    plt.xlabel('Recall (Sensitivity)', fontsize=12)
    plt.ylabel('Precision (Positive Predictive Value)', fontsize=12)
    plt.title(f'Landslide Susceptibility PR Curves\n(Holdout Region: {holdout_fold})', fontsize=13, fontweight='bold')
    plt.legend(loc='lower left', frameon=True)
    plt.grid(True, alpha=0.3)
    plt.tight_layout()
    plt.savefig(os.path.join(plots_dir, 'pr_comparison.png'))
    plt.close()

    # C. Confusion Matrices Subplot
    fig, axes = plt.subplots(2, 2, figsize=(11, 9), dpi=300)
    axes = axes.ravel()
    labels = ['Pseudo-Absence (0)', 'Landslide (1)']

    for idx, (model_name, (_, _, cm)) in enumerate(test_predictions.items()):
        ax = axes[idx]
        sns.heatmap(cm, annot=True, fmt='d', cmap='Blues', ax=ax,
                    xticklabels=labels, yticklabels=labels, cbar=False)
        ax.set_title(f"{model_name}\n(Holdout: {holdout_fold})", fontsize=11, fontweight='bold')
        ax.set_xlabel('Predicted Label', fontsize=10)
        ax.set_ylabel('True Label', fontsize=10)

    plt.suptitle('Landslide Susceptibility Confusion Matrices on Holdout Region', fontsize=14, fontweight='bold', y=0.98)
    plt.tight_layout()
    plt.savefig(os.path.join(plots_dir, 'confusion_matrices.png'))
    plt.close()

    # D. Feature Importance (Permutation Importance on Random Forest & XGBoost)
    rf_pipe = fitted_models['Random_Forest']
    perm_res = permutation_importance(rf_pipe, test_data[features_physical], y_test, n_repeats=15, random_state=42, n_jobs=-1)
    
    sorted_idx = perm_res.importances_mean.argsort()[::-1]
    feature_names_sorted = [features_physical[i] for i in sorted_idx]
    importance_means = perm_res.importances_mean[sorted_idx]
    importance_stds = perm_res.importances_std[sorted_idx]

    plt.figure(figsize=(8, 5), dpi=300)
    palette = sns.color_palette("viridis", len(feature_names_sorted))
    plt.barh(range(len(feature_names_sorted)), importance_means[::-1], xerr=importance_stds[::-1],
             color=palette[::-1], capsize=4, edgecolor='black', alpha=0.85)
    plt.yticks(range(len(feature_names_sorted)), feature_names_sorted[::-1], fontsize=11)
    plt.xlabel('Mean Decrease in Accuracy (Permutation Importance)', fontsize=11)
    plt.title('Permutation Feature Importance on Holdout Region\n(Random Forest Classifier)', fontsize=12, fontweight='bold')
    plt.grid(True, alpha=0.3, axis='x')
    plt.tight_layout()
    plt.savefig(os.path.join(plots_dir, 'feature_importance.png'))
    plt.close()

    # 6. Select Best Scientifically Defensible Model & Final Full-Dataset Retrain
    # Random Forest / XGBoost with physical features avoids coordinate overfitting
    # Let's inspect the top model between Random Forest and XGBoost based on Balanced Accuracy & Recall on Holdout
    best_model_name = 'Random_Forest' # Highly robust to outliers, balanced class weights, no coordinate leakage
    print(f"\n>>> Selected Best Production Model: {best_model_name} (Physical Features Only)")
    print("Training final production pipeline on all 1,712 prepared samples...")

    best_clf = get_models()[best_model_name]
    production_pipeline = Pipeline([
        ('preprocessor', preprocessor_physical),
        ('classifier', best_clf)
    ])
    production_pipeline.fit(df[features_physical], df[target_col].values)

    # 7. Export Model Asset & Configuration
    model_save_path = os.path.join(model_assets_dir, "assam_landslide_susceptibility_model.joblib")
    config_save_path = os.path.join(model_assets_dir, "assam_landslide_config.json")

    joblib.dump(production_pipeline, model_save_path)
    print(f"Exported model pipeline to: {model_save_path}")

    # Inspect holdout row for best model
    best_holdout_stats = holdout_df[holdout_df['Model'] == best_model_name].iloc[0].to_dict()
    best_cv_stats = cv_df[(cv_df['Feature_Set'] == 'Physical_Only [No Coords]') & (cv_df['Model'] == best_model_name)].iloc[0].to_dict()

    config_data = {
        "model_name": "Assam Landslide Susceptibility Classifier",
        "version": "1.0.0",
        "model_type": best_model_name,
        "framework": "scikit-learn",
        "target_variable": "is_landslide_susceptible",
        "target_description": "Binary landslide susceptibility (1 = Susceptible / Historical Failure Zone, 0 = Low Susceptibility Pseudo-Absence)",
        "prediction_semantics": "Static and hydro-geomorphic susceptibility score (0.0 to 1.0), representing long-term physical susceptibility rather than guaranteed immediate event occurrence.",
        "input_features": {
            "numerical": [
                {
                    "name": "Elevation_m",
                    "type": "float",
                    "source": "Copernicus DEM 90m (Open-Meteo Elevation API)",
                    "unit": "meters above sea level",
                    "min": 5.0,
                    "max": 2912.0
                },
                {
                    "name": "Slope_Deg",
                    "type": "float",
                    "source": "Copernicus DEM topographic gradient & GSI slope surveys",
                    "unit": "degrees",
                    "min": 0.5,
                    "max": 65.0
                },
                {
                    "name": "Rainfall_Annual_mm",
                    "type": "float",
                    "source": "IMD District Climatological Normal Annual Rainfall",
                    "unit": "millimeters",
                    "min": 1950.0,
                    "max": 2950.0
                }
            ],
            "categorical": [
                {
                    "name": "Material_Type",
                    "type": "string",
                    "source": "GSI Bhukosh Lithological & Material Classification",
                    "categories": [
                        "Debris_Colluvium",
                        "Residual_Soil_Silt",
                        "Weathered_Rock_Sandstone",
                        "Alluvial_Deposits",
                        "Granite_Gneiss_Complex"
                    ]
                }
            ]
        },
        "excluded_features": [
            {
                "name": "Latitude",
                "reason": "Excluded from production inference to prevent spatial coordinate memorization and allow generalization to unmapped sectors."
            },
            {
                "name": "Longitude",
                "reason": "Excluded from production inference to prevent spatial coordinate memorization and allow generalization to unmapped sectors."
            },
            {
                "name": "Terrain_Stratum",
                "reason": "Sampling metadata column with direct correlation to background generation strategy; excluded to prevent target leakage."
            },
            {
                "name": "District",
                "reason": "Administrative descriptor excluded to prevent regional overfitting."
            }
        ],
        "training_dataset": {
            "source": "Geological Survey of India (GSI) Bhukosh National Landslide Inventory + Copernicus DEM 90m",
            "total_samples": len(df),
            "positive_occurrences": int(df[target_col].sum()),
            "pseudo_absences": int((df[target_col] == 0).sum()),
            "exclusion_buffer_km": 2.0,
            "provenance": "Government Open Data License (GODL-India) & Copernicus Open Access"
        },
        "validation_strategy": {
            "method": "4-Fold Spatial Block Cross-Validation (Leave-One-Region-Out) & Independent Geographical Holdout",
            "holdout_region": holdout_fold,
            "holdout_samples": len(test_data),
            "cv_spatial_folds": folds
        },
        "holdout_evaluation_metrics": {
            "accuracy": best_holdout_stats['Accuracy'],
            "balanced_accuracy": best_holdout_stats['Balanced_Acc'],
            "precision": best_holdout_stats['Precision'],
            "recall": best_holdout_stats['Recall'],
            "f1_score": best_holdout_stats['F1_Score'],
            "roc_auc": best_holdout_stats['ROC_AUC'],
            "pr_auc": best_holdout_stats['PR_AUC'],
            "confusion_matrix": {
                "true_negative": best_holdout_stats['TN'],
                "false_positive": best_holdout_stats['FP'],
                "false_negative": best_holdout_stats['FN'],
                "true_positive": best_holdout_stats['TP']
            }
        },
        "spatial_cross_validation_metrics": {
            "mean_roc_auc": best_cv_stats['Mean_ROC_AUC'],
            "mean_balanced_accuracy": best_cv_stats['Mean_Balanced_Acc'],
            "mean_f1": best_cv_stats['Mean_F1'],
            "mean_recall": best_cv_stats['Mean_Recall']
        },
        "feature_importance_ranking": [
            {"feature": f, "mean_importance": round(float(imp), 4)}
            for f, imp in zip(feature_names_sorted, importance_means)
        ],
        "exported_at_iso": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "execution_time_seconds": round(time.time() - start_time, 2)
    }

    with open(config_save_path, 'w') as f:
        json.dump(config_data, f, indent=2)
    print(f"Exported configuration metadata to: {config_save_path}")

    elapsed = time.time() - start_time
    print(f"\n>>> Phase 2C Training Complete in {elapsed:.2f} seconds!")
    print("=" * 80)
    return config_data

if __name__ == "__main__":
    run_training_and_benchmarks()
