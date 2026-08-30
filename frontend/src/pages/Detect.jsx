import React, { useState, useRef } from 'react';
import axios from 'axios';
import { supabase } from '../supabase';
import { useAuth } from '../context/AuthContext';

const API_URL = 'http://localhost:8000';

export default function Detect() {
  const { user } = useAuth();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [fileType, setFileType] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);

  const handleFileChange = (selectedFile) => {
    if (!selectedFile) return;
    setFile(selectedFile);
    setResults(null);
    setError(null);
    setSaved(false);

    const reader = new FileReader();
    reader.onloadend = () => setPreview(reader.result);

    if (selectedFile.type.startsWith('image/')) {
      reader.readAsDataURL(selectedFile);
      setFileType('image');
    } else if (selectedFile.type.startsWith('video/')) {
      reader.readAsDataURL(selectedFile);
      setFileType('video');
    } else {
      setError('Please upload an image or video file');
      setFile(null);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileChange(e.dataTransfer.files[0]);
  };

  const handleDetect = async () => {
    if (!file) return;
    setProcessing(true);
    setError(null);
    setResults(null);
    setSaved(false);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await axios.post(`${API_URL}/detect/`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setResults(response.data);
    } catch (err) {
      setError(err.response?.data?.error || err.response?.data?.detail || 'Detection failed. Is the backend running?');
    } finally {
      setProcessing(false);
    }
  };

  const handleSave = async () => {
    if (!results?.detected_texts || !user) return;
    try {
      const detections = results.detections || [];
      const inserts = results.detected_texts.map((text, i) => {
        const det = detections.find(d => d.text === text) || {};
        return {
          user_id: user.id,
          plate_text: text,
          confidence: det.confidence || 0,
          ocr_confidence: det.ocr_confidence || 0,
          source: results.is_video ? 'video' : 'upload',
          bbox: det.bbox ? JSON.stringify(det.bbox) : null,
        };
      });

      const { error } = await supabase.from('detections').insert(inserts);
      if (error) throw error;

      // Check watchlist
      const { data: watchlist } = await supabase
        .from('watchlist')
        .select('*')
        .eq('user_id', user.id)
        .eq('is_active', true);

      if (watchlist) {
        for (const plate of results.detected_texts) {
          const match = watchlist.find(w =>
            w.plate_text.replace(/\s/g, '').toUpperCase() === plate.replace(/\s/g, '').toUpperCase()
          );
          if (match) {
            await supabase.from('alerts').insert({
              user_id: user.id,
              watchlist_id: match.id,
              plate_text: plate,
              acknowledged: false,
            });
          }
        }
      }

      setSaved(true);
    } catch (err) {
      console.error('Save error:', err);
      setError('Failed to save results');
    }
  };

  const handleReset = () => {
    setFile(null);
    setPreview(null);
    setResults(null);
    setError(null);
    setFileType(null);
    setSaved(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold text-slate-800 dark:text-white">Detect License Plates</h1>
        <p className="text-slate-500 dark:text-slate-400 mt-1">Upload an image or video to detect and read license plates</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload Section */}
        <div className="bg-white dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700/50 p-6">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-white mb-4 flex items-center gap-2">
            <svg className="w-5 h-5 text-indigo-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
            </svg>
            Upload File
          </h2>

          {/* Drop zone */}
          <label
            htmlFor="detect-file-input"
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }}
            onDrop={handleDrop}
            className={`block border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all duration-300 ${
              isDragging
                ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10'
                : file
                ? 'border-emerald-500/50 bg-emerald-50/50 dark:bg-emerald-500/5'
                : 'border-slate-300 dark:border-slate-600 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-slate-50 dark:hover:bg-slate-700/50'
            }`}
          >
            {file ? (
              <div>
                <div className="w-14 h-14 mx-auto mb-3 rounded-xl bg-emerald-100 dark:bg-emerald-500/10 flex items-center justify-center">
                  <svg className="w-7 h-7 text-emerald-500" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                  </svg>
                </div>
                <p className="font-medium text-slate-800 dark:text-white">{file.name}</p>
                <p className="text-sm text-slate-500 mt-1">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
              </div>
            ) : (
              <div>
                <div className="w-14 h-14 mx-auto mb-3 rounded-xl bg-slate-100 dark:bg-slate-700 flex items-center justify-center">
                  <svg className="w-7 h-7 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                  </svg>
                </div>
                <p className="text-slate-600 dark:text-slate-300">
                  <span className="text-indigo-500 font-medium">Click to upload</span> or drag and drop
                </p>
                <p className="text-sm text-slate-400 mt-1">PNG, JPG, MP4, AVI, MOV (max 50MB)</p>
              </div>
            )}
            <input
              ref={fileInputRef}
              id="detect-file-input"
              type="file"
              className="hidden"
              accept="image/*,video/*"
              onChange={(e) => handleFileChange(e.target.files[0])}
            />
          </label>

          {/* Buttons */}
          <div className="flex gap-3 mt-4">
            <button
              onClick={handleDetect}
              disabled={!file || processing}
              id="detect-button"
              className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-500 to-purple-600 text-white font-semibold hover:from-indigo-600 hover:to-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 shadow-lg shadow-indigo-500/25 hover:shadow-indigo-500/40"
            >
              {processing ? (
                <>
                  <svg className="animate-spin w-5 h-5" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Processing...
                </>
              ) : (
                <>
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                  Detect Plates
                </>
              )}
            </button>
            {file && (
              <button
                onClick={handleReset}
                className="p-3 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-500 hover:text-red-500 hover:border-red-300 dark:hover:border-red-500/50 hover:bg-red-50 dark:hover:bg-red-500/10 transition-all"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>

          {error && (
            <div className="mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/20 text-red-600 dark:text-red-400 text-sm flex items-center gap-2">
              <svg className="w-4 h-4 shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
              {error}
            </div>
          )}
        </div>

        {/* Results Section */}
        <div className="bg-white dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700/50 p-6">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-white mb-4 flex items-center gap-2">
            <svg className="w-5 h-5 text-purple-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            Results
          </h2>

          {/* Preview */}
          {preview && (
            <div className="mb-4 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900">
              {fileType === 'image' ? (
                <img src={preview} alt="Preview" className="w-full h-auto max-h-64 object-contain" />
              ) : (
                <video src={preview} controls className="w-full max-h-64" />
              )}
            </div>
          )}

          {/* Detection Results */}
          {results && (
            <div className="space-y-3">
              {results.detected_texts?.length > 0 ? (
                <>
                  <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 mb-3">
                    <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                    </svg>
                    <span className="font-semibold">{results.detected_texts.length} plate(s) detected</span>
                  </div>

                  {results.detected_texts.map((text, i) => {
                    const det = results.detections?.find(d => d.text === text) || {};
                    return (
                      <div key={i} className="p-4 rounded-xl bg-slate-50 dark:bg-slate-700/50 border border-slate-200 dark:border-slate-600/50">
                        <div className="font-mono text-xl font-bold text-slate-800 dark:text-white tracking-wider mb-2">
                          {text}
                        </div>
                        {results.counts?.[text] > 1 && (
                          <span className="inline-block px-2 py-0.5 mb-2 rounded-full bg-indigo-100 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-xs font-medium">
                            Seen {results.counts[text]} times
                          </span>
                        )}
                        <div className="space-y-2">
                          <div className="flex items-center gap-3 text-sm">
                            <span className="text-slate-500 w-20">Detection</span>
                            <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-600 rounded-full overflow-hidden">
                              <div className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full" style={{ width: `${(det.confidence || 0) * 100}%` }} />
                            </div>
                            <span className="text-slate-600 dark:text-slate-300 font-medium w-12 text-right">{((det.confidence || 0) * 100).toFixed(1)}%</span>
                          </div>
                          <div className="flex items-center gap-3 text-sm">
                            <span className="text-slate-500 w-20">OCR</span>
                            <div className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-600 rounded-full overflow-hidden">
                              <div className="h-full bg-gradient-to-r from-blue-500 to-indigo-500 rounded-full" style={{ width: `${(det.ocr_confidence || 0) * 100}%` }} />
                            </div>
                            <span className="text-slate-600 dark:text-slate-300 font-medium w-12 text-right">{((det.ocr_confidence || 0) * 100).toFixed(1)}%</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* Save button */}
                  <button
                    onClick={handleSave}
                    disabled={saved}
                    className={`w-full mt-2 py-2.5 px-4 rounded-xl font-medium transition-all duration-200 flex items-center justify-center gap-2 ${
                      saved
                        ? 'bg-emerald-100 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/20'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 hover:text-indigo-600 dark:hover:text-indigo-400 border border-slate-200 dark:border-slate-600'
                    }`}
                  >
                    {saved ? (
                      <>
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                        </svg>
                        Saved to History
                      </>
                    ) : (
                      <>
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
                        </svg>
                        Save to History
                      </>
                    )}
                  </button>
                </>
              ) : results.message ? (
                <div className="text-center py-8">
                  <svg className="w-16 h-16 mx-auto mb-3 text-amber-400 opacity-70" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                  </svg>
                  <p className="text-slate-600 dark:text-slate-300 font-medium">{results.message}</p>
                  {results.debug && (
                    <div className="mt-4 p-3 rounded-xl bg-slate-100 dark:bg-slate-700/50 text-left text-xs text-slate-500 dark:text-slate-400 space-y-1">
                      <p>Frames: {results.debug.frame_count} | YOLO: {results.debug.yolo_detections} | OCR: {results.debug.ocr_attempts}/{results.debug.ocr_successes}</p>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {/* Empty state */}
          {!preview && !results && (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400 dark:text-slate-500">
              <svg className="w-16 h-16 mb-3 opacity-40" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <p className="font-medium">Upload a file to see results</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
