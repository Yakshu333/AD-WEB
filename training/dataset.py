"""
training/dataset.py

Dataset loader and image transformations for Alzheimer's MRI classification.
Enforces the LEAKAGE-RESISTANT DATA PIPELINE:
- Training-only augmentations: rotation, horizontal flip, zoom/scale, intensity jitter.
- Validation and Test sets receive ONLY deterministic resize and normalization (NO augmentation).
"""

import json
from pathlib import Path
from PIL import Image
import torch
from torch.utils.data import Dataset
import torchvision.transforms as T

CLASSES = ["MildDemented", "ModerateDemented", "NonDemented", "VeryMildDemented"]
CLASS_TO_IDX = {c: i for i, c in enumerate(CLASSES)}

# Empirical mean & std for Alzheimer MRI dataset normalization
DEFAULT_MEAN = [0.2956, 0.2956, 0.2956]
DEFAULT_STD = [0.3059, 0.3059, 0.3058]


def build_transforms(image_size: int = 224, mean=None, std=None):
    """
    Builds training-only augmentation transforms and deterministic evaluation transforms.
    Ensures data leakage prevention.
    """
    if mean is None:
        mean = DEFAULT_MEAN
    if std is None:
        std = DEFAULT_STD

    # ── Training-Only Augmentation Pipeline ──
    # Matches Kmit Design: rotation, flip, zoom/scale, intensity jitter
    train_transform = T.Compose([
        T.Resize((image_size, image_size)),
        T.RandomHorizontalFlip(p=0.5),
        T.RandomRotation(degrees=10),
        T.RandomAffine(degrees=0, scale=(0.95, 1.05)),  # Zoom/scale
        T.ColorJitter(brightness=0.1, contrast=0.1),     # Intensity variation
        T.ToTensor(),
        T.Normalize(mean=mean, std=std),
    ])

    # ── Validation & Test Transforms (Zero Augmentation) ──
    eval_transform = T.Compose([
        T.Resize((image_size, image_size)),
        T.ToTensor(),
        T.Normalize(mean=mean, std=std),
    ])

    return train_transform, eval_transform


class MRIDataset(Dataset):
    """
    PyTorch Dataset loading MRI slices from filepath tuples (filepath, class_name).
    """
    def __init__(self, samples, transform=None):
        self.samples = samples
        self.transform = transform

    def __len__(self):
        return len(self.samples)

    def __getitem__(self, idx):
        filepath, class_name = self.samples[idx]
        image = Image.open(filepath).convert("RGB")
        label = CLASS_TO_IDX[class_name]

        if self.transform is not None:
            image = self.transform(image)

        return image, label


def load_splits(splits_path: str):
    """Loads stratified splits dictionary from JSON manifest."""
    with open(splits_path, "r") as f:
        return json.load(f)
