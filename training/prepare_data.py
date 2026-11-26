"""
training/prepare_data.py

LEAKAGE-RESISTANT DATA PIPELINE: Step 1 & 2
- Original MRI Images -> Stratified Split: 70% Train, 15% Validation, 15% Test
- Splitting happens at the individual source image level BEFORE any augmentation.
- Prevents data leakage and ensures trustworthy, fair evaluation.
"""

import argparse
import json
import random
from pathlib import Path
from collections import defaultdict

CLASSES = ["MildDemented", "ModerateDemented", "NonDemented", "VeryMildDemented"]


def stratified_split(files_by_class, train_frac=0.70, val_frac=0.15, seed=42):
    """
    Stratified split at the individual image level:
    70% Train, 15% Validation, 15% Held-Out Test.
    """
    rng = random.Random(seed)
    splits = {"train": [], "val": [], "test": []}

    print("\n" + "=" * 70)
    print("STRATIFIED DATASET SPLIT (70% Train | 15% Validation | 15% Test)")
    print("=" * 70)

    for cls, files in files_by_class.items():
        files = list(files)
        rng.shuffle(files)
        n = len(files)
        n_train = int(round(n * train_frac))
        n_val = int(round(n * val_frac))
        
        # Guard against zero samples in tiny classes
        n_train = min(n_train, n - 2) if n > 2 else max(n - 1, 0)
        n_val = max(1, n_val) if n - n_train > 1 else 0

        train_files = files[:n_train]
        val_files = files[n_train:n_train + n_val]
        test_files = files[n_train + n_val:]

        for f in train_files:
            splits["train"].append((str(f.resolve()), cls))
        for f in val_files:
            splits["val"].append((str(f.resolve()), cls))
        for f in test_files:
            splits["test"].append((str(f.resolve()), cls))

        print(f"Class: {cls:20s} Total: {n:5d}  | Train: {len(train_files):5d} | Val: {len(val_files):5d} | Test: {len(test_files):5d}")

    print("-" * 70)
    print(f"TOTALS: Train={len(splits['train'])} | Val={len(splits['val'])} | Test={len(splits['test'])}")
    print("=" * 70 + "\n")

    return splits


def main():
    parser = argparse.ArgumentParser(description="Leakage-Free Stratified Dataset Splitting")
    parser.add_argument("--data_root", type=str, required=True,
                        help="Path to folder containing class directories (e.g. MildDemented, etc.)")
    parser.add_argument("--out", type=str, default="splits.json",
                        help="Output path for splits JSON manifest")
    parser.add_argument("--train_frac", type=float, default=0.70)
    parser.add_argument("--val_frac", type=float, default=0.15)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    root = Path(args.data_root)
    # Check if inside an OriginalDataset or dataset subfolder
    if (root / "OriginalDataset").exists():
        root = root / "OriginalDataset"
    elif (root / "dataset").exists():
        root = root / "dataset"

    files_by_class = defaultdict(list)
    for cls in CLASSES:
        cls_dir = root / cls
        if not cls_dir.exists():
            raise FileNotFoundError(f"Missing class folder for '{cls}' in: {root}")
        for ext in ("*.jpg", "*.jpeg", "*.png"):
            files_by_class[cls].extend(sorted(cls_dir.glob(ext)))

    splits = stratified_split(files_by_class, args.train_frac, args.val_frac, args.seed)

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "w") as f:
        json.dump(splits, f, indent=2)

    print(f"Successfully generated stratified manifest at: {out_path.resolve()}")


if __name__ == "__main__":
    main()
