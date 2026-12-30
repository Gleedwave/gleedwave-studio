import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Image as ImageIcon, Layers, Upload, X } from 'lucide-react';
import { revokeManagedBlobUrl } from '../../features/photo/batchPhotoMemory';
import {
  formatByteSize,
  getFileDuplicateKey,
  runBatchedThumbnailQueue,
  type GeneratedThumbInfo,
} from '../../features/photo/photoImportDrop';

export type PhotoImportBatchMode = 'append' | 'replace';

export interface PhotoImportModalProps {
  files: File[];
  existingDuplicateKeys: Set<string>;
  skipReviewNextTime: boolean;
  onChangeSkipReviewNextTime: (value: boolean) => void;
  onCancel: () => void;
  onConfirm: (
    selectedFiles: File[],
    mode: PhotoImportBatchMode,
    pregeneratedThumbs: Map<File, GeneratedThumbInfo>,
  ) => void;
}

interface ImportEntry {
  index: number;
  file: File;
  duplicateKey: string;
  isDuplicate: boolean;
}

export function PhotoImportModal({
  files,
  existingDuplicateKeys,
  skipReviewNextTime,
  onChangeSkipReviewNextTime,
  onCancel,
  onConfirm,
}: PhotoImportModalProps) {
  const entries = useMemo<ImportEntry[]>(() => {
    return files.map((file, index) => {
      const duplicateKey = getFileDuplicateKey(file);
      return {
        index,
        file,
        duplicateKey,
        isDuplicate: existingDuplicateKeys.has(duplicateKey),
      };
    });
  }, [files, existingDuplicateKeys]);

  const duplicateCount = useMemo(
    () => entries.reduce((acc, item) => acc + (item.isDuplicate ? 1 : 0), 0),
    [entries],
  );

  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [batchMode, setBatchMode] = useState<PhotoImportBatchMode>('append');
  const [selectedSet, setSelectedSet] = useState<Set<number>>(() => {
    const initial = new Set<number>();
    entries.forEach((item) => {
      if (!item.isDuplicate) initial.add(item.index);
    });
    return initial;
  });

  // Map from entry index -> lightweight <=240px blob thumbnail
  const [thumbsByIndex, setThumbsByIndex] = useState<Record<number, GeneratedThumbInfo | 'failed'>>(
    {},
  );
  const thumbsByFileRef = useRef<Map<File, GeneratedThumbInfo>>(new Map());
  const handedOffUrlsRef = useRef<Set<string>>(new Set());

  // Reset selection if files prop changes
  useEffect(() => {
    const next = new Set<number>();
    entries.forEach((item) => {
      if (!(skipDuplicates && item.isDuplicate)) {
        next.add(item.index);
      }
    });
    setSelectedSet(next);
  }, [entries]); // eslint-disable-line react-hooks/exhaustive-deps

  // Batched concurrent thumbnail generation (5 at a time) + strict cleanup on unmount
  useEffect(() => {
    const controller = new AbortController();
    const indexByFile = new Map<File, number[]>();
    entries.forEach((item) => {
      const list = indexByFile.get(item.file) ?? [];
      list.push(item.index);
      indexByFile.set(item.file, list);
    });

    const uniqueFiles = Array.from(indexByFile.keys());
    const thumbsMap = thumbsByFileRef.current;
    const handedOffUrls = handedOffUrlsRef.current;
    setThumbsByIndex({});

    void runBatchedThumbnailQueue(
      uniqueFiles,
      (file, result) => {
        if (controller.signal.aborted) {
          if (result?.thumbUrl) revokeManagedBlobUrl(result.thumbUrl);
          return;
        }
        const indices = indexByFile.get(file) ?? [];
        if (result) {
          thumbsMap.set(file, result);
          setThumbsByIndex((prev) => {
            const next = { ...prev };
            for (const idx of indices) next[idx] = result;
            return next;
          });
        } else {
          setThumbsByIndex((prev) => {
            const next = { ...prev };
            for (const idx of indices) next[idx] = 'failed';
            return next;
          });
        }
      },
      { concurrency: 5, maxEdge: 240, signal: controller.signal },
    );

    return () => {
      controller.abort();
      thumbsMap.forEach((info) => {
        if (!handedOffUrls.has(info.thumbUrl)) {
          revokeManagedBlobUrl(info.thumbUrl);
        }
      });
      thumbsMap.clear();
    };
  }, [entries]);

  // Escape key closes modal cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onCancel]);

  const effectiveSelectedEntries = useMemo(() => {
    return entries.filter((item) => {
      if (skipDuplicates && item.isDuplicate) return false;
      return selectedSet.has(item.index);
    });
  }, [entries, selectedSet, skipDuplicates]);

  const totalSelectedBytes = useMemo(
    () => effectiveSelectedEntries.reduce((acc, item) => acc + (item.file.size || 0), 0),
    [effectiveSelectedEntries],
  );

  const totalAllBytes = useMemo(
    () => entries.reduce((acc, item) => acc + (item.file.size || 0), 0),
    [entries],
  );

  const handleToggleItem = (item: ImportEntry) => {
    if (skipDuplicates && item.isDuplicate) return;
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(item.index)) next.delete(item.index);
      else next.add(item.index);
      return next;
    });
  };

  const handleSelectAll = () => {
    const next = new Set<number>();
    entries.forEach((item) => {
      if (!(skipDuplicates && item.isDuplicate)) {
        next.add(item.index);
      }
    });
    setSelectedSet(next);
  };

  const handleUncheckAll = () => {
    setSelectedSet(new Set());
  };

  const handleToggleSkipDuplicates = (nextSkip: boolean) => {
    setSkipDuplicates(nextSkip);
    if (!nextSkip) {
      // Allow duplicates to be included immediately if user turns off Skip duplicates
      setSelectedSet((prev) => {
        const next = new Set(prev);
        entries.forEach((item) => {
          if (item.isDuplicate) next.add(item.index);
        });
        return next;
      });
    }
  };

  const handleConfirm = () => {
    if (effectiveSelectedEntries.length === 0) return;
    const selectedFiles = effectiveSelectedEntries.map((item) => item.file);
    const selectedFileSet = new Set(selectedFiles);
    const handedOff = new Map<File, GeneratedThumbInfo>();

    thumbsByFileRef.current.forEach((info, file) => {
      if (selectedFileSet.has(file)) {
        handedOff.set(file, info);
        handedOffUrlsRef.current.add(info.thumbUrl);
      } else {
        revokeManagedBlobUrl(info.thumbUrl);
      }
    });

    onConfirm(selectedFiles, batchMode, handedOff);
  };

  const selectedCount = effectiveSelectedEntries.length;

  return (
    <div
      className="dp-import-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-import-modal-title"
      data-testid="photo-import-modal"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="dp-import-modal-panel">
        {/* Header */}
        <header className="dp-import-modal-header">
          <div className="dp-import-modal-title-group">
            <div className="dp-import-modal-icon">
              <Upload size={14} />
            </div>
            <div>
              <h2 id="photo-import-modal-title" className="dp-import-modal-title">
                Import Photos
              </h2>
              <p className="dp-import-modal-subtitle mono">
                {selectedCount} of {entries.length} selected · {formatByteSize(totalSelectedBytes)}{' '}
                <span className="dp-import-modal-submuted">
                  ({formatByteSize(totalAllBytes)} total)
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            className="dp-import-modal-close"
            onClick={onCancel}
            aria-label="Close import modal"
            title="Cancel (Esc)"
          >
            <X size={15} />
          </button>
        </header>

        {/* Toolbar */}
        <div className="dp-import-modal-toolbar">
          <div className="dp-import-modal-toolbar-left">
            <button
              type="button"
              className="dp-import-tool-btn"
              onClick={handleSelectAll}
              data-testid="import-select-all-btn"
            >
              Select All
            </button>
            <button
              type="button"
              className="dp-import-tool-btn"
              onClick={handleUncheckAll}
              data-testid="import-uncheck-all-btn"
            >
              Uncheck All
            </button>

            <label className="dp-import-checkbox-label" data-testid="import-skip-duplicates-toggle">
              <input
                type="checkbox"
                checked={skipDuplicates}
                onChange={(e) => handleToggleSkipDuplicates(e.target.checked)}
              />
              <span>
                Skip duplicates{duplicateCount > 0 ? ` (${duplicateCount})` : ''}
              </span>
            </label>
          </div>

          <div
            className="dp-import-batch-segmented"
            role="group"
            aria-label="Batch import target"
          >
            <button
              type="button"
              className={`dp-import-seg-btn ${batchMode === 'append' ? 'active' : ''}`}
              onClick={() => setBatchMode('append')}
              data-testid="import-mode-append-btn"
            >
              <Layers size={12} />
              <span>Add to current batch</span>
            </button>
            <button
              type="button"
              className={`dp-import-seg-btn ${batchMode === 'replace' ? 'active' : ''}`}
              onClick={() => setBatchMode('replace')}
              data-testid="import-mode-replace-btn"
            >
              <span>Start new batch</span>
            </button>
          </div>
        </div>

        {/* Scrollable Thumbnail Grid */}
        <div className="dp-import-modal-grid" data-testid="import-modal-grid">
          {entries.map((item) => {
            const isDisabledDuplicate = skipDuplicates && item.isDuplicate;
            const isChecked = !isDisabledDuplicate && selectedSet.has(item.index);
            const thumbEntry = thumbsByIndex[item.index];
            const thumbUrl =
              thumbEntry && thumbEntry !== 'failed' ? thumbEntry.thumbUrl : '';

            return (
              <div
                key={`${item.duplicateKey}-${item.index}`}
                className={`dp-import-card ${isChecked ? 'selected' : ''} ${
                  isDisabledDuplicate ? 'duplicate-skipped' : ''
                }`}
                style={{
                  contentVisibility: 'auto',
                  containIntrinsicSize: '132px 124px',
                }}
                onClick={() => handleToggleItem(item)}
                role="checkbox"
                aria-checked={isChecked}
                aria-disabled={isDisabledDuplicate}
                tabIndex={isDisabledDuplicate ? -1 : 0}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault();
                    handleToggleItem(item);
                  }
                }}
                data-testid={`import-card-${item.index}`}
              >
                <div className="dp-import-card-thumb">
                  {thumbUrl ? (
                    <img src={thumbUrl} alt="" decoding="async" loading="lazy" />
                  ) : (
                    <div className="dp-import-card-placeholder" aria-hidden="true">
                      <ImageIcon size={18} />
                    </div>
                  )}

                  <span
                    className={`dp-import-card-check ${isChecked ? 'checked' : ''}`}
                    aria-hidden="true"
                  >
                    {isChecked && <Check size={11} strokeWidth={3} />}
                  </span>

                  {item.isDuplicate && (
                    <span
                      className="dp-import-duplicate-badge"
                      data-testid={`import-duplicate-badge-${item.index}`}
                    >
                      Duplicate
                    </span>
                  )}
                </div>

                <div className="dp-import-card-meta" title={item.file.name}>
                  <span className="dp-import-card-name">{item.file.name}</span>
                  <span className="dp-import-card-size mono">
                    {formatByteSize(item.file.size)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <footer className="dp-import-modal-footer">
          <label className="dp-import-checkbox-label" data-testid="import-skip-review-toggle">
            <input
              type="checkbox"
              checked={skipReviewNextTime}
              onChange={(e) => onChangeSkipReviewNextTime(e.target.checked)}
            />
            <span>Skip review next time</span>
          </label>

          <div className="dp-import-modal-actions">
            <button
              type="button"
              className="dp-import-cancel-btn"
              onClick={onCancel}
              data-testid="import-cancel-btn"
            >
              Cancel
            </button>
            <button
              type="button"
              className="dp-import-confirm-btn"
              disabled={selectedCount === 0}
              onClick={handleConfirm}
              data-testid="import-confirm-btn"
            >
              Import {selectedCount} {selectedCount === 1 ? 'Photo' : 'Photos'}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
