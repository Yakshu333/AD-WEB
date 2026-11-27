# Alzheimer's XRAI Diagnostic Console — leakage-fixed rebuild

Extends Aksoy & Daou (2025), *Diagnostics* 15(20):2559, with two changes:

1. **Fixes the data leakage** that inflated the original paper's accuracy to ~99%.
2. **Adds a calibrated standalone HTML/CSS/JS web console** with explainable XRAI attribution visualizer.

## Why the original setup overfits

The paper builds a 33,984-image augmented dataset **first**, then splits it 70/15/15.
Augmented copies of the same source image can end up in both train and test — and
ModerateDemented has only **64 source images** behind its ~6,464 augmented ones, so
the risk of near-duplicate leakage there is severe. The paper's own symptoms match
this: 1.000 confidence on nearly every reported case, and perfect/near-perfect
recall on the smallest class.

## The fix, end to end

```
training/prepare_data.py   -> split the 6,400 ORIGINAL images (not the augmented set),
                               stratified, at the image level, BEFORE any augmentation
training/compute_stats.py  -> recompute normalization mean/std from the train split only
training/dataset.py        -> augmentation happens on the fly, train split only
training/train.py          -> class-weighted sampling, label smoothing, dropout,
                               early stopping on val LOSS, optional --kfold for
                               a more honest estimate on the tiny ModerateDemented class
training/calibrate.py      -> temperature scaling on val set, fixes the 1.000-confidence issue
training/evaluate.py       -> ONE-TIME test set evaluation (don't loop on this)
```

## Model Architectures

This project supports multiple CNN and hybrid CNN+Transformer architectures:

| Architecture | Description |
|--------------|-------------|
| `mobilenetv3_large_100` | MobileNetV3-Large (timm) — default baseline |
| `mobilenetv3_small_100` | MobileNetV3-Small (timm) |
| `mobilenetv2_100` | MobileNetV2 (timm) |
| `mobilenetv2` | MobileNetV2 (torchvision) — independent lightweight CNN |
| `ghostnet_100` | GhostNet (timm) |
| `shufflenetv2_100` | ShuffleNetV2 x1.0 (torchvision) — independent lightweight CNN |
| `shufflenet_transformer` | **Hybrid: ShuffleNetV2 spatial features + Transformer Encoder** |
| `spatial_hybrid_transformer` | Hybrid: MobileNetV2 spatial features + Transformer Encoder |
| `vit_tiny_patch16_224` | Vision Transformer (timm) |
| `swin_tiny_patch4_window7_224` | Swin Transformer (timm) |

### Architecture Comparison

```
MobileNetV2 (independent)
─────────────────────────
MRI (B,3,224,224)
    ↓
MobileNetV2 feature extractor
    ↓
Global Average Pooling → (B, 1280)
    ↓
Dropout + Linear → (B, 4)  [4 Alzheimer classes]


Pure ShuffleNetV2 (independent)
───────────────────────────────
MRI (B,3,224,224)
    ↓
ShuffleNetV2 feature extractor
    ↓
Global Average Pooling → (B, 1024)
    ↓
Dropout + Linear → (B, 4)


ShuffleNetV2 + Transformer (hybrid) — MAIN ARCHITECTURE
────────────────────────────────────────────────────────
MRI (B,3,224,224)
    ↓
Resize / Normalize
    ↓
ShuffleNetV2 (stops before global pooling)
    ↓
SPATIAL CNN FEATURE MAP (B, 1024, 7, 7)
    ↓
Spatial Tokenization: flatten H×W → (B, 49, 1024)
    ↓
Token Projection: Linear(1024 → 512)
    ↓
Positional Encoding (learnable, 49 positions)
    ↓
Optional CLS token prepended → (B, 50, 512)
    ↓
Transformer Encoder (2 layers, 8 heads, GELU, dropout=0.3)
    ↓
Aggregation: CLS token → (B, 512)
    ↓
LayerNorm + Dropout + Linear → (B, 4)


Vision Transformer (ViT)
────────────────────────
MRI (B,3,224,224)
    ↓
Patch Embedding (16×16 patches) → (B, 196, 192)
    ↓
Positional Encoding + CLS token
    ↓
Transformer Encoder
    ↓
CLS token → Classifier → (B, 4)


Swin Transformer
────────────────
MRI (B,3,224,224)
    ↓
Patch Embedding + Windowed Self-Attention
    ↓
Hierarchical Transformer
    ↓
Global Pooling → Classifier → (B, 4)
```

