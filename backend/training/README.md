# Fine-Tuning YOLOv8 for Indian License Plates

## Overview

This guide walks you through fine-tuning the YOLOv8 model on Indian license plate datasets for significantly improved detection accuracy on regional plates.

## Prerequisites

- Python 3.8+
- NVIDIA GPU with CUDA support (recommended)
- `pip install ultralytics`

## Step 1: Obtain Dataset

### Option A: Roboflow (Recommended)
1. Visit [Roboflow Universe](https://universe.roboflow.com/) and search for "Indian license plate"
2. Recommended datasets:
   - "Indian Vehicle Number Plate Detection" 
   - "Indian License Plate Recognition"
3. Export in **YOLOv8 format**
4. Download and extract to a folder (e.g., `datasets/indian_plates/`)

### Option B: Kaggle
1. Search Kaggle for "Indian number plate dataset"
2. Download and convert annotations to YOLO format if needed

### Option C: Custom Collection
1. Collect images of Indian vehicles (500+ recommended)
2. Use [LabelImg](https://github.com/HumanSignal/labelImg) or [Roboflow](https://roboflow.com) for annotation
3. Label bounding boxes around license plates
4. Export in YOLO format

## Step 2: Dataset Structure

Your dataset should follow this structure:

```
datasets/indian_plates/
├── data.yaml
├── train/
│   ├── images/
│   │   ├── img001.jpg
│   │   ├── img002.jpg
│   │   └── ...
│   └── labels/
│       ├── img001.txt
│       ├── img002.txt
│       └── ...
├── valid/
│   ├── images/
│   └── labels/
└── test/
    ├── images/
    └── labels/
```

### data.yaml example:
```yaml
train: ./train/images
val: ./valid/images
test: ./test/images

nc: 1
names: ['license_plate']
```

### Label format (YOLO):
Each `.txt` file contains one line per object:
```
class_id center_x center_y width height
```
All values are normalized (0-1). Example:
```
0 0.5123 0.4567 0.1234 0.0567
```

## Step 3: Run Fine-Tuning

```bash
# Basic training
python fine_tune.py --data datasets/indian_plates/data.yaml --epochs 100

# With custom settings
python fine_tune.py \
  --data datasets/indian_plates/data.yaml \
  --model yolov8s.pt \
  --epochs 150 \
  --batch 8 \
  --imgsz 640 \
  --device 0 \
  --name indian_plates_v2

# Resume interrupted training
python fine_tune.py \
  --data datasets/indian_plates/data.yaml \
  --resume
```

## Step 4: Evaluate Results

After training, check the results in `runs/train/indian_plates/`:
- `results.png` — Training curves
- `confusion_matrix.png` — Class confusion matrix
- `val_batch*_pred.jpg` — Validation predictions
- `weights/best.pt` — Best model weights

Target metrics:
- **mAP50 > 0.85** — Good detection accuracy
- **mAP50-95 > 0.60** — Robust across IoU thresholds

## Step 5: Deploy

Copy the fine-tuned model to replace the existing one:

```bash
cp runs/train/indian_plates/weights/best.pt ../models/best.pt
```

Restart the backend server to load the new model.

## Tips for Better Results

1. **More data is better** — Aim for 1000+ images with diverse conditions
2. **Include variety** — Day/night, rain, different angles, distances, plate types
3. **Indian plate types** — Include both white (private) and yellow (commercial) plates
4. **Resolution** — Use at least 640x640 images
5. **Augmentation** — The script already includes optimized augmentations
6. **Transfer learning** — Starting from `yolov8s.pt` (small) or `yolov8m.pt` (medium) may give better results than `yolov8n.pt` (nano)
