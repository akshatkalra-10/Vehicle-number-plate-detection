import React, { useState, useRef, useEffect, useCallback } from 'react';
import { supabase } from '../supabase';
import { useAuth } from '../context/AuthContext';

const WS_URL = 'ws://localhost:8000/ws/detect';

export default function LiveDetection() {
  const { user } = useAuth();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const wsRef = useRef(null);
  const streamRef = useRef(null);
  const animFrameRef = useRef(null);

  const [isRunning, setIsRunning] = useState(false);
  const [cameras, setCameras] = useState([]);
  const [selectedCamera, setSelectedCamera] = useState('');
  const [detections, setDetections] = useState([]);
  const [detectionLog, setDetectionLog] = useState([]);
  const [fps, setFps] = useState(0);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  const frameInterval = useRef(null);
  const fpsCounter = useRef({ count: 0, lastTime: Date.now() });

  // Get available cameras
  useEffect(() => {
    async function getCameras() {
      try {
        await navigator.mediaDevices.getUserMedia({ video: true });
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter(d => d.kind === 'videoinput');
        setCameras(videoDevices);
        if (videoDevices.length > 0) setSelectedCamera(videoDevices[0].deviceId);
      } catch (err) {
        setError('Camera access denied. Please allow camera permissions.');
      }
    }
    getCameras();
  }, []);

  const drawDetections = useCallback((dets) => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    if (!canvas || !video) return;

    const ctx = canvas.getContext('2d');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    dets.forEach((det) => {
      const [x1, y1, x2, y2] = det.bbox;
      const w = x2 - x1;
      const h = y2 - y1;

      // Box
      ctx.strokeStyle = '#6366f1';
      ctx.lineWidth = 3;
      ctx.strokeRect(x1, y1, w, h);

      // Corner accents
      const cornerLen = Math.min(w, h) * 0.2;
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 4;
      // Top-left
      ctx.beginPath(); ctx.moveTo(x1, y1 + cornerLen); ctx.lineTo(x1, y1); ctx.lineTo(x1 + cornerLen, y1); ctx.stroke();
      // Top-right
      ctx.beginPath(); ctx.moveTo(x2 - cornerLen, y1); ctx.lineTo(x2, y1); ctx.lineTo(x2, y1 + cornerLen); ctx.stroke();
      // Bottom-left
      ctx.beginPath(); ctx.moveTo(x1, y2 - cornerLen); ctx.lineTo(x1, y2); ctx.lineTo(x1 + cornerLen, y2); ctx.stroke();
      // Bottom-right
      ctx.beginPath(); ctx.moveTo(x2 - cornerLen, y2); ctx.lineTo(x2, y2); ctx.lineTo(x2, y2 - cornerLen); ctx.stroke();

      // Label background
      if (det.text) {
        const label = `${det.text} ${((det.confidence || 0) * 100).toFixed(0)}%`;
        ctx.font = 'bold 14px Inter, sans-serif';
        const metrics = ctx.measureText(label);
        const labelH = 24;
        const labelW = metrics.width + 16;
        const labelY = y1 - labelH - 4;

        ctx.fillStyle = 'rgba(99, 102, 241, 0.9)';
        ctx.beginPath();
        ctx.roundRect(x1, Math.max(0, labelY), labelW, labelH, 6);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, x1 + 8, Math.max(0, labelY) + 17);
      }
    });
  }, []);

  const sendFrame = useCallback(() => {
    const video = videoRef.current;
    const ws = wsRef.current;
    if (!video || !ws || ws.readyState !== WebSocket.OPEN || video.readyState < 2) return;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = video.videoWidth;
    tempCanvas.height = video.videoHeight;
    const ctx = tempCanvas.getContext('2d');
    ctx.drawImage(video, 0, 0);

    const dataUrl = tempCanvas.toDataURL('image/jpeg', 0.7);
    const base64 = dataUrl.split(',')[1];

    ws.send(JSON.stringify({ frame: base64 }));

    // FPS counter
    fpsCounter.current.count++;
    const now = Date.now();
    if (now - fpsCounter.current.lastTime >= 1000) {
      setFps(fpsCounter.current.count);
      fpsCounter.current.count = 0;
      fpsCounter.current.lastTime = now;
    }
  }, []);

  const startDetection = async () => {
    setError('');
    setStatus('starting');

    try {
      // Start camera
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: selectedCamera ? { exact: selectedCamera } : undefined, width: 640, height: 480 },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      // Connect WebSocket
      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        setStatus('running');
        setIsRunning(true);
        // Send frames at ~5 FPS
        frameInterval.current = setInterval(sendFrame, 200);
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.detections) {
            setDetections(data.detections);
            drawDetections(data.detections);

            // Add to log (deduplicate by text within last 5 seconds)
            data.detections.forEach((det) => {
              if (det.text) {
                setDetectionLog((prev) => {
                  const recent = prev.find(
                    (p) => p.text === det.text && Date.now() - p.time < 5000
                  );
                  if (recent) return prev;
                  const entry = { text: det.text, confidence: det.confidence, time: Date.now(), track_id: det.track_id };
                  return [entry, ...prev].slice(0, 50);
                });
              }
            });
          }
        } catch (e) {
          console.error('WS parse error:', e);
        }
      };

      ws.onerror = () => {
        setError('WebSocket connection failed. Is the backend running?');
        stopDetection();
      };

      ws.onclose = () => {
        if (isRunning) setStatus('disconnected');
      };
    } catch (err) {
      setError(err.message || 'Failed to start camera');
      setStatus('error');
    }
  };

  const stopDetection = () => {
    if (frameInterval.current) clearInterval(frameInterval.current);
    if (wsRef.current) wsRef.current.close();
    if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    if (canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    setIsRunning(false);
    setStatus('idle');
    setDetections([]);
    setFps(0);
  };

  const saveDetection = async (det) => {
    if (!user) return;
    try {
      await supabase.from('detections').insert({
        user_id: user.id,
        plate_text: det.text,
        confidence: det.confidence || 0,
        ocr_confidence: det.ocr_confidence || 0,
        source: 'webcam',
      });

      // Check watchlist
      const { data: watchlist } = await supabase
        .from('watchlist')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_active', true);

      if (watchlist) {
        const match = watchlist.find(w =>
          w.plate_text.replace(/\s/g, '').toUpperCase() === det.text.replace(/\s/g, '').toUpperCase()
        );
        if (match) {
          await supabase.from('alerts').insert({
            user_id: user.id,
            watchlist_id: match.id,
            plate_text: det.text,
            acknowledged: false,
          });
        }
      }
    } catch (err) {
      console.error('Save error:', err);
    }
  };

  // Cleanup on unmount
  useEffect(() => () => stopDetection(), []);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-white">Live Detection</h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1">Real-time license plate detection from your webcam</p>
        </div>
        <div className="flex items-center gap-2">
          {isRunning && (
            <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-100 dark:bg-red-500/10 text-red-600 dark:text-red-400 text-sm font-medium">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              LIVE
            </span>
          )}
          <span className="text-sm text-slate-500 dark:text-slate-400">{fps} FPS</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Video Feed */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700/50 overflow-hidden">
          <div className="relative bg-slate-900 aspect-video">
            <video
              ref={videoRef}
              className="w-full h-full object-contain"
              muted
              playsInline
            />
            <canvas
              ref={canvasRef}
              className="absolute inset-0 w-full h-full object-contain pointer-events-none"
            />
            {!isRunning && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80">
                <div className="text-center">
                  <svg className="w-16 h-16 mx-auto mb-3 text-slate-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  <p className="text-slate-400">Camera feed will appear here</p>
                </div>
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="p-4 flex items-center gap-3 border-t border-slate-200 dark:border-slate-700/50">
            <select
              value={selectedCamera}
              onChange={(e) => setSelectedCamera(e.target.value)}
              disabled={isRunning}
              className="flex-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-slate-800 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
            >
              {cameras.map((cam) => (
                <option key={cam.deviceId} value={cam.deviceId}>
                  {cam.label || `Camera ${cameras.indexOf(cam) + 1}`}
                </option>
              ))}
            </select>
            {isRunning ? (
              <button
                onClick={stopDetection}
                className="px-6 py-2 rounded-xl bg-red-500 hover:bg-red-600 text-white font-medium transition-colors flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                  <rect x="6" y="6" width="12" height="12" rx="1" />
                </svg>
                Stop
              </button>
            ) : (
              <button
                onClick={startDetection}
                disabled={!selectedCamera || status === 'starting'}
                className="px-6 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-medium transition-all disabled:opacity-50 flex items-center gap-2 shadow-lg shadow-emerald-500/25"
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M8 5v14l11-7z" />
                </svg>
                {status === 'starting' ? 'Starting...' : 'Start'}
              </button>
            )}
          </div>
        </div>

        {/* Detection Log */}
        <div className="bg-white dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700/50 flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-700/50 flex items-center justify-between">
            <h3 className="font-semibold text-slate-800 dark:text-white">Detection Log</h3>
            <span className="text-xs text-slate-400">{detectionLog.length} entries</span>
          </div>
          <div className="flex-1 overflow-y-auto max-h-[480px] divide-y divide-slate-100 dark:divide-slate-700/50">
            {detectionLog.length === 0 ? (
              <div className="p-8 text-center text-slate-400">
                <p className="text-sm">Detected plates will appear here</p>
              </div>
            ) : (
              detectionLog.map((entry, i) => (
                <div key={i} className="px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-700/30 transition-colors">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-800 dark:text-white tracking-wider text-sm">
                      {entry.text}
                    </span>
                    <button
                      onClick={() => saveDetection(entry)}
                      className="p-1 rounded-lg text-slate-400 hover:text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 transition-colors"
                      title="Save to history"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
                      </svg>
                    </button>
                  </div>
                  <div className="flex items-center gap-3 mt-1">
                    <span className="text-xs text-slate-400">
                      {((entry.confidence || 0) * 100).toFixed(0)}% conf
                    </span>
                    {entry.track_id && (
                      <span className="text-xs text-indigo-400">Track #{entry.track_id}</span>
                    )}
                    <span className="text-xs text-slate-400 ml-auto">
                      {new Date(entry.time).toLocaleTimeString()}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-sm flex items-center gap-2">
          <svg className="w-5 h-5 shrink-0" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
          </svg>
          {error}
        </div>
      )}
    </div>
  );
}
