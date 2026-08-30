"""
YOLOv8 Fine-Tuning Script for Indian License Plates
====================================================
This script fine-tunes a YOLOv8 model on a custom dataset
of Indian license plates for improved detection accuracy.

Usage:
    python fine_tune.py --data /path/to/dataset.yaml --epochs 100

Requires:
    pip install ultralytics
"""

import argparse
import os
from ultralytics import YOLO


def main():
    parser = argparse.ArgumentParser(
        description="Fine-tune YOLOv8 on Indian license plate dataset"
    )
    parser.add_argument(
        "--model",
        type=str,
        default="yolov8n.pt",
        help="Base model to fine-tune (default: yolov8n.pt)",
    )
    parser.add_argument(
        "--data",
        type=str,
        required=True,
        help="Path to dataset YAML file",
    )
    parser.add_argument("--epochs", type=int, default=100, help="Number of training epochs")
    parser.add_argument("--batch", type=int, default=16, help="Batch size")
    parser.add_argument("--imgsz", type=int, default=640, help="Image size")
    parser.add_argument("--device", type=str, default="0", help="CUDA device (0, 1, ...) or 'cpu'")
    parser.add_argument("--project", type=str, default="runs/train", help="Project directory")
    parser.add_argument("--name", type=str, default="indian_plates", help="Experiment name")
    parser.add_argument("--patience", type=int, default=20, help="Early stopping patience")
    parser.add_argument("--lr0", type=float, default=0.01, help="Initial learning rate")
    parser.add_argument("--resume", action="store_true", help="Resume training from last checkpoint")

    args = parser.parse_args()

    # Validate data path
    if not os.path.exists(args.data):
        print(f"Error: Dataset config not found at {args.data}")
        print("Please create a dataset.yaml file. See README.md for details.")
        return

    print("=" * 60)
    print("YOLOv8 Fine-Tuning for Indian License Plates")
    print("=" * 60)
    print(f"Base model: {args.model}")
    print(f"Dataset:    {args.data}")
    print(f"Epochs:     {args.epochs}")
    print(f"Batch size: {args.batch}")
    print(f"Image size: {args.imgsz}")
    print(f"Device:     {args.device}")
    print("=" * 60)

    # Load base model
    model = YOLO(args.model)

    # Train with augmentation settings optimized for license plates
    results = model.train(
        data=args.data,
        epochs=args.epochs,
        batch=args.batch,
        imgsz=args.imgsz,
        device=args.device,
        project=args.project,
        name=args.name,
        patience=args.patience,
        lr0=args.lr0,
        resume=args.resume,
        # Augmentation settings
        hsv_h=0.015,         # Hue variation
        hsv_s=0.5,           # Saturation variation
        hsv_v=0.3,           # Value/brightness variation
        degrees=5.0,         # Slight rotation (plates are mostly horizontal)
        translate=0.1,       # Translation
        scale=0.3,           # Scale variation
        shear=2.0,           # Slight shear
        perspective=0.0005,  # Perspective transform
        flipud=0.0,          # No vertical flip (text would be inverted)
        fliplr=0.0,          # No horizontal flip (text would be mirrored)
        mosaic=0.8,          # Mosaic augmentation
        mixup=0.1,           # MixUp augmentation
        blur=0.05,           # Motion blur (simulates moving vehicles)
        # Optimization
        optimizer="AdamW",
        cos_lr=True,         # Cosine learning rate schedule
        warmup_epochs=3.0,
        # Saving
        save=True,
        save_period=10,      # Save checkpoint every N epochs
        val=True,
        plots=True,
    )

    print("\n" + "=" * 60)
    print("Training Complete!")
    print("=" * 60)
    print(f"Best model saved to: {args.project}/{args.name}/weights/best.pt")
    print(f"Last model saved to: {args.project}/{args.name}/weights/last.pt")
    print("\nTo use the fine-tuned model, copy best.pt to backend/models/best.pt")

    # Run validation
    print("\nRunning validation...")
    metrics = model.val()
    print(f"mAP50:    {metrics.box.map50:.4f}")
    print(f"mAP50-95: {metrics.box.map:.4f}")


if __name__ == "__main__":
    main()
