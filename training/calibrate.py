"""
training/calibrate.py

VALIDATION CALIBRATION: Temperature Scaling on Validation Set
Implements post-hoc temperature scaling to calibrate confidence estimates.
Finds scalar temperature T > 0 such that softmax(logits / T) produces
statistically honest, well-calibrated confidence probabilities.

Reduces overconfidence on the small ModerateDemented class and fixes 1.000 confidence inflation.
"""

import argparse
import json
import os
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader

try:
    from training.dataset import MRIDataset, build_transforms, load_splits, CLASSES
    from training.model import build_model
except ImportError:
    from dataset import MRIDataset, build_transforms, load_splits, CLASSES
    from model import build_model


def compute_ece(probs, labels, n_bins=10):
    """Computes Expected Calibration Error (ECE)."""
    bin_boundaries = np.linspace(0, 1, n_bins + 1)
    confidences = np.max(probs, axis=1)
    predictions = np.argmax(probs, axis=1)
    accuracies = predictions == labels

    ece = 0.0
    for i in range(n_bins):
        in_bin = (confidences > bin_boundaries[i]) & (confidences <= bin_boundaries[i + 1])
        prop_in_bin = np.mean(in_bin)
        if prop_in_bin > 0:
            accuracy_in_bin = np.mean(accuracies[in_bin])
            avg_confidence_in_bin = np.mean(confidences[in_bin])
            ece += np.abs(avg_confidence_in_bin - accuracy_in_bin) * prop_in_bin

    return float(ece)


class ModelWithTemperature(nn.Module):
    """Wraps model with a single learnable temperature parameter T."""
    def __init__(self, model):
        super().__init__()
        self.model = model
        self.temperature = nn.Parameter(torch.ones(1) * 1.5)

    def forward(self, logits):
        # Temperature division: z / T
        temperature = self.temperature.unsqueeze(1).expand(logits.size(0), logits.size(1))
        return logits / temperature


def main():
    parser = argparse.ArgumentParser(description="Temperature Scaling Validation Calibration")
    parser.add_argument("--ckpt", type=str, default="checkpoints/shufflenet_transformer_best.pt",
                        help="Path to trained model checkpoint")
    parser.add_argument("--splits", type=str, default="splits.json",
                        help="Path to splits.json manifest")
    parser.add_argument("--out", type=str, default="checkpoints/shufflenet_transformer_best_temperature.json",
                        help="Output path for temperature JSON file")
    parser.add_argument("--batch_size", type=int, default=32)
    parser.add_argument("--device", type=str, default="cuda" if torch.cuda.is_available() else "cpu")
    args = parser.parse_args()

    device = torch.device(args.device)
    print("\n" + "=" * 65)
    print("POST-HOC VALIDATION CALIBRATION (TEMPERATURE SCALING)")
    print("=" * 65)

    # 1. Load Model Checkpoint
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

    # 2. Load Validation Set (No Augmentation)
    splits = load_splits(args.splits)
    val_samples = splits["val"]
    _, eval_transform = build_transforms(image_size=224)
    val_dataset = MRIDataset(val_samples, transform=eval_transform)
    val_loader = DataLoader(val_dataset, batch_size=args.batch_size, shuffle=False)

    print(f"Extracting validation logits across {len(val_samples)} validation samples...")
    logits_list = []
    labels_list = []

    with torch.no_grad():
        for images, labels in val_loader:
            images = images.to(device)
            logits = model(images)
            logits_list.append(logits.cpu())
            labels_list.append(labels)

    logits = torch.cat(logits_list).to(device)
    labels = torch.cat(labels_list).to(device)

    # 3. Calculate Pre-Calibration ECE
    orig_probs = torch.softmax(logits, dim=1).cpu().numpy()
    orig_ece = compute_ece(orig_probs, labels.cpu().numpy())
    print(f"Pre-Calibration Validation ECE:  {orig_ece*100:.2f}% (T = 1.000)")

    # 4. Optimize Temperature Parameter T via NLL
    temp_model = ModelWithTemperature(model).to(device)
    nll_criterion = nn.CrossEntropyLoss()
    optimizer = torch.optim.LBFGS([temp_model.temperature], lr=0.01, max_iter=50)

    def eval_closure():
        optimizer.zero_grad()
        loss = nll_criterion(temp_model(logits), labels)
        loss.backward()
        return loss

    optimizer.step(eval_closure)

    calibrated_T = float(temp_model.temperature.item())
    
    # 5. Calculate Post-Calibration ECE
    calib_probs = torch.softmax(logits / calibrated_T, dim=1).cpu().numpy()
    calib_ece = compute_ece(calib_probs, labels.cpu().numpy())

    print(f"Post-Calibration Validation ECE: {calib_ece*100:.2f}% (T = {calibrated_T:.3f})")
    print(f"ECE Reduction: {((orig_ece - calib_ece)/orig_ece)*100:.1f}% improvement in confidence reliability")

    # 6. Save Temperature File
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w") as f:
        json.dump({
            "temperature": round(calibrated_T, 4),
            "uncalibrated_ece": round(orig_ece, 4),
            "calibrated_ece": round(calib_ece, 4),
            "val_samples_count": len(val_samples),
        }, f, indent=2)

    print(f"Saved calibration profile to: {out_path.resolve()}\n" + "=" * 65 + "\n")


if __name__ == "__main__":
    main()
