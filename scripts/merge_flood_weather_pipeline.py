"""
DisasterGuard Assam — Flood Ground-Truth and Weather Feature Merge Pipeline
Merges daily meteorological features with verified historical flood occurrences from IMD/CWC.
"""

import os
import pandas as pd
import numpy as np

def run_pipeline(
    features_path: str = "01_DATASETS/flood/ASSAM_FLOOD_FEATURES_CLEANED.csv",
    ground_truth_path: str = "01_DATASETS/flood/ASSAM_HISTORICAL_FLOOD_EVENTS_GROUND_TRUTH.csv",
    output_path: str = "01_DATASETS/flood/ASSAM_FLOOD_TRAINING_SET_PREPARED.csv"
):
    print(">>> Starting DisasterGuard Flood Dataset Merge Pipeline...")
    
    if not os.path.exists(features_path):
        raise FileNotFoundError(f"Missing features file: {features_path}")
    if not os.path.exists(ground_truth_path):
        raise FileNotFoundError(f"Missing ground truth file: {ground_truth_path}")

    # Load daily meteorological features
    df_feat = pd.read_csv(features_path)
    df_feat['date'] = pd.to_datetime(df_feat['time']).dt.date
    print(f"Loaded {len(df_feat)} meteorological feature records ({df_feat['date'].min()} to {df_feat['date'].max()})")

    # Load ground truth flood inventory
    df_gt = pd.read_csv(ground_truth_path, low_memory=False, encoding_errors='replace')
    df_gt['Start_DT'] = pd.to_datetime(df_gt['Start Date'], format='mixed', errors='coerce').dt.date
    df_gt['End_DT'] = pd.to_datetime(df_gt['End Date'], format='mixed', errors='coerce').dt.date
    
    # Fill missing end dates with start date + duration or start date
    df_gt['End_DT'] = df_gt['End_DT'].fillna(df_gt['Start_DT'])
    print(f"Loaded {len(df_gt)} historical flood records")

    # Map daily flood occurrences
    daily_flood_counts = {}
    daily_districts_impacted = {}

    for _, row in df_gt.iterrows():
        s_date = row['Start_DT']
        e_date = row['End_DT']
        if pd.isnull(s_date) or pd.isnull(e_date):
            continue
        
        # Guard against malformed dates
        if s_date > e_date:
            s_date, e_date = e_date, s_date
            
        cur = s_date
        while cur <= e_date:
            daily_flood_counts[cur] = daily_flood_counts.get(cur, 0) + 1
            dist_str = str(row.get('Districts', ''))
            if dist_str and dist_str.lower() != 'nan':
                dists = [d.strip() for d in dist_str.split(',') if d.strip()]
                if cur not in daily_districts_impacted:
                    daily_districts_impacted[cur] = set()
                daily_districts_impacted[cur].update(dists)
            cur += pd.Timedelta(days=1)

    # Attach targets to feature dataframe
    df_feat['active_flood_events_count'] = df_feat['date'].map(lambda d: daily_flood_counts.get(d, 0))
    df_feat['districts_affected_count'] = df_feat['date'].map(lambda d: len(daily_districts_impacted.get(d, set())))
    df_feat['is_flood_active'] = (df_feat['active_flood_events_count'] > 0).astype(int)

    # Multi-class target: 0 = NO_FLOOD, 1 = LOCALIZED_FLOOD (1-3 districts), 2 = WIDESPREAD_FLOOD (4+ districts)
    def assign_flood_severity(row):
        if row['is_flood_active'] == 0:
            return 0  # None
        elif row['districts_affected_count'] <= 3:
            return 1  # Localized
        else:
            return 2  # Widespread Major Flood

    df_feat['flood_severity_class'] = df_feat.apply(assign_flood_severity, axis=1)

    # Drop temporary column
    df_output = df_feat.drop(columns=['date'])

    # Save prepared dataset
    df_output.to_csv(output_path, index=False)
    print(f"Saved prepared flood training dataset to: {output_path}")
    print(f"Rows: {len(df_output)}, Columns: {len(df_output.columns)}")
    print("\nClass distribution (Binary is_flood_active):")
    print(df_output['is_flood_active'].value_counts(normalize=True).round(4) * 100)
    print("\nClass distribution (Multi-class flood_severity_class):")
    print(df_output['flood_severity_class'].value_counts())

    return df_output

if __name__ == "__main__":
    run_pipeline()
