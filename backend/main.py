from fastapi import FastAPI, File, UploadFile, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from ultralytics import YOLO
import easyocr
import numpy as np
from PIL import Image
import io
import cv2
import tempfile
import os
import re
import base64
import json
import traceback
from PIL import UnidentifiedImageError
from tracker import VehicleTracker

# Initialize FastAPI app
app = FastAPI(
    title="AVNPDetect API",
    description="AI-Powered Vehicle Number Plate Detection & Recognition",
    version="2.0.0",
)

# CORS — allow frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ──────────────────────────────────────────────
# Load YOLO model and OCR reader once at startup
# ──────────────────────────────────────────────
model_paths = ["models/best.pt", "backend/models/best.pt", "./models/best.pt"]
model = None
for path in model_paths:
    if os.path.exists(path):
        print(f"Loading YOLO model from: {path}")
        try:
            model = YOLO(path)
            print(f"✓ YOLO model loaded successfully from {path}")
            break
        except Exception as e:
            print(f"Error loading model from {path}: {e}")
            continue

if model is None:
    raise FileNotFoundError(f"Could not find YOLO model. Tried: {model_paths}")

print("Initializing EasyOCR...")
try:
    reader = easyocr.Reader(['en'], gpu=False)
    print("✓ EasyOCR initialized successfully")
except Exception as e:
    print(f"Error initializing EasyOCR: {e}")
    raise


# ──────────────────────────────────────────────
# Utility functions
# ──────────────────────────────────────────────
def clean_plate_text(text):
    """Clean and validate license plate text."""
    if not text:
        return None
    text = text.strip()
    text = re.sub(r'[^A-Z0-9\s\-]', '', text.upper())
    text = ' '.join(text.split())
    if len(text) < 2:
        return None
    return text if text else None


def process_frame(frame_np, frame_idx=0):
    """Run YOLO + OCR on a single frame. Returns list of detection dicts."""
    detections = []
    try:
        results = model(frame_np, conf=0.25)

        if results[0].boxes is None or len(results[0].boxes) == 0:
            return detections

        frame_pil = Image.fromarray(frame_np) if isinstance(frame_np, np.ndarray) else frame_np

        for box in results[0].boxes:
            x1, y1, x2, y2 = map(int, box.xyxy[0])
            confidence = float(box.conf[0])

            if x2 <= x1 or y2 <= y1:
                continue

            # Crop with padding
            padding = 10
            x1p = max(0, x1 - padding)
            y1p = max(0, y1 - padding)
            x2p = min(frame_pil.width, x2 + padding)
            y2p = min(frame_pil.height, y2 + padding)
            cropped = frame_pil.crop((x1p, y1p, x2p, y2p))

            if cropped.size[0] < 20 or cropped.size[1] < 10:
                continue

            # Prepare for OCR
            cropped_np = np.array(cropped)
            if len(cropped_np.shape) == 2:
                ocr_img = cv2.cvtColor(cropped_np, cv2.COLOR_GRAY2BGR)
            elif cropped_np.shape[2] == 3:
                ocr_img = cv2.cvtColor(cropped_np, cv2.COLOR_RGB2BGR)
            else:
                ocr_img = cropped_np

            # Run OCR
            plate_text = None
            ocr_confidence = 0.0

            try:
                ocr_result = reader.readtext(ocr_img)
                if ocr_result:
                    for detection in ocr_result:
                        if len(detection) >= 2:
                            raw_text = str(detection[1]).strip()
                            conf = float(detection[2]) if len(detection) > 2 else 0.8
                        else:
                            continue
                        cleaned = clean_plate_text(raw_text)
                        if cleaned and conf > 0.3:
                            length_bonus = min(len(cleaned) / 10.0, 0.3)
                            weighted = conf * (1 + length_bonus)
                            prev_weighted = ocr_confidence * (1 + min(len(plate_text) / 10.0, 0.3)) if plate_text else 0
                            if weighted > prev_weighted:
                                plate_text = cleaned
                                ocr_confidence = conf
            except Exception:
                # Fallback: try with denoising
                try:
                    gray = cv2.cvtColor(ocr_img, cv2.COLOR_BGR2GRAY) if len(ocr_img.shape) == 3 else ocr_img
                    denoised = cv2.fastNlMeansDenoising(gray, None, 7, 7, 21)
                    ocr_img_dn = cv2.cvtColor(denoised, cv2.COLOR_GRAY2BGR)
                    ocr_result = reader.readtext(ocr_img_dn)
                    if ocr_result:
                        for detection in ocr_result:
                            if len(detection) >= 2:
                                raw_text = str(detection[1]).strip()
                                conf = float(detection[2]) if len(detection) > 2 else 0.8
                                cleaned = clean_plate_text(raw_text)
                                if cleaned and conf > 0.3:
                                    plate_text = cleaned
                                    ocr_confidence = conf
                except Exception:
                    pass

            if plate_text:
                detections.append({
                    "text": plate_text,
                    "bbox": [x1, y1, x2, y2],
                    "confidence": confidence,
                    "ocr_confidence": ocr_confidence,
                    "frame": frame_idx,
                })
    except Exception as e:
        print(f"Frame processing error: {e}")

    return detections


