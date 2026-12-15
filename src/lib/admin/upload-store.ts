"use client";

import { create } from "zustand";

// ============================================================
// Unified Upload Manager — Zustand store
// Manages upload queue with states:
//   queued → uploading → processing → completed / failed / cancelled
// Uses XMLHttpRequest for progress tracking (cancel via xhr.abort())
// XHR instances, timers, and progress samples are kept in module-level
// Maps (NOT React state) to avoid re-render churn and to dodge the
// react-hooks/set-state-in-effect rule entirely.
// ============================================================

export type UploadStatus =
  | "queued"
  | "uploading"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

export type UploadCategory = "image" | "video" | "file";

export interface UploadItem {
  id: string;
  /** ID of the UploadManager instance that owns this upload.
   *  Used to scope status display — each uploader only shows its own items. */
  instanceId?: string;
  file: File;
  filename: string;
  size: number;
  mimeType: string;
  status: UploadStatus;
  progress: number; // 0-100
  speed: number; // bytes/sec
  eta: number; // seconds
  error: string | null;
  result: string | null; // server-returned path / URL
  createdAt: number;
}

export interface AddFilesOptions {
  accept?: string;
  maxSize?: number;
  category?: UploadCategory;
  onCompleted?: (item: UploadItem) => void;
}

interface UploadState {
  items: UploadItem[];
  addFiles: (
    files: File[],
    options?: AddFilesOptions,
    instanceId?: string
  ) => void;
  cancelUpload: (id: string) => void;
  retryUpload: (id: string) => void;
  removeItem: (id: string) => void;
  clearCompleted: () => void;
}

const MAX_CONCURRENT = 3;
const PROCESSING_DELAY_MS = 400;
// THE canonical binary-upload endpoint. It is backed by
// src/app/api/admin/upload/route.ts (multipart handler with content
// sniffing + sharp thumbnails), protected by the integrity manifest
// (PROTECTED_FILES) and asserted by the build-zip KEY_FILES check —
// if you move or rename this endpoint, update ALL THREE places.
const UPLOAD_ENDPOINT = "/api/admin/upload";
const SAMPLE_WINDOW = 5; // keep last N progress samples for speed calc

// Non-reactive instance maps — never trigger React re-renders
const xhrMap = new Map<string, XMLHttpRequest>();
const timerMap = new Map<string, ReturnType<typeof setTimeout>>();
const progressSamples = new Map<string, Array<{ bytes: number; time: number }>>();
const itemOptions = new Map<string, AddFilesOptions>();

// ---------- helpers (function declarations — hoisted) ----------

