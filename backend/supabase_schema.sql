-- ═══════════════════════════════════════════════════════
-- AVNPDetect — Supabase Database Schema
-- ═══════════════════════════════════════════════════════
-- Run this SQL in your Supabase Dashboard → SQL Editor
-- ═══════════════════════════════════════════════════════

-- 1. Detections table - stores all detected license plates
CREATE TABLE IF NOT EXISTS detections (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  plate_text TEXT NOT NULL,
  confidence FLOAT DEFAULT 0,
  ocr_confidence FLOAT DEFAULT 0,
  source TEXT DEFAULT 'upload',  -- 'upload', 'video', 'webcam'
  bbox TEXT,                      -- JSON string of [x1, y1, x2, y2]
  image_data TEXT,                -- Optional base64 of cropped plate
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Watchlist table - plates to watch for
CREATE TABLE IF NOT EXISTS watchlist (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  plate_text TEXT NOT NULL,
  label TEXT,                     -- e.g., 'Stolen', 'VIP', 'Employee', 'Wanted', 'Suspicious'
  reason TEXT,                    -- Free-text reason/description
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Alerts table - triggered when a watchlist plate is detected
CREATE TABLE IF NOT EXISTS alerts (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  watchlist_id UUID REFERENCES watchlist(id) ON DELETE CASCADE,
  detection_id UUID REFERENCES detections(id) ON DELETE SET NULL,
  plate_text TEXT NOT NULL,
  acknowledged BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ═══════════════════════════════════════════════════════
-- Row Level Security (RLS) Policies
-- ═══════════════════════════════════════════════════════

-- Enable RLS on all tables
ALTER TABLE detections ENABLE ROW LEVEL SECURITY;
ALTER TABLE watchlist ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;

-- Detections: users can only access their own detections
CREATE POLICY "Users can view own detections"
  ON detections FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own detections"
  ON detections FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own detections"
  ON detections FOR DELETE
  USING (auth.uid() = user_id);

-- Watchlist: users can fully manage their own watchlist
CREATE POLICY "Users can view own watchlist"
  ON watchlist FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own watchlist"
  ON watchlist FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own watchlist"
  ON watchlist FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own watchlist"
  ON watchlist FOR DELETE
  USING (auth.uid() = user_id);

-- Alerts: users can fully manage their own alerts
CREATE POLICY "Users can view own alerts"
  ON alerts FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own alerts"
  ON alerts FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own alerts"
  ON alerts FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own alerts"
  ON alerts FOR DELETE
  USING (auth.uid() = user_id);

-- ═══════════════════════════════════════════════════════
-- Indexes for performance
-- ═══════════════════════════════════════════════════════

CREATE INDEX IF NOT EXISTS idx_detections_user_id ON detections(user_id);
CREATE INDEX IF NOT EXISTS idx_detections_created_at ON detections(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_detections_plate_text ON detections(plate_text);
CREATE INDEX IF NOT EXISTS idx_watchlist_user_id ON watchlist(user_id);
CREATE INDEX IF NOT EXISTS idx_watchlist_plate_text ON watchlist(plate_text);
CREATE INDEX IF NOT EXISTS idx_alerts_user_id ON alerts(user_id);
CREATE INDEX IF NOT EXISTS idx_alerts_acknowledged ON alerts(acknowledged);
