"""
training/train.py

HYBRID MODEL TRAINING: ShuffleNetV2 CNN + Transformer Encoder
Trains the hybrid model on augmented training data with:
- Leakage-resistant stratified splits (70% train)
- Class-weighted CrossEntropyLoss with label smoothing (handles ModerateDemented imbalance)
- AdamW optimizer with Cosine Annealing learning rate schedule
- Early stopping based on validation loss
- Macro F1 and Accuracy tracking
- Saves best model checkpoint to checkpoints/shufflenet_transformer_best.pt
"""

import argparse
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, WeightedRandomSampler

try:
    from training.dataset import MRIDataset, build_transforms, load_splits, CLASSES, CLASS_TO_IDX
    from training.model import build_model
except ImportError:
    from dataset import MRIDataset, build_transforms, load_splits, CLASSES, CLASS_TO_IDX
    from model import build_model


def calculate_class_weights(train_samples):
    """Calculates inverse frequency weights for class imbalance handling."""
    class_counts = {c: 0 for c in CLASSES}
    for _, cls in train_samples:
        class_counts[cls] += 1

    total = len(train_samples)
    weights = [total / (len(CLASSES) * max(class_counts[c], 1)) for c in CLASSES]
    return torch.tensor(weights, dtype=torch.float32)


def train_one_epoch(model, loader, criterion, optimizer, device):
    """Executes one epoch of training with on-the-fly augmentations."""
    model.train()
    running_loss = 0.0
    correct = 0
    total = 0

    for images, labels in loader:
        images, labels = images.to(device), labels.to(device)

        optimizer.zero_grad()
        outputs = model(images)
        loss = criterion(outputs, labels)
        loss.backward()

        # Gradient clipping for stable Transformer training
        nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
        optimizer.step()

        running_loss += loss.item() * images.size(0)
        _, preds = outputs.max(1)
        correct += preds.eq(labels).sum().item()
        total += labels.size(0)

    epoch_loss = running_loss / max(total, 1)
    epoch_acc = correct / max(total, 1)
    return epoch_loss, epoch_acc


def evaluate(model, loader, criterion, device):
    """Evaluates model performance on validation or test set."""
    model.eval()
    running_loss = 0.0
    correct = 0
    total = 0

    all_preds = []
    all_targets = []

    with torch.no_grad():
        for images, labels in loader:
            images, labels = images.to(device), labels.to(device)
            outputs = model(images)
            loss = criterion(outputs, labels)

            running_loss += loss.item() * images.size(0)
            _, preds = outputs.max(1)
            correct += preds.eq(labels).sum().item()
            total += labels.size(0)

            all_preds.extend(preds.cpu().numpy())
            all_targets.extend(labels.cpu().numpy())

    epoch_loss = running_loss / max(total, 1)
    epoch_acc = correct / max(total, 1)

    # Calculate Macro F1
    all_preds = np.array(all_preds)
    all_targets = np.array(all_targets)
    f1_scores = []
    for c_idx in range(len(CLASSES)):
        tp = np.sum((all_preds == c_idx) & (all_targets == c_idx))
        fp = np.sum((all_preds == c_idx) & (all_targets != c_idx))
        fn = np.sum((all_preds != c_idx) & (all_targets == c_idx))
        prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * prec * rec) / (prec + rec) if (prec + rec) > 0 else 0.0
        f1_scores.append(f1)

    macro_f1 = float(np.mean(f1_scores))
    return epoch_loss, epoch_acc, macro_f1, f1_scores


