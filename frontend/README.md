# 🚗 AVNPDetect — AI-Powered Vehicle Number Plate Detection & Recognition

An end-to-end full-stack application for detecting and recognizing vehicle license plates from images, videos, and live webcam feeds. Built with a **FastAPI + YOLOv8 + EasyOCR** backend and a **React** frontend, with **Supabase** for authentication and data persistence.

---

## 📋 Table of Contents

- [Features](#-features)
- [Tech Stack](#-tech-stack)
- [Project Structure](#-project-structure)
- [Prerequisites](#-prerequisites)
- [Setup & Installation](#-setup--installation)
  - [1. Backend Setup](#1-backend-setup-python)
  - [2. Frontend Setup](#2-frontend-setup-react)
  - [3. Supabase Setup](#3-supabase-setup-optional-for-auth--persistence)
- [Running the Project](#-running-the-project)
- [API Endpoints](#-api-endpoints)
- [How It Works](#-how-it-works)
- [Troubleshooting](#-troubleshooting)

---

## ✨ Features

| Feature | Description |
|---|---|
| **Image Detection** | Upload an image and detect license plates with OCR |
| **Video Detection** | Upload a video — the system samples frames and detects plates across them |
| **Live Webcam Detection** | Real-time plate detection via WebSocket streaming from your browser webcam |
| **Vehicle Tracking** | IoU-based multi-object tracker (SORT-inspired) deduplicates plates across video frames |
| **Detection History** | All detections are saved to Supabase with timestamps |
| **Watchlist & Alerts** | Add plates to a watchlist; get alerted when they are detected |
| **Analytics Dashboard** | Visual charts and stats of your detection history |
| **Dark Mode** | Toggle between light and dark themes |
| **Auth** | User signup/login via Supabase Auth |

---

## 🛠 Tech Stack

### Backend
- **Python 3.9+**
- **FastAPI** — High-performance async API framework
- **Ultralytics YOLOv8** — Object detection (custom-trained `best.pt` model for license plates)
- **EasyOCR** — Optical Character Recognition for reading plate text
- **OpenCV** — Image/video processing
- **Uvicorn** — ASGI server

### Frontend
- **React 19** (Create React App)
- **React Router v7** — Client-side routing
- **Tailwind CSS v3** — Utility-first styling
- **Recharts** — Analytics charts
- **Axios** — HTTP client for API calls
- **Supabase JS** — Auth and database client

### Database & Auth
- **Supabase** — PostgreSQL database with Row Level Security + built-in Auth

---

## 📁 Project Structure

```
VEHICLE_PLATE_DETECTION/
├── backend/
│   ├── main.py                 # FastAPI app — detection endpoints + WebSocket
│   ├── tracker.py              # IoU-based vehicle tracker (deduplication)
│   ├── requirements.txt        # Python dependencies
│   ├── models/
│   │   └── best.pt             # Custom-trained YOLOv8 model for plate detection
│   ├── yolov8n.pt              # Base YOLOv8 nano model
│   ├── training/
│   │   ├── fine_tune.py        # Script to fine-tune YOLO on custom data
│   │   └── README.md           # Training instructions
│   ├── supabase_schema.sql     # Database schema (run in Supabase SQL Editor)
│   ├── start_server.bat        # Windows batch script to start backend
│   ├── start_server.ps1        # PowerShell script to start backend
│   └── venv/                   # Python virtual environment (created during setup)
│
├── frontend/
│   ├── package.json            # Node dependencies and scripts
│   ├── tailwind.config.js      # Tailwind CSS configuration
│   ├── src/
│   │   ├── App.js              # Root component with routing
│   │   ├── supabase.js         # Supabase client configuration
│   │   ├── context/            # React context (Auth, Theme)
│   │   ├── components/
│   │   │   └── Layout/         # Sidebar, TopBar
│   │   └── pages/
│   │       ├── Auth/           # Login, Signup pages
│   │       ├── Dashboard.jsx   # Main dashboard
│   │       ├── Detect.jsx      # Image/video upload detection
│   │       ├── LiveDetection.jsx # Webcam real-time detection
│   │       ├── History.jsx     # Detection history
│   │       ├── Watchlist.jsx   # Plate watchlist management
│   │       └── Analytics.jsx   # Charts and statistics
│   └── public/
│
└── README.md                   # ← You are here
```

---

## 📦 Prerequisites

Make sure you have the following installed:

| Tool | Version | Check Command |
|---|---|---|
| **Python** | 3.9 or higher | `python --version` |
| **Node.js** | 18 or higher | `node --version` |
| **npm** | 9 or higher | `npm --version` |
| **Git** | Any recent | `git --version` |

---

## 🚀 Setup & Installation

### 1. Backend Setup (Python)

Open a terminal and navigate to the `backend/` folder:

```powershell
cd backend
```

**Create a virtual environment:**

```powershell
python -m venv venv
```

**Activate the virtual environment:**

```powershell
# PowerShell
.\venv\Scripts\Activate.ps1

# Command Prompt
venv\Scripts\activate.bat
```

> **Note:** If you get an execution policy error in PowerShell, run:
> ```powershell
> Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
> ```

**Install Python dependencies:**

```powershell
pip install -r requirements.txt
```

> ⏳ This will take a few minutes as it downloads PyTorch, Ultralytics, EasyOCR, OpenCV, etc.

**Verify the model file exists:**

```powershell
# Check that models/best.pt exists
dir models\best.pt
```

If `models/best.pt` is missing, you'll need to train the model first — see `training/README.md`.

---

### 2. Frontend Setup (React)

Open a **second terminal** and navigate to the `frontend/` folder:

```powershell
cd frontend
```

**Install Node dependencies:**

```powershell
npm install
```

---

### 3. Supabase Setup (Optional — for Auth & Persistence)

If you want login/signup and data persistence:

1. Go to [supabase.com](https://supabase.com) and create a free project.
2. Open the **SQL Editor** in your Supabase dashboard.
3. Copy and paste the contents of `backend/supabase_schema.sql` and run it.
4. Update `frontend/src/supabase.js` with your own Supabase URL and anon key:
   ```js
   const SUPABASE_URL = "https://YOUR_PROJECT.supabase.co"
   const SUPABASE_ANON_KEY = "your-anon-key-here"
   ```

> If you skip this step, the app will still work for detection, but login/history/watchlist features will not function.

---

## ▶️ Running the Project

You need **two terminals** — one for the backend, one for the frontend.

### Terminal 1 — Start the Backend

```powershell
cd backend
.\venv\Scripts\Activate.ps1
python -m uvicorn main:app --reload --port 8000
```

Or use the provided script:

```powershell
cd backend
.\start_server.ps1
```

You should see output like:

```
Loading YOLO model from: models/best.pt
✓ YOLO model loaded successfully from models/best.pt
Initializing EasyOCR...
✓ EasyOCR initialized successfully
INFO:     Uvicorn running on http://127.0.0.1:8000
```

**Verify:** Open [http://127.0.0.1:8000](http://127.0.0.1:8000) in your browser — you should see:
```json
{"message": "AVNPDetect API v2.0 🚗💨", "status": "running"}
```

### Terminal 2 — Start the Frontend

```powershell
cd frontend
npm start
```

This will open [http://localhost:3000](http://localhost:3000) in your browser automatically.

---

## 🔌 API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/` | Health check — returns API status |
| `POST` | `/detect/` | Upload an image or video file for plate detection |
| `WS` | `/ws/detect` | WebSocket endpoint for real-time frame-by-frame detection |

### Example: Test detection with cURL

```bash
curl -X POST http://127.0.0.1:8000/detect/ \
  -F "file=@path/to/car_image.jpg"
```

### Example: Test via the Swagger Docs

Open [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs) for the interactive FastAPI documentation.

---

## 🧠 How It Works

```
┌──────────────┐     Upload/Stream      ┌────────────────────┐
│   React UI   │ ──────────────────────► │   FastAPI Backend  │
│  (port 3000) │ ◄────────────────────── │   (port 8000)      │
└──────────────┘     JSON Results        └────────┬───────────┘
                                                  │
                                         ┌────────▼───────────┐
                                         │   YOLOv8 Model     │
                                         │  (license plate    │
                                         │   detection)       │
                                         └────────┬───────────┘
                                                  │
                                         ┌────────▼───────────┐
                                         │   EasyOCR          │
                                         │  (text recognition)│
                                         └────────┬───────────┘
                                                  │
                                         ┌────────▼───────────┐
                                         │  Vehicle Tracker   │
                                         │  (deduplication)   │
                                         └────────────────────┘
```

1. **User** uploads an image/video or starts a webcam stream.
2. **YOLOv8** detects license plate bounding boxes in the frame.
3. **EasyOCR** reads the text from each cropped plate region.
4. **Vehicle Tracker** (IoU-based) deduplicates detections across video frames.
5. **Results** are returned to the frontend and optionally saved to Supabase.

---

## 🔧 Troubleshooting

### Backend Issues

| Problem | Solution |
|---|---|
| `ModuleNotFoundError` | Make sure the virtual environment is activated and `pip install -r requirements.txt` completed |
| `FileNotFoundError: Could not find YOLO model` | Ensure `backend/models/best.pt` exists |
| Port 8000 already in use | Kill the existing process or use `--port 8001` |
| EasyOCR download is slow | First run downloads ~100MB of OCR models — this is normal |
| `torch` install fails | Try `pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu` |

### Frontend Issues

| Problem | Solution |
|---|---|
| `npm start` fails | Delete `node_modules/` and `package-lock.json`, then `npm install` again |
| CORS errors in browser | Make sure the backend is running on port 8000 |
| Blank page after login | Verify your Supabase URL and anon key in `src/supabase.js` |

### PowerShell Execution Policy

If you see "cannot be loaded because running scripts is disabled":

```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

---

## 📄 License

This project is for educational and personal use.
