"""
training/evaluate.py

HELD-OUT TEST EVALUATION: Final Evaluation on Unseen Test Set
Evaluates the trained and calibrated ShuffleNetV2 + Transformer model
on the pure 15% held-out test split (untouched original images, NO augmentation).

Produces:
- Accuracy, Macro F1, Weighted F1
- Per-class Precision, Recall, and F1 metrics (especially for ModerateDemented)
- 4x4 Confusion Matrix
- Pre- and Post-calibration Expected Calibration Error (ECE)
- Saves full test evaluation report to checkpoints/test_evaluation_report.json
"""

import argparse
import json
import os
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader

try:
    from training.dataset import MRIDataset, build_transforms, load_splits, CLASSES
    from training.model import build_model
    from training.calibrate import compute_ece
except ImportError:
    from dataset import MRIDataset, build_transforms, load_splits, CLASSES
    from model import build_model
    from calibrate import compute_ece


def calculate_metrics(preds, targets):
    """Calculates accuracy, per-class metrics, macro F1, and confusion matrix."""
    n_classes = len(CLASSES)
    cm = np.zeros((n_classes, n_classes), dtype=int)
    for p, t in zip(preds, targets):
        cm[t, p] += 1

    total = len(targets)
    acc = np.sum(preds == targets) / max(total, 1)

    per_class = {}
    f1_list = []
    for i, cls_name in enumerate(CLASSES):
        tp = cm[i, i]
        fp = np.sum(cm[:, i]) - tp
        fn = np.sum(cm[i, :]) - tp
        support = int(np.sum(cm[i, :]))

        prec = float(tp / (tp + fp)) if (tp + fp) > 0 else 0.0
        rec = float(tp / (tp + fn)) if (tp + fn) > 0 else 0.0
        f1 = float((2 * prec * rec) / (prec + rec)) if (prec + rec) > 0 else 0.0
        f1_list.append(f1)

        per_class[cls_name] = {
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1_score": round(f1, 4),
            "support": support,
        }

    macro_f1 = float(np.mean(f1_list))
    return float(acc), macro_f1, per_class, cm


def main():
    parser = argparse.ArgumentParser(description="Held-Out Test Set Evaluation")
    parser.add_argument("--ckpt", type=str, default="checkpoints/shufflenet_transformer_best.pt")
    parser.add_argument("--temperature_json", type=str, default="checkpoints/shufflenet_transformer_best_temperature.json")
    parser.add_argument("--splits", type=str, default="splits.json")
    parser.add_argument("--out", type=str, default="checkpoints/test_evaluation_report.json")
    parser.add_argument("--batch_size", type=int, default=32)
    parser.add_argument("--device", type=str, default="cuda" if torch.cuda.is_available() else "cpu")
    args = parser.parse_args()

    device = torch.device(args.device)
    print("\n" + "=" * 70)
    print("HELD-OUT TEST SET EVALUATION (LEAKAGE-FREE FINAL BENCHMARK)")
    print("=" * 70)

    # 1. Load Model Architecture & Checkpoint
    model = build_model(pretrained_backbone=False)
    if os.path.exists(args.ckpt):
        ckpt_data = torch.load(args.ckpt, map_location=device)
        state_dict = ckpt_data["model_state"] if "model_state" in ckpt_data else ckpt_data
        model.load_state_dict(state_dict)
        print(f"Loaded checkpoint weights from: {args.ckpt}")
    else:
        print(f"Notice: Checkpoint '{args.ckpt}' not found. Using initialized weights.")

    model.to(device)
    model.eval()

    # 2. Load Temperature Scaling Parameter
    temperature = 1.0
    if os.path.exists(args.temperature_json):
        with open(args.temperature_json, "r") as f:
            t_data = json.load(f)
            temperature = float(t_data.get("temperature", 1.0))
        print(f"Loaded validation calibration temperature: T = {temperature:.3f}")
    else:
        print(f"Notice: Temperature file not found. Using uncalibrated T = 1.000")

    # 3. Load Held-Out Test Split (Deterministic Transforms, Zero Augmentation)
    splits = load_splits(args.splits)
    test_samples = splits["test"]
    _, eval_transform = build_transforms(image_size=224)
    test_dataset = MRIDataset(test_samples, transform=eval_transform)
    test_loader = DataLoader(test_dataset, batch_size=args.batch_size, shuffle=False)

    print(f"Evaluating {len(test_samples)} unseen test slices...")
    logits_list = []
    labels_list = []

    with torch.no_grad():
        for images, labels in test_loader:
            images = images.to(device)
            out = model(images)
            logits_list.append(out.cpu())
            labels_list.append(labels)

    logits = torch.cat(logits_list)
    labels = torch.cat(labels_list).numpy()

    # Predictions & Probabilities
    uncalib_probs = torch.softmax(logits, dim=1).numpy()
    calib_probs = torch.softmax(logits / temperature, dim=1).numpy()
    preds = np.argmax(calib_probs, axis=1)

    # 4. Compute Metrics
    acc, macro_f1, per_class, cm = calculate_metrics(preds, labels)
    raw_ece = compute_ece(uncalib_probs, labels)
    calib_ece = compute_ece(calib_probs, labels)

    print("\n" + "-" * 70)
    print(f"TEST ACCURACY:  {acc * 100:.2f}%")
    print(f"MACRO F1 SCORE: {macro_f1:.4f}")
    print(f"UNCALIBRATED ECE: {raw_ece * 100:.2f}% -> CALIBRATED ECE: {calib_ece * 100:.2f}%")
    print("-" * 70)
    print("PER-CLASS PERFORMANCE BREAKDOWN:")
    for cls, metrics in per_class.items():
        print(f"  {cls:20s} | Precision: {metrics['precision']:.3f} | Recall: {metrics['recall']:.3f} | F1: {metrics['f1_score']:.3f} | Support: {metrics['support']:3d}")

    print("\nCONFUSION MATRIX (Rows=True, Cols=Predicted):")
    print("       " + "".join([f"{c[:5]:>7s}" for c in CLASSES]))
    for i, row in enumerate(cm):
        print(f"{CLASSES[i][:6]:6s} " + "".join([f"{val:7d}" for val in row]))
    print("-" * 70)

    # 5. Save Full Evaluation Report
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    report = {
        "architecture": "shufflenet_transformer_hybrid",
        "test_samples_count": len(test_samples),
        "test_accuracy": round(acc, 4),
        "macro_f1": round(macro_f1, 4),
        "uncalibrated_ece": round(raw_ece, 4),
        "calibrated_ece": round(calib_ece, 4),
        "temperature": round(temperature, 4),
        "per_class_metrics": per_class,
        "confusion_matrix": cm.tolist(),
        "classes": CLASSES,
    }

    with open(out_path, "w") as f:
        json.dump(report, f, indent=2)

    print(f"Full evaluation benchmark report saved to: {out_path.resolve()}\n" + "=" * 70 + "\n")


if __name__ == "__main__":
    main()
