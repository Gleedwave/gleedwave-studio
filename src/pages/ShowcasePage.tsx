import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Film,
  Upload,
  Heart,
  Flag,
  Sparkles,
  LayoutGrid,
  Rows3,
  Search,
  Play,
  Volume2,
  VolumeX,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import {
  SHOWCASE_DAILY_LIMIT,
  SHOWCASE_MAX_BYTES,
  SHOWCASE_MAX_DURATION_SEC,
  fetchShowcasePosts,
  getDailyPostCountRemaining,
  likeShowcasePost,
  loadLocalBlobUrl,
  publishShowcaseVideo,
  reportShowcasePost,
  type ShowcasePost,
} from '../utils/showcaseStore';
import { useStudioPrefs } from '../utils/studioTheme';
import { createProjectId, formatRelativeTime, saveProject } from '../utils/projectStore';
import { normalizeCanvasDocument, type CanvasDocument } from '../components/canvas/types';
import { createInitialCanvasDocument } from '../components/canvas/templates';
import { formatBytes } from '../components/canvas/canvasStorage';

interface ShowcaseDraftLocationState {
  showcaseDraft?: {
    title?: string;
    file?: File;
    projectJson?: string;
    tags?: string;
  };
}

function ShowcaseVideoCard({
  post,
  feedLayout,
  onLike,
  onReport,
  onRemix,
}: {
  post: ShowcasePost;
  feedLayout: 'grid' | 'vertical';
  onLike: (id: string) => void;
  onReport: (id: string) => void;
  onRemix: (post: ShowcasePost) => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [idbVideoUrl, setIdbVideoUrl] = useState<string>('');
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [liked, setLiked] = useState(false);

  const resolvedVideoUrl = post.videoUrl
    ? post.videoUrl.startsWith('idb://')
      ? idbVideoUrl
      : post.videoUrl
    : '';

  useEffect(() => {
    let revoke: string | null = null;
    if (!post.videoUrl || !post.videoUrl.startsWith('idb://')) return;
    const key = post.videoUrl.slice('idb://'.length);
    void loadLocalBlobUrl(key).then((url) => {
      if (url) {
        revoke = url;
        setIdbVideoUrl(url);
      }
    });
    return () => {
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [post.videoUrl]);

  // Lazy-play on intersection in vertical feed mode
  useEffect(() => {
    if (feedLayout !== 'vertical' || !resolvedVideoUrl || !cardRef.current) return;
    if (typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = Boolean(entries[0]?.isIntersecting);
        setPlaying(visible);
      },
      { threshold: 0.65 },
    );
    obs.observe(cardRef.current);
    return () => obs.disconnect();
  }, [feedLayout, resolvedVideoUrl]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (playing) {
      void vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [playing]);

  const hasRemix = Boolean(post.projectJson || post.projectUrl);

  return (
    <article
      ref={cardRef}
      id={`showcase-post-${post.id}`}
      className={`shw-card ${feedLayout === 'vertical' ? 'vertical' : ''}`}
      onMouseEnter={() => {
        if (feedLayout === 'grid' && resolvedVideoUrl) setPlaying(true);
      }}
      onMouseLeave={() => {
        if (feedLayout === 'grid' && resolvedVideoUrl) setPlaying(false);
      }}
    >
      <div
        className={`shw-media-box aspect-${post.aspectRatio.replace(':', 'x')}`}
        onClick={() => {
          if (resolvedVideoUrl) setPlaying((p) => !p);
        }}
      >
        {post.thumbUrl && (
          <img
            src={post.thumbUrl}
            alt={post.title}
            loading="lazy"
            decoding="async"
            className={`shw-thumb ${playing && resolvedVideoUrl ? 'hidden' : ''}`}
          />
        )}

        {resolvedVideoUrl && (
          <video
            ref={videoRef}
            src={resolvedVideoUrl}
            className={`shw-video ${playing ? 'visible' : ''}`}
            loop
            muted={muted}
            playsInline
            preload="none"
          />
        )}

        <div className="shw-media-badges">
          <span className="shw-pill mono">{post.aspectRatio}</span>
          <span className="shw-pill mono">{post.durationSec}s</span>
        </div>

        {resolvedVideoUrl ? (
          <button
            type="button"
            className="shw-mute-btn"
            aria-label={muted ? 'Unmute video' : 'Mute video'}
            onClick={(e) => {
              e.stopPropagation();
              setMuted((m) => !m);
            }}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
        ) : (
          <span className="shw-play-hint" aria-hidden="true">
            <Play size={14} />
          </span>
        )}
      </div>

      <div className="shw-card-body">
        <div className="shw-card-top">
          <div>
            <h3 className="shw-card-title">{post.title}</h3>
            <div className="shw-card-meta">
              <span>{post.creator}</span> · <span>{formatRelativeTime(post.createdAt)}</span>
            </div>
          </div>
          {hasRemix && (
            <button
              id={`showcase-remix-${post.id}`}
              type="button"
              className="brain-mini-btn"
              onClick={() => onRemix(post)}
              title="Open attached project.json in Design editor"
            >
              <Sparkles size={11} /> Remix
            </button>
          )}
        </div>

        <div className="shw-tags-row">
          {post.tags.map((tag) => (
            <span key={tag} className="shw-tag">
              #{tag}
            </span>
          ))}
        </div>

        <div className="shw-card-actions">
          <button
            type="button"
            className={`shw-action-btn ${liked ? 'liked' : ''}`}
            onClick={() => {
              if (liked) return;
              setLiked(true);
              onLike(post.id);
            }}
          >
            <Heart size={13} />
            <span className="mono">{post.likes}</span>
          </button>

          <button
            id={`showcase-report-${post.id}`}
            type="button"
            className="shw-action-btn report"
            onClick={() => onReport(post.id)}
            title="Report inappropriate video"
          >
            <Flag size={13} />
            <span>Report</span>
          </button>
        </div>
      </div>
    </article>
  );
}

export default function ShowcasePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { prefs } = useStudioPrefs();

  const draft = (location.state as ShowcaseDraftLocationState | null)?.showcaseDraft;

  const [posts, setPosts] = useState<ShowcasePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedLayout, setFeedLayout] = useState<'grid' | 'vertical'>('grid');
  const [selectedTag, setSelectedTag] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // Upload modal state
  const [uploadOpen, setUploadOpen] = useState(() => Boolean(draft));
  const [titleInput, setTitleInput] = useState(draft?.title ?? '');
  const [tagsInput, setTagsInput] = useState(draft?.tags ?? 'studio,video,motion');
  const [selectedFile, setSelectedFile] = useState<File | null>(draft?.file ?? null);
  const [projectJsonText, setProjectJsonText] = useState<string>(draft?.projectJson ?? '');
  const [publishing, setPublishing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    void fetchShowcasePosts().then((list) => {
      if (!active) return;
      setPosts(list);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const allTags = useMemo(() => {
    const counts = new Set<string>();
    for (const p of posts) {
      if (p.reported) continue;
      for (const t of p.tags) counts.add(t);
    }
    return ['All', ...Array.from(counts).slice(0, 10)];
  }, [posts]);

  const visiblePosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((p) => {
      if (p.reported) return false;
      const tagOk = selectedTag === 'All' || p.tags.includes(selectedTag);
      const qOk =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.creator.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q));
      return tagOk && qOk;
    });
  }, [posts, selectedTag, searchQuery]);

  const remainingToday = getDailyPostCountRemaining();

  const handlePublish = async () => {
    setUploadError(null);
    if (!selectedFile) {
      setUploadError('Select an MP4 or WebM video file to publish.');
      return;
    }
    if (selectedFile.size > SHOWCASE_MAX_BYTES) {
      setUploadError('File exceeds the 50 MB Showcase limit.');
      return;
    }

    setPublishing(true);
    try {
      const tags = tagsInput
        .split(/[,\s#]+/)
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 6);

      const created = await publishShowcaseVideo({
        title: titleInput.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
        tags,
        creator: prefs.displayName || 'Dingnoei',
        userId: (prefs.displayName || 'dingnoei').toLowerCase().replace(/[^a-z0-9]/g, '') || 'user',
        file: selectedFile,
        projectJson: projectJsonText.trim() || null,
      });

      setPosts((prev) => [created, ...prev]);
      setUploadOpen(false);
      setTitleInput('');
      setSelectedFile(null);
      setProjectJsonText('');
      setNotice(`Published "${created.title}" to Showcase (${created.r2Prefix}).`);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to publish video.');
    } finally {
      setPublishing(false);
    }
  };

  const handleRemix = async (post: ShowcasePost) => {
    try {
      let rawDoc: unknown = null;
      if (post.projectJson) {
        rawDoc = JSON.parse(post.projectJson);
      } else if (post.projectUrl) {
        const res = await fetch(post.projectUrl);
        if (res.ok) {
          const json = (await res.json()) as { document?: unknown };
          rawDoc = json.document ?? json;
        }
      }
      if (!rawDoc) {
        setNotice('No remixable project.json attached to this video.');
        return;
      }
      const doc = normalizeCanvasDocument(rawDoc, createInitialCanvasDocument());
      const projectId = createProjectId('canvas');
      await saveProject<CanvasDocument>({
        id: projectId,
        toolId: 'canvas',
        name: `Remix: ${post.title}`,
        updatedAt: Date.now(),
        schemaVersion: 2,
        summary: 'Remixed from Showcase',
        data: doc,
      });
      navigate(`/design/edit/${encodeURIComponent(projectId)}`);
    } catch {
      setNotice('Could not open remix project.');
    }
  };

  return (
    <div className="studio-feature-page">
      <div className="shw-root">
        <header className="bk-header">
          <div className="bk-header-left">
            <div className="bk-title-row">
              <h1 className="bk-page-title">Showcase</h1>
              <span className="bk-r2-pill mono">R2 · Max 60s · 50 MB</span>
            </div>
            <p className="bk-page-sub">
              Finished videos published from Cut &amp; Design with WebP covers and 1-click Remix.
            </p>
          </div>

          <div className="bk-header-actions">
            <div className="shw-layout-toggle" role="group" aria-label="Feed layout">
              <button
                id="showcase-layout-grid"
                type="button"
                className={`shw-toggle-btn ${feedLayout === 'grid' ? 'active' : ''}`}
                onClick={() => setFeedLayout('grid')}
                title="Grid view"
              >
                <LayoutGrid size={14} /> Grid
              </button>
              <button
                id="showcase-layout-vertical"
                type="button"
                className={`shw-toggle-btn ${feedLayout === 'vertical' ? 'active' : ''}`}
                onClick={() => setFeedLayout('vertical')}
                title="Vertical feed view"
              >
                <Rows3 size={14} /> Feed
              </button>
            </div>

            <button
              id="showcase-upload-open-btn"
              type="button"
              className="brain-primary-btn"
              onClick={() => setUploadOpen(true)}
            >
              <Upload size={14} /> Upload MP4
            </button>
          </div>
        </header>

        {notice && (
          <div className="bk-notice" role="status">
            <CheckCircle2 size={14} /> <span>{notice}</span>
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="shw-toolbar">
          <div className="shw-tag-chips">
            {allTags.map((tag) => (
              <button
                key={tag}
                id={`showcase-tag-${tag}`}
                type="button"
                className={`brain-choice-chip ${selectedTag === tag ? 'selected' : ''}`}
                onClick={() => setSelectedTag(tag)}
              >
                {tag === 'All' ? 'All Videos' : `#${tag}`}
              </button>
            ))}
          </div>

          <div className="shw-search-box">
            <Search size={13} />
            <input
              id="showcase-search-input"
              type="text"
              placeholder="Search videos or creators…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {/* Feed Content */}
        {loading ? (
          <div className="shw-empty">
            <Loader2 size={20} className="spin" />
            <span>Loading Showcase feed…</span>
          </div>
        ) : visiblePosts.length === 0 ? (
          <div className="shw-empty">
            <Film size={24} />
            <strong>No Showcase videos match your filter.</strong>
            <button
              type="button"
              className="brain-ghost-btn"
              onClick={() => {
                setSelectedTag('All');
                setSearchQuery('');
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className={`shw-feed ${feedLayout === 'vertical' ? 'vertical' : 'grid'}`}>
            {visiblePosts.map((post) => (
              <ShowcaseVideoCard
                key={post.id}
                post={post}
                feedLayout={feedLayout}
                onLike={(id) => {
                  void likeShowcasePost(id);
                  setPosts((prev) =>
                    prev.map((p) => (p.id === id ? { ...p, likes: p.likes + 1 } : p)),
                  );
                }}
                onReport={(id) => {
                  void reportShowcasePost(id);
                  setPosts((prev) =>
                    prev.map((p) => (p.id === id ? { ...p, reported: true } : p)),
                  );
                  setNotice('Post reported and hidden from your feed.');
                }}
                onRemix={(p) => void handleRemix(p)}
              />
            ))}
          </div>
        )}
      </div>

      {/* Manual MP4 Upload / Publish Modal */}
      {uploadOpen && (
        <div
          id="showcase-upload-modal"
          className="studio-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Publish video to Showcase"
          onClick={() => setUploadOpen(false)}
        >
          <div className="studio-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="studio-modal-header">
              <div>
                <h2 className="studio-modal-title">Post Video to Showcase</h2>
                <p className="studio-modal-sub">
                  Max {SHOWCASE_MAX_DURATION_SEC}s · Max 50 MB · Auto WebP cover ·{' '}
                  {remainingToday}/{SHOWCASE_DAILY_LIMIT} posts left today
                </p>
              </div>
              <button
                type="button"
                className="studio-icon-btn"
                onClick={() => setUploadOpen(false)}
                aria-label="Close upload modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="studio-modal-body">
              <input
                ref={fileRef}
                id="showcase-mp4-input"
                type="file"
                accept="video/mp4,video/webm"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setSelectedFile(f);
                  if (f && !titleInput.trim()) {
                    setTitleInput(f.name.replace(/\.[^.]+$/, ''));
                  }
                  setUploadError(null);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                className="shw-file-picker-box"
                onClick={() => fileRef.current?.click()}
              >
                <Upload size={18} />
                {selectedFile ? (
                  <span>
                    <strong>{selectedFile.name}</strong> ({formatBytes(selectedFile.size)})
                  </span>
                ) : (
                  <span>Choose MP4 / WebM video file (≤ 60s, ≤ 50 MB)</span>
                )}
              </button>

              <label className="brain-field">
                <span className="brain-field-label">Video Title</span>
                <input
                  id="showcase-title-input"
                  type="text"
                  className="brain-input"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="e.g. Launch Teaser Reel"
                />
              </label>

              <label className="brain-field">
                <span className="brain-field-label">Tags (comma separated)</span>
                <input
                  id="showcase-tags-input"
                  type="text"
                  className="brain-input"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="motion, reel, cut"
                />
              </label>

              {projectJsonText && (
                <div className="bk-notice">
                  <Sparkles size={13} />
                  <span>Remixable project.json attached from Design!</span>
                </div>
              )}

              {uploadError && (
                <div className="shw-error-banner" role="alert">
                  <AlertCircle size={14} /> <span>{uploadError}</span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="brain-ghost-btn"
                  onClick={() => setUploadOpen(false)}
                >
                  Cancel
                </button>
                <button
                  id="showcase-publish-confirm-btn"
                  type="button"
                  className="brain-primary-btn"
                  disabled={publishing || !selectedFile || remainingToday <= 0}
                  onClick={() => void handlePublish()}
                >
                  {publishing ? <Loader2 size={14} className="spin" /> : <Upload size={14} />}
                  {publishing ? 'Capturing WebP & Publishing…' : 'Publish to Showcase'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
