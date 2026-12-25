-- Cloudflare D1 schema for Gleedwave Studio Showcase metadata & moderation
CREATE TABLE IF NOT EXISTS showcase_posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT '',
  aspect_ratio TEXT NOT NULL DEFAULT '16:9',
  creator TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  likes INTEGER NOT NULL DEFAULT 0,
  reported INTEGER NOT NULL DEFAULT 0,
  video_url TEXT NOT NULL,
  thumb_url TEXT NOT NULL DEFAULT '',
  project_url TEXT,
  duration_sec REAL NOT NULL DEFAULT 0,
  size_bytes INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_showcase_created_at ON showcase_posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_showcase_user_rate ON showcase_posts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_showcase_reported ON showcase_posts (reported, created_at DESC);
