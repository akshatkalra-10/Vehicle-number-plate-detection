from fastapi import FastAPI, File, UploadFile, HTTPException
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
import traceback
from PIL import UnidentifiedImageError

# Initialize FastAPI app
app = FastAPI()

# Allow requests from your frontend (React, etc.)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # replace with your frontend URL later for security
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ------------------------------
# ✅ Load your trained YOLO model and OCR reader once at startup
# ------------------------------
# Try different possible model paths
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
    # Initialize EasyOCR reader for English
    ocr = easyocr.Reader(['en'], gpu=False)  # Set gpu=True if you have GPU
    print("✓ EasyOCR initialized successfully")
except Exception as e:
    print(f"Error initializing EasyOCR: {e}")
    raise

# ------------------------------
# ✅ Root route (health check)
# ------------------------------
@app.get("/")
def home():
    return {"message": "Vehicle Plate Detection API is running 🚗💨"}

# ------------------------------
# ✅ Detection + OCR route
# ------------------------------
@app.post("/detect/")
async def detect_plate(file: UploadFile = File(...)):
    try:
        # Read uploaded image
        contents = await file.read()
        # If a video is uploaded, PIL will fail. Detect common video content types or extensions
        is_video = False
        if file.content_type and file.content_type.startswith("video"):
            is_video = True
        else:
            # Fallback: check filename extension
            fname = (file.filename or "").lower()
            video_exts = ('.mp4', '.mov', '.avi', '.mkv', '.webm')
            if any(fname.endswith(ext) for ext in video_exts):
                is_video = True

        video_frames = None  # Initialize variable
        
        if is_video:
            # Save to a temporary file and sample multiple frames with OpenCV
            with tempfile.NamedTemporaryFile(delete=False, suffix=os.path.splitext(file.filename or "")[-1]) as tmp:
                tmp.write(contents)
                tmp_path = tmp.name
            try:
                cap = cv2.VideoCapture(tmp_path)
                if not cap.isOpened():
                    return JSONResponse(
                        status_code=400,
                        content={"error": "Could not open the uploaded video file"}
                    )

                frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
                fps = cap.get(cv2.CAP_PROP_FPS) or 25

                # Sample up to max_frames evenly across the video duration
                max_frames = 8
                sampled_indices = []
                if frame_count > 0:
                    for i in range(min(max_frames, frame_count)):
                        idx = int(i * frame_count / max_frames)
                        sampled_indices.append(idx)
                else:
                    # If frame count is not available, try to read a small number of frames sequentially
                    sampled_indices = list(range(max_frames))

                frames = []
                for idx in sampled_indices:
                    cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
                    ok, frame = cap.read()
                    if not ok or frame is None:
                        continue
                    frame_rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    frames.append(frame_rgb)

                cap.release()

                if not frames:
                    return JSONResponse(
                        status_code=400,
                        content={"error": "Could not read frames from the uploaded video"}
                    )

                # Keep frames for multi-frame processing. Use first frame for compatibility with image flow.
                image_np = frames[0]
                image = Image.fromarray(image_np)
                video_frames = frames
            finally:
                try:
                    if 'tmp_path' in locals():
                        os.unlink(tmp_path)
                except Exception:
                    pass
        else:
            try:
                image = Image.open(io.BytesIO(contents)).convert("RGB")
            except UnidentifiedImageError:
                return JSONResponse(
                    status_code=400,
                    content={"error": "Uploaded file is not a supported image or video"}
                )
            image_np = np.array(image)
            video_frames = None

        # Run YOLO detection across one or multiple frames and aggregate OCR results
        detected_texts = []
        seen = {}
        detections = []  # Store detection info with bounding boxes
        debug_info = {
            "yolo_detections": 0,
            "boxes_processed": 0,
            "ocr_attempts": 0,
            "ocr_successes": 0,
            "frame_count": 0
        }

        # Determine frames to process: single image or multiple video frames
        if video_frames is not None:
            frames_to_process = video_frames
        else:
            frames_to_process = [image_np]

        for frame_idx, frame in enumerate(frames_to_process):
            try:
                debug_info["frame_count"] += 1
                # Run YOLO with lower confidence threshold to catch more detections
                results = model(frame, conf=0.25)  # Lower confidence threshold (default is 0.25)
                
                # Check if any detections were made
                if results[0].boxes is None or len(results[0].boxes) == 0:
                    print(f"Frame {frame_idx}: No YOLO detections")
                    continue
                
                debug_info["yolo_detections"] += len(results[0].boxes)
                print(f"Frame {frame_idx}: YOLO detected {len(results[0].boxes)} boxes")
                    
                # Loop through detected boxes for this frame
                for box_idx, box in enumerate(results[0].boxes):
                    try:
                        debug_info["boxes_processed"] += 1
                        x1, y1, x2, y2 = map(int, box.xyxy[0])
                        confidence = float(box.conf[0])
                        
                        print(f"  Box {box_idx}: bbox=({x1},{y1},{x2},{y2}), conf={confidence:.2f}")
                        
                        # Ensure valid bounding box
                        if x2 <= x1 or y2 <= y1:
                            print(f"    Invalid bbox, skipping")
                            continue
                        
                        # Ensure we have a PIL image to crop from
                        if isinstance(frame, np.ndarray):
                            frame_pil = Image.fromarray(frame)
                        else:
                            frame_pil = frame
                        
                        # Crop the license plate region with some padding
                        padding = 10  # Increased padding for better OCR
                        x1_pad = max(0, x1 - padding)
                        y1_pad = max(0, y1 - padding)
                        x2_pad = min(frame_pil.width, x2 + padding)
                        y2_pad = min(frame_pil.height, y2 + padding)
                        cropped = frame_pil.crop((x1_pad, y1_pad, x2_pad, y2_pad))
                        
                        # Skip if cropped region is too small
                        if cropped.size[0] < 20 or cropped.size[1] < 10:
                            print(f"    Cropped region too small: {cropped.size}, skipping")
                            continue
                        
                        # Save debug image (optional - uncomment to save cropped images)
                        # debug_dir = "debug_crops"
                        # os.makedirs(debug_dir, exist_ok=True)
                        # cropped.save(f"{debug_dir}/crop_frame{frame_idx}_box{box_idx}.png")
                        # print(f"    Saved debug crop to {debug_dir}/crop_frame{frame_idx}_box{box_idx}.png")

                        # Advanced preprocessing for better OCR results
                        cropped_np = np.array(cropped)
                        
                        # Convert to grayscale if needed
                        if len(cropped_np.shape) == 3:
                            gray = cv2.cvtColor(cropped_np, cv2.COLOR_RGB2GRAY)
                        else:
                            gray = cropped_np.copy()
                        
                        # Get dimensions
                        height, width = gray.shape
                        
                        # Try multiple preprocessing approaches for better OCR
                        ocr_attempts_list = []
                        
                        # Approach 1: Enhanced Original (with sharpening)
                        if len(cropped_np.shape) == 3:
                            enhanced = cv2.detailEnhance(cropped_np, sigma_s=10, sigma_r=0.15)
                            ocr_attempts_list.append(("Enhanced Original", enhanced))
                        
                        # Approach 2: Grayscale with denoising
                        denoised = cv2.fastNlMeansDenoising(gray, None, 10, 7, 21)
                        ocr_attempts_list.append(("Denoised Grayscale", denoised))
                        
                        # Approach 3: Resized + Enhanced (for small images)
                        if width < 150 or height < 40:
                            scale = max(150 / width, 40 / height, 2.5)
                            new_width = int(width * scale)
                            new_height = int(height * scale)
                            resized = cv2.resize(gray, (new_width, new_height), interpolation=cv2.INTER_CUBIC)
                            # Apply sharpening to resized image
                            kernel = np.array([[-1,-1,-1], [-1,9,-1], [-1,-1,-1]])
                            sharpened = cv2.filter2D(resized, -1, kernel)
                            ocr_attempts_list.append(("Resized Sharpened", sharpened))
                        
                        # Approach 4: Adaptive Thresholding (better than OTSU for varying lighting)
                        adaptive_thresh = cv2.adaptiveThreshold(
                            gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, 
                            cv2.THRESH_BINARY, 11, 2
                        )
                        ocr_attempts_list.append(("Adaptive Threshold", adaptive_thresh))
                        
                        # Approach 5: OTSU Thresholding
                        _, otsu_thresh = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
                        ocr_attempts_list.append(("OTSU Threshold", otsu_thresh))
                        
                        # Approach 6: Morphological operations (to clean up the image)
                        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (2, 2))
                        morph = cv2.morphologyEx(otsu_thresh, cv2.MORPH_CLOSE, kernel)
                        morph = cv2.morphologyEx(morph, cv2.MORPH_OPEN, kernel)
                        ocr_attempts_list.append(("Morphological Cleaned", morph))
                        
                        # Approach 7: CLAHE (Contrast Limited Adaptive Histogram Equalization)
                        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8,8))
                        clahe_img = clahe.apply(gray)
                        ocr_attempts_list.append(("CLAHE Enhanced", clahe_img))
                        
                        # Approach 8: Inverted (sometimes text is white on dark background)
                        inverted = cv2.bitwise_not(gray)
                        ocr_attempts_list.append(("Inverted", inverted))
                        
                        # Approach 9: High contrast version
                        alpha = 1.5  # Contrast control
                        beta = 10    # Brightness control
                        high_contrast = cv2.convertScaleAbs(gray, alpha=alpha, beta=beta)
                        ocr_attempts_list.append(("High Contrast", high_contrast))
                        
                        debug_info["ocr_attempts"] += 1
                        plate_text = None
                        ocr_confidence = 0.0
                        best_approach = None
                        
                        # Helper function to clean and validate license plate text
                        def clean_plate_text(text):
                            """Clean and validate license plate text"""
                            if not text:
                                return None
                            
                            # Remove common OCR errors
                            text = text.strip()
                            
                            # Remove special characters that are common OCR mistakes
                            # Keep alphanumeric, spaces, and common plate characters
                            import re
                            # Allow alphanumeric, spaces, hyphens, and common characters
                            text = re.sub(r'[^A-Z0-9\s\-]', '', text.upper())
                            
                            # Remove extra spaces
                            text = ' '.join(text.split())
                            
                            # Filter out very short results (likely noise)
                            if len(text) < 2:
                                return None
                            
                            # Remove results that are only numbers or only letters (plates usually have both)
                            # But allow short codes
                            if len(text) > 4:
                                has_digit = bool(re.search(r'\d', text))
                                has_letter = bool(re.search(r'[A-Z]', text))
                                if not (has_digit and has_letter):
                                    # Might still be valid, but lower priority
                                    pass
                            
                            return text if text else None
                        
                        # Try each preprocessing approach
                        for approach_name, processed_img in ocr_attempts_list:
                            try:
                                print(f"    Trying EasyOCR with {approach_name}: {processed_img.shape}")
                                
                                # EasyOCR with optimized parameters
                                # width_ths and height_ths control text detection sensitivity
                                ocr_result = ocr.readtext(
                                    processed_img, 
                                    detail=1,
                                    paragraph=False,  # Don't group into paragraphs
                                    width_ths=0.7,   # Lower = more sensitive
                                    height_ths=0.7,  # Lower = more sensitive
                                    allowlist='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ -',  # Only allow plate characters
                                    blocklist=''  # No blocklist
                                )
                                
                                print(f"      EasyOCR found {len(ocr_result)} detections")
                                
                                if ocr_result:
                                    for detection in ocr_result:
                                        # EasyOCR format: ([[x1,y1], [x2,y2], [x3,y3], [x4,y4]], text, confidence)
                                        if len(detection) >= 3:
                                            raw_text = str(detection[1]).strip()
                                            conf = float(detection[2])
                                        elif len(detection) >= 2:
                                            raw_text = str(detection[1]).strip()
                                            conf = 1.0
                                        else:
                                            continue
                                        
                                        # Clean and validate the text
                                        cleaned_text = clean_plate_text(raw_text)
                                        
                                        if cleaned_text and conf > 0.3:  # Minimum confidence threshold
                                            print(f"      {approach_name}: Found text '{raw_text}' -> '{cleaned_text}' (conf: {conf:.2f})")
                                            
                                            # Prefer longer, more confident results
                                            # Weight: confidence * (1 + length_bonus)
                                            length_bonus = min(len(cleaned_text) / 10.0, 0.3)  # Up to 30% bonus
                                            weighted_conf = conf * (1 + length_bonus)
                                            
                                            if weighted_conf > (ocr_confidence * (1 + min(len(plate_text) / 10.0, 0.3) if plate_text else 0)):
                                                plate_text = cleaned_text
                                                ocr_confidence = conf
                                                best_approach = approach_name
                                
                                if plate_text and ocr_confidence > 0.7:  # High confidence, can stop early
                                    print(f"    ✓ High confidence result from {best_approach}: '{plate_text}' (conf: {ocr_confidence:.2f})")
                                    break
                                    
                            except Exception as e:
                                print(f"      Error with {approach_name}: {str(e)}")
                                continue
                        
                        if plate_text:
                            print(f"    ✓ Best result from {best_approach}: '{plate_text}' (conf: {ocr_confidence:.2f})")
                        
                        if not plate_text:
                            print(f"    ✗ No text extracted from any preprocessing approach")
                        
                        if plate_text:
                            debug_info["ocr_successes"] += 1
                            print(f"    ✓ Successfully extracted: '{plate_text}' (OCR conf: {ocr_confidence:.2f})")
                            # Deduplicate while preserving first-seen order and count occurrences
                            if plate_text not in seen:
                                seen[plate_text] = 0
                                detected_texts.append(plate_text)
                            seen[plate_text] += 1
                            
                            # Store detection info
                            detections.append({
                                "text": plate_text,
                                "bbox": [x1, y1, x2, y2],
                                "confidence": confidence,
                                "ocr_confidence": ocr_confidence,
                                "frame": frame_idx
                            })
                    except Exception as e:
                        # Log error but continue processing other boxes
                        print(f"Error processing box: {str(e)}")
                        continue
            except Exception as e:
                # Log error but continue processing other frames
                print(f"Error processing frame {frame_idx}: {str(e)}")
                continue

        # Return detected text (license plate numbers) with detection details
        print(f"\n=== Detection Summary ===")
        print(f"Frames processed: {debug_info['frame_count']}")
        print(f"YOLO detections: {debug_info['yolo_detections']}")
        print(f"Boxes processed: {debug_info['boxes_processed']}")
        print(f"OCR attempts: {debug_info['ocr_attempts']}")
        print(f"OCR successes: {debug_info['ocr_successes']}")
        print(f"Final detected texts: {detected_texts}")
        print("========================\n")
        
        if detected_texts:
            return {
                "detected_texts": detected_texts,
                "counts": seen,
                "detections": detections,
                "is_video": is_video,
                "debug": debug_info
            }
        else:
            return {
                "message": "No license plate detected 😢", 
                "is_video": is_video,
                "debug": debug_info
            }
            
    except Exception as e:
        # Log the full traceback for debugging
        error_trace = traceback.format_exc()
        print(f"Error in detect_plate: {str(e)}")
        print(f"Traceback: {error_trace}")
        return JSONResponse(
            status_code=500,
            content={
                "error": "Internal server error",
                "detail": str(e),
                "traceback": error_trace
            }
        )