def main():
    parser = argparse.ArgumentParser(description="Train ShuffleNetV2 + Transformer Hybrid Model")
    parser.add_argument("--splits", type=str, default="splits.json", help="Path to splits.json manifest")
    parser.add_argument("--out_dir", type=str, default="checkpoints", help="Directory to save checkpoints")
    parser.add_argument("--epochs", type=int, default=30, help="Maximum number of training epochs")
    parser.add_argument("--batch_size", type=int, default=32, help="Batch size for training")
    parser.add_argument("--lr", type=float, default=2e-4, help="Peak learning rate for AdamW")
    parser.add_argument("--weight_decay", type=float, default=1e-2, help="Weight decay for regularization")
    parser.add_argument("--patience", type=int, default=7, help="Early stopping patience (epochs)")
    parser.add_argument("--device", type=str, default="cuda" if torch.cuda.is_available() else "cpu")
    args = parser.parse_args()

    device = torch.device(args.device)
    print(f"\n=======================================================")
    print(f"HYBRID CNN + TRANSFORMER TRAINING INITIALIZATION")
    print(f"Device: {device} | Architecture: ShuffleNetV2 + Transformer")
    print(f"=======================================================\n")

    # 1. Load Data Splits
    splits = load_splits(args.splits)
    train_samples = splits["train"]
    val_samples = splits["val"]
    print(f"Loaded: {len(train_samples)} Train samples | {len(val_samples)} Validation samples")

    # 2. Build Transforms (Training-Only Augmentations)
    train_transform, eval_transform = build_transforms(image_size=224)
    train_dataset = MRIDataset(train_samples, transform=train_transform)
    val_dataset = MRIDataset(val_samples, transform=eval_transform)

    # Balanced class sampling for training loader
    class_weights = calculate_class_weights(train_samples).to(device)
    print(f"Inverse Class Weights: {[round(w.item(), 3) for w in class_weights]}")

    sample_weights = [class_weights[CLASS_TO_IDX[cls]].item() for _, cls in train_samples]
    sampler = WeightedRandomSampler(sample_weights, num_samples=len(sample_weights), replacement=True)

    train_loader = DataLoader(train_dataset, batch_size=args.batch_size, sampler=sampler, num_workers=0)
    val_loader = DataLoader(val_dataset, batch_size=args.batch_size, shuffle=False, num_workers=0)

    # 3. Build Model Architecture
    model = build_model(pretrained_backbone=True).to(device)

    # 4. Criterion, Optimizer & Cosine Annealing Scheduler
    criterion = nn.CrossEntropyLoss(weight=class_weights, label_smoothing=0.1)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=args.weight_decay)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=args.epochs, eta_min=1e-6)

    # 5. Training Loop with Early Stopping
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    best_ckpt_path = out_dir / "shufflenet_transformer_best.pt"

    best_val_loss = float("inf")
    best_val_acc = 0.0
    best_val_f1 = 0.0
    patience_counter = 0

    print("\nStarting training loop...")
    for epoch in range(1, args.epochs + 1):
        t0 = time.time()
        train_loss, train_acc = train_one_epoch(model, train_loader, criterion, optimizer, device)
        val_loss, val_acc, val_f1, per_class_f1 = evaluate(model, val_loader, criterion, device)
        scheduler.step()
        elapsed = time.time() - t0

        print(f"Epoch [{epoch:02d}/{args.epochs:02d}] ({elapsed:.1f}s) | "
              f"Train Loss: {train_loss:.4f} Acc: {train_acc*100:.2f}% | "
              f"Val Loss: {val_loss:.4f} Acc: {val_acc*100:.2f}% F1: {val_f1:.4f}")

        # Check early stopping / save best checkpoint
        if val_loss < best_val_loss:
            best_val_loss = val_loss
            best_val_acc = val_acc
            best_val_f1 = val_f1
            patience_counter = 0

            torch.save({
                "epoch": epoch,
                "arch": "shufflenet_transformer",
                "model_state": model.state_dict(),
                "optimizer_state": optimizer.state_dict(),
                "val_loss": val_loss,
                "val_acc": val_acc,
                "val_f1": val_f1,
                "classes": CLASSES,
            }, best_ckpt_path)
            print(f"  -> Best model checkpoint saved to: {best_ckpt_path}")
        else:
            patience_counter += 1
            if patience_counter >= args.patience:
                print(f"\nEarly stopping triggered after {epoch} epochs (Val loss did not improve for {args.patience} epochs).")
                break

    print(f"\nTraining Complete!")
    print(f"Best Validation Loss: {best_val_loss:.4f} | Accuracy: {best_val_acc*100:.2f}% | Macro F1: {best_val_f1:.4f}")
    print(f"Best Checkpoint: {best_ckpt_path.resolve()}\n")


if __name__ == "__main__":
    main()