# ──────────────────────────────────────────────
# Health check
# ──────────────────────────────────────────────
@app.get("/")
def home():
    return {"message": "AVNPDetect API v2.0 🚗💨", "status": "running"}


# ──────────────────────────────────────────────
# Detection endpoint (image/video upload)
# ──────────────────────────────────────────────
@app.post("/detect/")
async def detect_plate(file: UploadFile = File(...)):
    try:
        contents = await file.read()

        # Detect if video
        is_video = False
        if file.content_type and file.content_type.startswith("video"):
            is_video = True
        else:
            fname = (file.filename or "").lower()
            if any(fname.endswith(ext) for ext in ('.mp4', '.mov', '.avi', '.mkv', '.webm')):
                is_video = True

        video_frames = None

        if is_video:
            with tempfile.NamedTemporaryFile(delete=False, suffix=os.path.splitext(file.filename or "")[-1]) as tmp:
                tmp.write(contents)
                tmp_path = tmp.name
            try:
                cap = cv2.VideoCapture(tmp_path)
                if not cap.isOpened():
                    return JSONResponse(status_code=400, content={"error": "Could not open video"})

                frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
                max_frames = 8
                sampled = []
                if frame_count > 0:
                    for i in range(min(max_frames, frame_count)):
                        sampled.append(int(i * frame_count / max_frames))
                else:
                    sampled = list(range(max_frames))

                frames = []
                for idx in sampled:
                    cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
                    ok, frame = cap.read()
                    if ok and frame is not None:
                        frames.append(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                cap.release()

                if not frames:
                    return JSONResponse(status_code=400, content={"error": "No frames read from video"})
                video_frames = frames
            finally:
                try:
                    os.unlink(tmp_path)
                except Exception:
                    pass
        else:
            try:
                image = Image.open(io.BytesIO(contents)).convert("RGB")
            except UnidentifiedImageError:
                return JSONResponse(status_code=400, content={"error": "Unsupported file format"})

        # Process frames
        frames_to_process = video_frames if video_frames else [np.array(image)]
        tracker = VehicleTracker(iou_threshold=0.25, max_age=5, min_hits=1)
        all_detections = []
        debug_info = {"frame_count": 0, "yolo_detections": 0, "ocr_attempts": 0, "ocr_successes": 0, "boxes_processed": 0}

        for frame_idx, frame in enumerate(frames_to_process):
            debug_info["frame_count"] += 1
            frame_dets = process_frame(frame, frame_idx)
            debug_info["boxes_processed"] += len(frame_dets)
            debug_info["ocr_successes"] += len(frame_dets)

            # Update tracker
            tracker.update(frame_dets)
            all_detections.extend(frame_dets)

        # Deduplicate using tracker
        unique_plates = tracker.get_unique_plates()
        detected_texts = [p["text"] for p in unique_plates]
        seen = {}
        for det in all_detections:
            seen[det["text"]] = seen.get(det["text"], 0) + 1

        if detected_texts:
            return {
                "detected_texts": detected_texts,
                "counts": seen,
                "detections": all_detections,
                "is_video": is_video,
                "debug": debug_info,
            }
        else:
            return {
                "message": "No license plate detected 😢",
                "is_video": is_video,
                "debug": debug_info,
            }

    except Exception as e:
        error_trace = traceback.format_exc()
        print(f"Detection error: {e}\n{error_trace}")
        return JSONResponse(
            status_code=500,
            content={"error": "Internal server error", "detail": str(e)},
        )


# ──────────────────────────────────────────────
# WebSocket — Real-time detection
# ──────────────────────────────────────────────
@app.websocket("/ws/detect")
async def websocket_detect(websocket: WebSocket):
    await websocket.accept()
    tracker = VehicleTracker(iou_threshold=0.3, max_age=15, min_hits=1)
    print("WebSocket client connected")

    try:
        while True:
            data = await websocket.receive_text()
            try:
                msg = json.loads(data)
                frame_b64 = msg.get("frame", "")
                if not frame_b64:
                    await websocket.send_json({"error": "No frame data"})
                    continue

                # Decode base64 frame
                img_bytes = base64.b64decode(frame_b64)
                nparr = np.frombuffer(img_bytes, np.uint8)
                frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

                if frame is None:
                    await websocket.send_json({"error": "Invalid frame"})
                    continue

                # Convert BGR to RGB
                frame_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)

                # Detect
                frame_dets = process_frame(frame_rgb)

                # Update tracker
                tracked = tracker.update(frame_dets)

                # Send results
                await websocket.send_json({
                    "detections": tracked,
                    "frame_detections": len(frame_dets),
                })

            except json.JSONDecodeError:
                await websocket.send_json({"error": "Invalid JSON"})
            except Exception as e:
                print(f"WS frame error: {e}")
                await websocket.send_json({"error": str(e)})

    except WebSocketDisconnect:
        print("WebSocket client disconnected")
    except Exception as e:
        print(f"WebSocket error: {e}")


# ──────────────────────────────────────────────
# Run the app
# ──────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