### ShuffleNetV2 + Transformer: Technical Details

**Why this design?**

- **ShuffleNetV2** provides efficient local visual feature extraction (channel shuffle + depthwise convolutions)
- **Spatial tokens** preserve the 7×7 spatial arrangement from the CNN feature map — each token represents a receptive field region in the original MRI
- **Transformer Encoder** models long-range spatial dependencies between these regions via multi-head self-attention
- **CLS token** aggregates global context for classification

**Key implementation choices:**

- Feature map extracted at **conv5 output**: `(B, 1024, 7, 7)` — 49 spatial tokens
- **Token projection**: `Linear(1024 → 512)` to match Transformer dimension
- **Learnable positional embeddings**: `(1, 49, 512)` — one per spatial position
- **CLS token**: learnable, prepended to sequence → `(B, 50, 512)`
- **Transformer**: 2 layers, 8 heads, `dim_feedforward=2048`, GELU, dropout=0.3
- **Classification**: LayerNorm → Dropout(0.3) → Linear(512 → 4)

This is **not** a Vision Transformer — the tokens come from CNN feature maps, not raw image patches.
This is **not** Swin — we use a standard Transformer Encoder over the full spatial sequence.
This is **not** a single-token Transformer — the Transformer receives 49 spatial tokens (50 with CLS).

## Run order

```bash
cd training
pip install torch torchvision timm scikit-learn pillow numpy

# 1. Point at the folder containing OriginalDataset/<ClassName>/*.jpg
#    (this is the "OriginalDataset" folder inside the Kaggle
#    uraninjo/augmented-alzheimer-mri-dataset download)
python prepare_data.py --data_root /path/to/kaggle/download --out splits.json

# 2. Recompute normalization stats from train split only
python compute_stats.py --splits splits.json
# -> paste the printed mean/std into dataset.py

# 3a. Standard single-split training (example with hybrid model)
python train.py --splits splits.json --arch shufflenet_transformer --epochs 40

#   -- or --

# 3b. k-fold cross-validation (recommended given how small ModerateDemented is)
python train.py --splits splits.json --arch shufflenet_transformer --kfold 5

# 4. Calibrate confidence (only after 3a, k-fold doesn't produce a single checkpoint)
python calibrate.py --ckpt checkpoints/shufflenet_transformer_best.pt --splits splits.json

# 5. Final, one-time check on the held-out test set
python evaluate.py --ckpt checkpoints/shufflenet_transformer_best.pt \
                    --splits splits.json \
                    --temperature_file checkpoints/shufflenet_transformer_best_temperature.json \
                    --arch shufflenet_transformer
```

Expect the test accuracy here to land noticeably **below** the paper's 99.18–99.47%,
probably somewhere in the 80s-low-90s depending on class — that's the honest
number the companion data-leakage review in the same special issue would predict
for a properly split AD MRI classifier. That's not a failure of this pipeline;
it's what "no leakage" costs you, and it's the number worth reporting.

## Project Architecture

