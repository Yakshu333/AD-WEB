"""
compute_stats.py

Calculates empirical channel mean and standard deviation from the train split.
"""

import argparse
import json
import torch
from PIL import Image
from torchvision.transforms import Functional as F
from dataset import CLASSES, load_splits


def compute_dataset_stats(splits_path, image_size=224):
    splits = load_splits(splits_path)
    train_samples = splits["train"]

    print(f"Computing stats from {len(train_samples)} training samples...")

    mean_sum = torch.zeros(3)
    std_sum = torch.zeros(3)
    count = 0

    for filepath, _ in train_samples:
        try:
            img = Image.open(filepath).convert("RGB")
            img = img.resize((image_size, image_size))
            tensor = F.to_tensor(img)  # Shape: (3, H, W), values [0, 1]

            mean_sum += tensor.mean(dim=[1, 2])
            std_sum += tensor.std(dim=[1, 2])
            count += 1
        except Exception as e:
            print(f"Error processing {filepath}: {e}")

    mean = (mean_sum / count).tolist()
    std = (std_sum / count).tolist()

    print("\nCalculated Channel Normalization Stats:")
    print(f"MEAN = [{mean[0]:.4f}, {mean[1]:.4f}, {mean[2]:.4f}]")
    print(f"STD  = [{std[0]:.4f}, {std[1]:.4f}, {std[2]:.4f}]")

    return mean, std


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--splits", type=str, default="splits.json", help="Path to splits.json")
    args = parser.parse_args()

    compute_dataset_stats(args.splits)