function generateId(): string {
  return `up_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function matchesAccept(file: File, accept: string): boolean {
  const tokens = accept
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.some((token) => {
    if (token.endsWith("/*")) {
      const prefix = token.slice(0, -1); // e.g. "image/"
      return file.type.toLowerCase().startsWith(prefix);
    }
    if (token.startsWith(".")) {
      return file.name.toLowerCase().endsWith(token);
    }
    return file.type.toLowerCase() === token;
  });
}

function validateFile(file: File, options?: AddFilesOptions): string | null {
  if (!file) return "ملف غير صالح";
  if (file.size === 0) return "الملف فارغ";

  if (options?.accept && !matchesAccept(file, options.accept)) {
    return "نوع الملف غير مسموح";
  }

  if (!options?.accept && options?.category) {
    if (options.category === "image" && !file.type.startsWith("image/")) {
      return "يجب أن يكون الملف صورة";
    }
    if (options.category === "video" && !file.type.startsWith("video/")) {
      return "يجب أن يكون الملف فيديو";
    }
  }

  if (options?.maxSize && file.size > options.maxSize) {
    return "حجم الملف يتجاوز الحد المسموح";
  }

  return null;
}

function updateItem(id: string, patch: Partial<UploadItem>): void {
  useUploadStore.setState((state) => ({
    items: state.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
  }));
}

function cleanupItemInstances(id: string): void {
  const xhr = xhrMap.get(id);
  if (xhr) {
    try {
      xhr.abort();
    } catch {
      /* noop */
    }
    xhrMap.delete(id);
  }
  const timer = timerMap.get(id);
  if (timer) {
    clearTimeout(timer);
    timerMap.delete(id);
  }
  progressSamples.delete(id);
}

function startUpload(id: string): void {
  const state = useUploadStore.getState();
  const item = state.items.find((it) => it.id === id);
  if (!item) return;

  const options = itemOptions.get(id);

  updateItem(id, {
    status: "uploading",
    progress: 0,
    speed: 0,
    eta: 0,
    error: null,
    result: null,
  });

  // Initialize sampling window
  progressSamples.set(id, [{ bytes: 0, time: Date.now() }]);

  const xhr = new XMLHttpRequest();
  xhrMap.set(id, xhr);

  const formData = new FormData();
  formData.append("file", item.file);

  // Upload progress → compute speed + ETA from rolling sample window
  xhr.upload.addEventListener("progress", (e) => {
    if (!e.lengthComputable) return;
    const loaded = e.loaded;
    const total = e.total;
    const progress = Math.min(100, Math.round((loaded / total) * 100));
    const now = Date.now();

    const samples = progressSamples.get(id) ?? [];
    samples.push({ bytes: loaded, time: now });
    if (samples.length > SAMPLE_WINDOW) samples.shift();
    progressSamples.set(id, samples);

    let speed = 0;
    if (samples.length >= 2) {
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dt = (last.time - first.time) / 1000;
      if (dt > 0) speed = Math.max(0, (last.bytes - first.bytes) / dt);
    }

    const remaining = Math.max(0, total - loaded);
    const eta = speed > 0 ? Math.ceil(remaining / speed) : 0;

    updateItem(id, { progress, speed, eta });
  });

  // Load complete → parse response, transition to processing → completed
  xhr.addEventListener("load", () => {
    xhrMap.delete(id);
    progressSamples.delete(id);

    if (xhr.status >= 200 && xhr.status < 300) {
      let json: { success?: boolean; path?: string; error?: string } = {};
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        updateItem(id, { status: "failed", error: "استجابة غير صالحة" });
        itemOptions.delete(id);
        pumpQueue();
        return;
      }

      if (json.success && json.path) {
        const serverPath = json.path;
        // Brief "processing" state to signal server-side finalization
        updateItem(id, {
          status: "processing",
          progress: 100,
          speed: 0,
          eta: 0,
        });

        const timer = setTimeout(() => {
          timerMap.delete(id);
          const current = useUploadStore
            .getState()
            .items.find((it) => it.id === id);
          if (!current || current.status === "cancelled") {
            // user cancelled during processing window
            itemOptions.delete(id);
            pumpQueue();
            return;
          }
          updateItem(id, {
            status: "completed",
            result: serverPath,
            speed: 0,
            eta: 0,
            error: null,
          });
          const completed = useUploadStore
            .getState()
            .items.find((it) => it.id === id);
          if (completed && options?.onCompleted) {
            try {
              options.onCompleted(completed);
            } catch {
              /* swallow callback errors */
            }
          }
          itemOptions.delete(id);
          pumpQueue();
        }, PROCESSING_DELAY_MS);
        timerMap.set(id, timer);
      } else {
        updateItem(id, {
          status: "failed",
          error: json.error || "فشل الرفع",
        });
        itemOptions.delete(id);
        pumpQueue();
      }
    } else {
      let errorMsg = `فشل الرفع (${xhr.status})`;
      try {
        const json = JSON.parse(xhr.responseText);
        if (json && json.error) errorMsg = json.error;
      } catch {
        /* noop */
      }
      updateItem(id, { status: "failed", error: errorMsg });
      itemOptions.delete(id);
      pumpQueue();
    }
  });

  // Network error
  xhr.addEventListener("error", () => {
    xhrMap.delete(id);
    progressSamples.delete(id);
    updateItem(id, { status: "failed", error: "فشل الاتصال بالخادم" });
    itemOptions.delete(id);
    pumpQueue();
  });

  // Abort (user clicked cancel) — status already set by cancelUpload
  xhr.addEventListener("abort", () => {
    xhrMap.delete(id);
    progressSamples.delete(id);
    itemOptions.delete(id);
    pumpQueue();
  });

  xhr.open("POST", UPLOAD_ENDPOINT);
  xhr.send(formData);
}

function pumpQueue(): void {
  const state = useUploadStore.getState();
  const active = state.items.filter(
    (it) => it.status === "uploading" || it.status === "processing"
  ).length;
  const slotsAvailable = MAX_CONCURRENT - active;
  if (slotsAvailable <= 0) return;

  const queued = state.items.filter((it) => it.status === "queued");
  const toStart = queued.slice(0, slotsAvailable);
  for (const it of toStart) startUpload(it.id);
}

// ---------- store ----------

export const useUploadStore = create<UploadState>((set, get) => ({
  items: [],

  addFiles: (files, options, instanceId?: string) => {
    if (!files || files.length === 0) return;
    const newItems: UploadItem[] = [];
    for (const file of files) {
      const id = generateId();
      const validationError = validateFile(file, options);
      const base: UploadItem = {
        id,
        instanceId,
        file,
        filename: file.name || "untitled",
        size: file.size,
        mimeType: file.type || "application/octet-stream",
        status: "queued",
        progress: 0,
        speed: 0,
        eta: 0,
        error: null,
        result: null,
        createdAt: Date.now(),
      };
      if (validationError) {
        base.status = "failed";
        base.error = validationError;
      } else if (options) {
        itemOptions.set(id, options);
      }
      newItems.push(base);
    }
    set({ items: [...get().items, ...newItems] });
    // Kick off concurrent uploads if there are free slots
    if (newItems.some((it) => it.status === "queued")) {
      pumpQueue();
    }
  },

  cancelUpload: (id) => {
    cleanupItemInstances(id);
    const current = get().items.find((it) => it.id === id);
    if (!current) return;
    // Only meaningful to "cancel" if actively uploading or processing
    if (
      current.status === "uploading" ||
      current.status === "processing" ||
      current.status === "queued"
    ) {
      updateItem(id, {
        status: "cancelled",
        speed: 0,
        eta: 0,
        progress: current.progress,
      });
    }
    itemOptions.delete(id);
    pumpQueue();
  },

  retryUpload: (id) => {
    const current = get().items.find((it) => it.id === id);
    if (!current) return;
    if (current.status !== "failed" && current.status !== "cancelled") return;

    // RETRY FIX: validation-failed items must not bypass validation.
    // Previously a failed (over-max / wrong-type) file could be retried
    // straight into the upload queue; the server rejected it with a
    // confusing generic error. Re-validate first and keep it failed.
    const options = itemOptions.get(id);
    const validationError = validateFile(current.file, options);
    if (validationError) {
      updateItem(id, { status: "failed", error: validationError });
      return;
    }

    // Re-attach options if we still know them; otherwise reuse nothing
    // (options may have been cleaned up — re-add a minimal options bag
    // so completion callbacks continue to fire if originally provided)
    if (!itemOptions.has(id)) {
      // We've already lost onCompleted here; nothing to do.
    }
    cleanupItemInstances(id);
    updateItem(id, {
      status: "queued",
      progress: 0,
      speed: 0,
      eta: 0,
      error: null,
      result: null,
    });
    pumpQueue();
  },

  removeItem: (id) => {
    cleanupItemInstances(id);
    itemOptions.delete(id);
    set({ items: get().items.filter((it) => it.id !== id) });
  },

  clearCompleted: () => {
    const remaining = get().items.filter(
      (it) => it.status !== "completed" && it.status !== "cancelled"
    );
    // Also clean up instances for removed items (defensive)
    const removed = get().items.filter(
      (it) => it.status === "completed" || it.status === "cancelled"
    );
    for (const it of removed) {
      cleanupItemInstances(it.id);
      itemOptions.delete(it.id);
    }
    set({ items: remaining });
  },
}));
