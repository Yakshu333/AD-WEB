"""
training/run_pipeline.py

END-TO-END PIPELINE RUNNER (Kmit Design Workflow)
Executes all stages of the leakage-resistant training workflow:
    1. Stratified Splitting (70% Train, 15% Val, 15% Test) -> splits.json
    2. Empirical Dataset Stats (Train split only) -> Normalization mean/std
    3. Hybrid Model Training (ShuffleNetV2 + Transformer) -> checkpoints/shufflenet_transformer_best.pt
    4. Validation Calibration (Temperature scaling) -> checkpoints/shufflenet_transformer_best_temperature.json
    5. Held-Out Test Evaluation (Final benchmark) -> checkpoints/test_evaluation_report.json

Usage:
    # Run full end-to-end pipeline:
    python training/run_pipeline.py --data_root "Modified Alzheimer's Dataset/dataset" --epochs 25

    # Run specific stage:
    python training/run_pipeline.py --stage split --data_root "Modified Alzheimer's Dataset/dataset"
    python training/run_pipeline.py --stage train --epochs 25
    python training/run_pipeline.py --stage calibrate
    python training/run_pipeline.py --stage evaluate
"""

import argparse
import subprocess
import sys
from pathlib import Path


def run_cmd(cmd, description):
    print("\n" + "#" * 70)
    print(f"PIPELINE STEP: {description.upper()}")
    print(f"Executing: {' '.join(cmd)}")
    print("#" * 70)
    result = subprocess.run(cmd)
    if result.returncode != 0:
        print(f"\n[ERROR] Pipeline step '{description}' failed with code {result.returncode}!")
        sys.exit(result.returncode)


def main():
    parser = argparse.ArgumentParser(description="Kmit Design End-to-End Pipeline Runner")
    parser.add_argument("--stage", type=str, default="all",
                        choices=["all", "split", "stats", "train", "calibrate", "evaluate"],
                        help="Pipeline stage to run")
    parser.add_argument("--data_root", type=str, default="Modified Alzheimer's Dataset/dataset",
                        help="Path to folder containing class directories")
    parser.add_argument("--splits", type=str, default="splits.json",
                        help="Path to splits manifest JSON")
    parser.add_argument("--ckpt", type=str, default="checkpoints/shufflenet_transformer_best.pt",
                        help="Path to model checkpoint")
    parser.add_argument("--temperature", type=str, default="checkpoints/shufflenet_transformer_best_temperature.json",
                        help="Path to calibration temperature JSON")
    parser.add_argument("--epochs", type=int, default=25,
                        help="Number of training epochs")
    parser.add_argument("--batch_size", type=int, default=32,
                        help="Batch size")
    args = parser.parse_args()

    python_bin = sys.executable

    # ── Stage 1: Stratified Split (70/15/15) ──
    if args.stage in ("all", "split"):
        run_cmd([
            python_bin, "training/prepare_data.py",
            "--data_root", args.data_root,
            "--out", args.splits
        ], "1. Leakage-Free Stratified Splitting (70% Train, 15% Val, 15% Test)")

    # ── Stage 2: Empirical Dataset Stats ──
    if args.stage in ("all", "stats"):
        run_cmd([
            python_bin, "training/compute_stats.py",
            "--splits", args.splits
        ], "2. Empirical Channel Mean & Std (Train split only)")

    # ── Stage 3: Hybrid Model Training ──
    if args.stage in ("all", "train"):
        run_cmd([
            python_bin, "training/train.py",
            "--splits", args.splits,
            "--epochs", str(args.epochs),
            "--batch_size", str(args.batch_size)
        ], "3. Hybrid Model Training (ShuffleNetV2 + Transformer)")

    # ── Stage 4: Validation Calibration ──
    if args.stage in ("all", "calibrate"):
        run_cmd([
            python_bin, "training/calibrate.py",
            "--ckpt", args.ckpt,
            "--splits", args.splits,
            "--out", args.temperature
        ], "4. Validation Temperature Scaling Calibration")

    # ── Stage 5: Held-Out Test Evaluation ──
    if args.stage in ("all", "evaluate"):
        run_cmd([
            python_bin, "training/evaluate.py",
            "--ckpt", args.ckpt,
            "--temperature_json", args.temperature,
            "--splits", args.splits
        ], "5. Held-Out Unseen Test Set Evaluation")

    print("\n" + "=" * 70)
    print("SUCCESS: PIPELINE EXECUTION COMPLETED")
    print("=" * 70 + "\n")


if __name__ == "__main__":
    main()
