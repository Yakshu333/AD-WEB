"""
training/model.py

Hybrid Model Architecture: ShuffleNetV2 CNN + Transformer Encoder
Implements the exact Kmit Design specifications:

Pipeline:
    1. MRI Image: (B, 3, 224, 224)
    2. ShuffleNetV2 CNN feature extraction -> Spatial Feature Map (B, 1024, 7, 7)
    3. Spatial Tokenization: Reshape (7 x 7 = 49) -> 49 Spatial Tokens (B, 49, 1024)
    4. Linear Projection: 1024 -> 512 -> (B, 49, 512)
    5. Prepend CLS Token + Add Positional Embedding -> (B, 50, 512) (1 CLS + 49 tokens)
    6. Transformer Encoder: 2 layers, 8 heads, d_model=512, d_ff=2048, dropout=0.3, GELU
    7. Classification Head: CLS Token Global Representation -> Linear(512 -> 4)
    8. Four-Class Prediction: MildDemented, ModerateDemented, NonDemented, VeryMildDemented
"""

import torch
import torch.nn as nn
import torchvision.models as tv_models

CLASSES = ["MildDemented", "ModerateDemented", "NonDemented", "VeryMildDemented"]
NUM_CLASSES = len(CLASSES)


class ShuffleNetTransformerHybrid(nn.Module):
    """
    Hybrid ShuffleNetV2 + Vision Transformer Encoder Architecture.
    """
    def __init__(
        self,
        num_classes: int = 4,
        transformer_dim: int = 512,
        num_heads: int = 8,
        num_layers: int = 2,
        dim_feedforward: int = 2048,
        dropout: float = 0.3,
        pretrained_backbone: bool = True,
    ):
        super().__init__()
        self.num_classes = num_classes
        self.transformer_dim = transformer_dim
        self.num_heads = num_heads
        self.num_layers = num_layers

        # ── 1. CNN Feature Extractor (ShuffleNetV2 x1.0) ──
        # Stops before global pooling and classifier to preserve 7x7 spatial feature map
        base = tv_models.shufflenet_v2_x1_0(
            weights=tv_models.ShuffleNet_V2_X1_0_Weights.IMAGENET1K_V1 if pretrained_backbone else None
        )
        self.cnn_backbone = nn.Sequential(
            base.conv1,
            base.maxpool,
            base.stage2,
            base.stage3,
            base.stage4,
            base.conv5,
        )
        self.cnn_channels = 1024  # Output channels of conv5
        self.num_spatial_tokens = 49  # 7 x 7 = 49 spatial patches

        # ── 2. Linear Projection: 1024 -> 512 ──
        self.token_projection = nn.Linear(self.cnn_channels, transformer_dim)

        # ── 3. CLS Token & Learnable Positional Embeddings ──
        # Total tokens = 1 CLS token + 49 spatial tokens = 50 tokens
        self.cls_token = nn.Parameter(torch.zeros(1, 1, transformer_dim))
        self.pos_embedding = nn.Parameter(torch.zeros(1, 1 + self.num_spatial_tokens, transformer_dim))
        
        # Initialize token parameters
        nn.init.trunc_normal_(self.cls_token, std=0.02)
        nn.init.trunc_normal_(self.pos_embedding, std=0.02)
        self.pos_drop = nn.Dropout(p=dropout)

        # ── 4. Transformer Encoder ──
        # Configuration: Embedding dim 512, 8 heads, 2 layers, FFN dim 2048, GELU, dropout 0.3
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=transformer_dim,
            nhead=num_heads,
            dim_feedforward=dim_feedforward,
            dropout=dropout,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        self.transformer_encoder = nn.TransformerEncoder(
            encoder_layer=encoder_layer,
            num_layers=num_layers,
        )

        # ── 5. Classification Head ──
        self.norm = nn.LayerNorm(transformer_dim)
        self.head_drop = nn.Dropout(p=dropout)
        self.classifier = nn.Linear(transformer_dim, num_classes)

    def forward_features(self, x: torch.Tensor) -> torch.Tensor:
        """
        Extracts spatial feature map and transforms into tokens with positional encoding.
        Input: (B, 3, 224, 224) -> Output: (B, 50, 512)
        """
        B = x.shape[0]

        # 1. CNN Feature extraction: (B, 3, 224, 224) -> (B, 1024, 7, 7)
        feat_map = self.cnn_backbone(x)

        # 2. Reshape spatial map into tokens: (B, 1024, 7, 7) -> (B, 49, 1024)
        tokens = feat_map.flatten(2).transpose(1, 2)

        # 3. Linear projection: (B, 49, 1024) -> (B, 49, 512)
        tokens = self.token_projection(tokens)

        # 4. Prepend learnable CLS token: (B, 1, 512) + (B, 49, 512) -> (B, 50, 512)
        cls_tokens = self.cls_token.expand(B, -1, -1)
        tokens = torch.cat([cls_tokens, tokens], dim=1)

        # 5. Add learnable positional embeddings (50, 512)
        tokens = tokens + self.pos_embedding
        tokens = self.pos_drop(tokens)

        # 6. Transformer Encoder layers (2x Multi-Head Self-Attention + FFN 2048)
        encoded = self.transformer_encoder(tokens)
        return encoded

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        """
        Forward pass producing class logits.
        Input: (B, 3, 224, 224) -> Output: (B, num_classes)
        """
        # (B, 50, 512)
        encoded = self.forward_features(x)

        # Global representation: extract CLS token at index 0 -> (B, 512)
        cls_rep = encoded[:, 0]

        # LayerNorm + Dropout + Linear Head
        cls_rep = self.norm(cls_rep)
        cls_rep = self.head_drop(cls_rep)
        logits = self.classifier(cls_rep)

        return logits


def build_model(pretrained_backbone: bool = True) -> ShuffleNetTransformerHybrid:
    """Convenience factory matching Kmit Design specification."""
    return ShuffleNetTransformerHybrid(
        num_classes=4,
        transformer_dim=512,
        num_heads=8,
        num_layers=2,
        dim_feedforward=2048,
        dropout=0.3,
        pretrained_backbone=pretrained_backbone,
    )


if __name__ == "__main__":
    # Smoke test model shapes
    model = build_model(pretrained_backbone=False)
    dummy_input = torch.randn(2, 3, 224, 224)
    out = model(dummy_input)
    print("Model Output Shape:", out.shape)
    assert out.shape == (2, 4), f"Expected (2, 4), got {out.shape}"
    print("Architecture verification passed!")