```
├── frontend/                  -> Cyber Neuro-Terminal web UI (HTML, CSS, JS, 3D Canvas)
│   ├── index.html             -> Main diagnostic MRI console & test presets
│   ├── login.html             -> Clinical clearance authentication portal
│   ├── signup.html            -> Researcher account registration
│   ├── brain-demo.html        -> Interactive 3D draggable neural visualizer
│   ├── script.js              -> Standalone client-side inference & XRAI attribution visualizer
│   ├── auth.js                -> Standalone client-side auth & session controller
│   ├── auth-brain.js          -> Ambient background physics engine
│   └── samples/               -> Sample axial MRI slices for 1-click evaluation
│
└── training/                  -> Model training, data preparation & calibration pipelines
    ├── prepare_data.py        -> Leakage-free dataset splitting
    ├── compute_stats.py       -> Normalization mean/std computation
    ├── dataset.py             -> PyTorch dataset & augmentations
    ├── train.py               -> Model training & k-fold cross-validation
    ├── calibrate.py           -> Post-hoc temperature scaling calibration
    └── evaluate.py            -> Test split evaluation & metrics
```

## Running the Web Application

### 1. Launch with Node.js Server (`server.js`)
Zero external dependencies required — runs out of the box with built-in Node modules:
```bash
# Start server (defaults to port 3000, auto-increments if port is busy)
node server.js

# Or using npm
npm start

# Specify a custom port if desired
node server.js --port 5501
```

### 2. Local Development (Frontend + Backend Concurrently)
```bash
npm install
npm run dev
```
- **Frontend Dev Server** (live reload + `/api` proxy): `http://localhost:5173/`
- **Backend API Server**: `http://localhost:3000/`

### 3. Production & Cloud Deployment

1. Copy `.env.example` to `.env` and set `MONGODB_URI` to your production MongoDB / MongoDB Atlas connection string.
2. Start the production server (`npm start` serves both the REST API and all frontend views on `PORT`, bound to `0.0.0.0`):
```bash
NODE_ENV=production npm start
```
3. **Platform Manifests Included**:
   - **Render**: Blueprint ready via `render.yaml` (`healthCheckPath: /api/health`, set `MONGODB_URI` in Render dashboard).
   - **Railway / Heroku**: `Procfile` (`web: npm start`) and Node `>=18` engine specification in `package.json`.
   - **Docker**: Production container via `Dockerfile` & `.dockerignore`:
```bash
docker build -t alzheimers-xrai-terminal .
docker run -p 3000:3000 -e MONGODB_URI="mongodb+srv://..." alzheimers-xrai-terminal
```

### Features
- **Diagnostic Console** (`index.html`): Upload any T1/T2 axial MRI scan or choose from the built-in **1-click Test Presets** to test Non-Demented, Very Mild, Mild, and Moderate Demented scans.
- **Calibrated Dementia Staging**: MobileNet-V3 neural classification outputting temperature-scaled class probabilities.
- **Explainable XRAI Attribution**: Generates input-gradient saliency heatmaps (blended Jet colormap) and top salient regions mask with glowing cyber cyan contours.
- **Clinical Authentication** (`login.html` & `signup.html`): Fast local clinical clearance management with pre-seeded test accounts:
  - `dr.vance@neuro.org` / `Clearance2026!`
  - `9848012345` / `Research2026!`
- **Interactive 3D Visualizer** (`brain-demo.html`): 3D draggable neural visualizer with real-time physics.

## Honest limitations to keep in your writeup

- ModerateDemented has 64 source images total. Even leakage-free, no split of
  that size gives a statistically solid per-class estimate — report the
  k-fold mean ± std for it, not a single number.
- This is still single-institution, single-dataset (no OASIS/ADNI external
  validation) — flag that explicitly if this becomes a course report or paper,
  since it's the exact gap the field-wide leakage review calls out.
- Calibration (`calibrate.py`) fixes *reported confidence*, not accuracy. It
  makes "90% confident" mean roughly what it says; it doesn't make the model
  smarter.
- The XRAI visualization shows input-gradient attributions (not true XRAI
  integrated gradients). Transformer attention maps are available in the model
  but not yet exposed in the API — attention ≠ causal attribution.