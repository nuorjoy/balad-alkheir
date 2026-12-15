"use client";

import {
  useState,
  useMemo,
  useRef,
  useEffect,
  useReducer,
  useCallback,
  createElement,
  type CSSProperties,
  type ComponentType,
} from "react";
import { apiCall, fetchWithTimeout, READ_TIMEOUT_MS } from "@/lib/admin/use-fetch";
import { adminPath } from "@/lib/admin/admin-path";
import { Modal } from "@/components/admin/modal";
import { ErrorState, EmptyState } from "@/components/admin/states";
import { SkeletonGrid } from "@/components/admin/skeleton";
import { UploadManager } from "@/components/admin/upload-manager";
import { useUploadStore } from "@/lib/admin/upload-store";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { premiumToast } from "@/lib/admin/toast";
import type { AdminDictionary } from "@/lib/admin/i18n";
import { StatCard, StatsGrid } from "@/components/shared/stat-card";
import { toast } from "sonner";
import {
  Plus,
  Search,
  Image as ImageIcon,
  Video,
  Eye,
  Calendar,
  MapPin,
  Pencil,
  Trash2,
  EyeOff,
  Eye as EyeOpen,
  Loader2,
  Film,
  RefreshCw,
  Layers,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Tag,
  Palette,
  Sparkles,
  Settings2,
  Folder,
  FolderOpen,
  Images,
  Album as AlbumIcon,
  X,
  KeyRound,
  Info,
  AlignRight,
  ListOrdered,
  HeartHandshake,
  Sprout,
  GraduationCap,
  Users,
  Heart,
  HandHeart,
  HandHelping,
  HandCoins,
  Gift,
  BookOpen,
  School,
  Award,
  Briefcase,
  Wheat,
  Droplet,
  CloudRain,
  TreePine,
  Landmark,
  Flag,
  Globe,
  Leaf,
  Sun,
  Home,
  Hospital,
  Stethoscope,
  Shirt,
  Utensils,
  Apple,
  Carrot,
  Drama,
  Music,
  Camera,
  Mic,
  Newspaper,
  Megaphone,
  Phone,
  Mail,
  Map,
  Compass,
  Trophy,
  Target,
  Rocket,
  Star,
  Clock,
  ShieldCheck,
  Link2,
  UploadCloud,
  Check,
  Play,
  ImagePlus,
  AlertCircle,
} from "lucide-react";
import Image from "next/image";
import { cn } from "@/lib/utils";

// ============================================================
// Media Center Management — premium UI, bilingual, RTL-aware
// + bilingual fields (titleEn / descriptionEn / locationEn)
// + Batch Upload (up to 7 files at once)
// + Server-side pagination (Load More) for 5000+ files
// + PIN guard on create / edit / publish-toggle / delete
// + Custom categories via MediaCategoryModel (color + icon)
// ============================================================

type MediaType = "PHOTO" | "VIDEO";

// A category is now a dynamic object (no longer a string union).
interface MediaCategory {
  id: string;
  name: string; // uppercase key, e.g. "RELIEF"
  nameAr: string;
  nameEn: string;
  color: string; // hex, e.g. "#E89947"
  icon: string; // lucide icon name
  sortOrder: number;
  isActive: boolean;
  isDefault: boolean;
}

// An album groups media items into themed collections (e.g. "Relief
// Operations 2024"). `itemCount` is returned by the list endpoint
// (computed server-side as the count of non-deleted items).
interface MediaAlbum {
  id: string;
  name: string; // uppercase key, e.g. "RELIEF_OPERATIONS_2024"
  nameAr: string;
  nameEn: string;
  description: string | null;
  coverImage: string | null;
  sortOrder: number;
  isActive: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  itemCount: number;
}

// Nested album relation returned by /api/admin/media (GET single/list)
// — only the fields the UI needs.
interface MediaItemAlbum {
  id: string;
  name: string;
  nameAr: string;
  nameEn: string;
  coverImage: string | null;
}

interface MediaItem {
  id: string;
  title: string;
  titleEn: string | null;
  description: string | null;
  descriptionEn: string | null;
  type: MediaType;
  category: string;
  src: string;
  thumbnail: string | null;
  location: string | null;
  locationEn: string | null;
  date: string;
  isPublished: boolean;
  isDeleted: boolean;
  views: number;
  createdAt: string;
  albumId: string | null;
  album: MediaItemAlbum | null;
}

interface MediaListResponse {
  items: MediaItem[];
  total: number;
  page: number;
  totalPages: number;
  /** Present when the request used ?include=stats. */
  stats?: MediaStats;
}

/** Aggregate stats for the header cards (panel scope). */
interface MediaStats {
  photos: number;
  videos: number;
  albums: number;
  categories: number;
  views: number;
}

interface MediaFormPayload {
  title: string;
  titleEn: string;
  description: string;
  descriptionEn: string;
  type: MediaType;
  category: string;
  src: string;
  thumbnail: string;
  location: string;
  locationEn: string;
  date: string;
  isPublished: boolean;
  // "" = no album; otherwise the album id.
  albumId: string;
}

interface BatchItem {
  id: string;
  filename: string;
  src: string;
  status: "pending" | "creating" | "done" | "failed";
  error?: string;
}

// ---------- Pagination reducer (avoids set-state-in-effect) ----------
type ListState = {
  items: MediaItem[];
  total: number;
  page: number;
  totalPages: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
};

type ListAction =
  | { type: "start" }
  | { type: "startMore" }
  | { type: "success"; items: MediaItem[]; total: number; page: number; totalPages: number; mode: "replace" | "append" }
  | { type: "error"; error: string };

function listReducer(state: ListState, action: ListAction): ListState {
  switch (action.type) {
    case "start":
      return { ...state, items: [], total: 0, page: 1, totalPages: 0, loading: true, loadingMore: false, error: null };
    case "startMore":
      return { ...state, loadingMore: true };
    case "success":
      return {
        ...state,
        items: action.mode === "append" ? [...state.items, ...action.items] : action.items,
        total: action.total,
        page: action.page,
        totalPages: action.totalPages,
        loading: false,
        loadingMore: false,
        error: null,
      };
    case "error":
      return { ...state, loading: false, loadingMore: false, error: action.error };
  }
}

const CATEGORY_STYLES: Record<string, string> = {
  RELIEF: "bg-gold-100 text-gold-700",
  EMPOWER: "bg-coral-400/10 text-coral-600",
  TRAINING: "bg-brand-50 text-brand-700",
  PEACE: "bg-green-50 text-green-700",
};

const TYPE_STYLES: Record<string, string> = {
  PHOTO: "bg-brand-500/90 text-white",
  VIDEO: "bg-gold-400/90 text-white",
};

const MAX_BATCH_FILES = 7;
const PAGE_SIZE = 50;

// Curated set of lucide icons offered in the category icon picker.
// Keeping the list small avoids shipping every lucide icon to the client.
const ICON_OPTIONS = [
  "Tag",
  "HeartHandshake",
  "Sprout",
  "GraduationCap",
  "Users",
  "Heart",
  "HandHeart",
  "HandHelping",
  "HandCoins",
  "Gift",
  "BookOpen",
  "School",
  "Award",
  "Briefcase",
  "Wheat",
  "Droplet",
  "CloudRain",
  "TreePine",
  "Landmark",
  "Flag",
  "Globe",
  "Leaf",
  "Sun",
  "Home",
  "Hospital",
  "Stethoscope",
  "Shirt",
  "Utensils",
  "Apple",
  "Carrot",
  "Drama",
  "Music",
  "Camera",
  "Film",
  "Mic",
  "Newspaper",
  "Megaphone",
  "Phone",
  "Mail",
  "MapPin",
  "Map",
  "Compass",
  "Trophy",
  "Target",
  "Rocket",
  "Sparkles",
  "Star",
  "Calendar",
  "Clock",
  "ShieldCheck",
] as const;

// Explicit icon map backing resolveIcon — replaces the old star-import of
// the lucide index (which pulled every icon into the JS bundle and killed
// tree-shaking). Contains exactly the ICON_OPTIONS offered in the picker,
// so every name reachable from the DB `icon` column resolves.
const ICONS: Record<
  string,
  ComponentType<{ className?: string; style?: CSSProperties }>
> = {
  Tag,
  HeartHandshake,
  Sprout,
  GraduationCap,
  Users,
  Heart,
  HandHeart,
  HandHelping,
  HandCoins,
  Gift,
  BookOpen,
  School,
  Award,
  Briefcase,
  Wheat,
  Droplet,
  CloudRain,
  TreePine,
  Landmark,
  Flag,
  Globe,
  Leaf,
  Sun,
  Home,
  Hospital,
  Stethoscope,
  Shirt,
  Utensils,
  Apple,
  Carrot,
  Drama,
  Music,
  Camera,
  Film,
  Mic,
  Newspaper,
  Megaphone,
  Phone,
  Mail,
  MapPin,
  Map,
  Compass,
  Trophy,
  Target,
  Rocket,
  Sparkles,
  Star,
  Calendar,
  Clock,
  ShieldCheck,
};

// Resolve a lucide icon component by name. Falls back to Tag if not found.
function resolveIcon(name: string): ComponentType<{ className?: string; style?: CSSProperties }> {
  return ICONS[name] || Tag;
}

// Wrapper component that renders a lucide icon by name. Uses
// `createElement` instead of assigning the resolved component to a
// variable, which would trip the `react-hooks/static-components` rule
// (which falsely flags `const Icon = resolveIcon(...)` as "creating a
// component during render"). Declared at module scope so it's stable.
function DynamicIcon({
  name,
  className,
  style,
}: {
  name: string;
  className?: string;
  style?: CSSProperties;
}) {
  return createElement(resolveIcon(name), { className, style });
}

function getCategoryLabel(
  category: string,
  categories: MediaCategory[],
  locale: "ar" | "en"
): string {
  const found = categories.find((c) => c.name === category);
  if (found) return locale === "ar" ? found.nameAr : found.nameEn;
  return category;
}

function getCategoryColor(category: string, categories: MediaCategory[]): string {
  const found = categories.find((c) => c.name === category);
  return found?.color || "#1E6B5C";
}

// Strip the file extension so "beach-photo.jpg" → "beach-photo"
// NOTE: filenameToTitle was removed — batch uploads intentionally create
// UNTITLED media items so uploaded file names never appear on the public
// site. Curate bilingual captions via the edit modal instead.

export default function MediaCenterPage() {
  const { t, locale, dir } = useAdminLanguage();
  const clearUploads = useUploadStore((s) => s.clearCompleted);
  const { requirePin } = usePinGuard();

  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [editing, setEditing] = useState<MediaItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---------- Albums state ----------
  // "view" toggles between the flat media list ("all") and the
  // album-management grid ("albums"). When an album is opened we
  // switch back to "all" view but pin `albumFilter` so the media
  // list is scoped to that album (with a "Back to albums" bar).
  const [view, setView] = useState<"all" | "albums">("all");
  const [albumFilter, setAlbumFilter] = useState<string>("all");
  const [albumModalOpen, setAlbumModalOpen] = useState(false);
  const [albumEditing, setAlbumEditing] = useState<MediaAlbum | null>(null);
  const [albumDeleteTarget, setAlbumDeleteTarget] = useState<MediaAlbum | null>(null);
  const [albumDeleting, setAlbumDeleting] = useState(false);

  // ---------- Categories state (fetched once + after each mutation) ----------
  // Reducer-based so we can dispatch from inside the effect without
  // tripping the `react-hooks/set-state-in-effect` rule.
  type CatState = { items: MediaCategory[]; loading: boolean };
  type CatAction =
    | { type: "start" }
    | { type: "success"; items: MediaCategory[] }
    | { type: "fail" };
  const catReducer = useCallback(
    (s: CatState, a: CatAction): CatState => {
      switch (a.type) {
        case "start":
          return { ...s, loading: true };
        case "success":
          return { items: a.items, loading: false };
        case "fail":
          return { items: [], loading: false };
      }
    },
    []
  );
  const [catState, dispatchCats] = useReducer(catReducer, {
    items: [],
    loading: true,
  });
  const categories = catState.items;
  const categoriesLoading = catState.loading;

  useEffect(() => {
    let active = true;
    dispatchCats({ type: "start" });
    fetch("/api/admin/media-categories", { cache: "no-store" })
      .then(async (res) => {
        if (!active) return null;
        if (res.status === 401) {
          window.location.href = adminPath("/login");
          return null;
        }
        return res.json() as Promise<{ items?: MediaCategory[] }>;
      })
      .then((json) => {
        if (!active || !json) return;
        dispatchCats({ type: "success", items: json.items || [] });
      })
      .catch(() => {
        if (active) dispatchCats({ type: "fail" });
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  // ---------- Stats band (media-center header cards, round 5) ----------
  // Fetched ONCE per refresh with `?include=stats` (panel scope:
  // drafts included, deleted excluded) so the numbers always match
  // what the admin manages — the public /gallery band counts
  // published only, by design.
  const [stats, setStats] = useState<MediaStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/media?include=stats&page=1&limit=1", {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        if (!active) return null;
        if (res.status === 401) {
          window.location.href = adminPath("/login");
          return null;
        }
        return res.json() as Promise<{ stats?: MediaStats }>;
      })
      .then((json) => {
        if (!active || !json) return;
        setStats(json.stats ?? null);
        setStatsLoading(false);
      })
      .catch(() => {
        if (active) setStatsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const refreshCategories = useCallback(() => {
    setRefreshTick((tk) => tk + 1);
  }, []);

  // ---------- Albums state (fetched once + after each mutation) ----------
  // Same reducer pattern as categories — keeps dispatch-from-effect
  // rule-friendly.
  type AlbState = { items: MediaAlbum[]; loading: boolean };
  type AlbAction =
    | { type: "start" }
    | { type: "success"; items: MediaAlbum[] }
    | { type: "fail" };
  const albReducer = useCallback(
    (s: AlbState, a: AlbAction): AlbState => {
      switch (a.type) {
        case "start":
          return { ...s, loading: true };
        case "success":
          return { items: a.items, loading: false };
        case "fail":
          return { items: [], loading: false };
      }
    },
    []
  );
  const [albState, dispatchAlb] = useReducer(albReducer, {
    items: [],
    loading: true,
  });
  const albums = albState.items;
  const albumsLoading = albState.loading;

  useEffect(() => {
    let active = true;
    dispatchAlb({ type: "start" });
    fetch("/api/admin/albums", { cache: "no-store" })
      .then(async (res) => {
        if (!active) return null;
        if (res.status === 401) {
          window.location.href = adminPath("/login");
          return null;
        }
        return res.json() as Promise<{ items?: MediaAlbum[] }>;
      })
      .then((json) => {
        if (!active || !json) return;
        dispatchAlb({ type: "success", items: json.items || [] });
      })
      .catch(() => {
        if (active) dispatchAlb({ type: "fail" });
      });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const refreshAlbums = useCallback(() => {
    setRefreshTick((tk) => tk + 1);
  }, []);

  // RACE FIX: loadMore responses resolving AFTER the filters changed
  // used to APPEND items of the OLD filter to the NEW list (stale
  // duplicates). A generation counter invalidates in-flight appends.
  const fetchGen = useRef(0);
  const [state, dispatch] = useReducer(listReducer, {
    items: [],
    total: 0,
    page: 1,
    totalPages: 0,
    loading: true,
    loadingMore: false,
    error: null,
  });

  const isRtl = dir === "rtl";

  // Debounced search — re-trigger page-1 fetch whenever it changes.
  const onSearchChange = (val: string) => {
    setSearch(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setDebouncedSearch(val);
    }, 350);
  };

  // ---------- Fetch page 1 when filters / search / refresh change ----------
  useEffect(() => {
    let active = true;
    fetchGen.current += 1;
    dispatch({ type: "start" });
    const params = new URLSearchParams();
    params.set("page", "1");
    params.set("limit", String(PAGE_SIZE));
    if (typeFilter !== "all") params.set("type", typeFilter);
    if (categoryFilter !== "all") params.set("category", categoryFilter);
    if (albumFilter !== "all") params.set("albumId", albumFilter);
    if (debouncedSearch) params.set("search", debouncedSearch);

    fetch(`/api/admin/media?${params.toString()}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })
      .then(async (res) => {
        if (!active) return null;
        if (res.status === 401) {
          window.location.href = adminPath("/login");
          return null;
        }
        return res.json() as Promise<MediaListResponse>;
      })
      .then((json) => {
        if (!active || !json) return;
        dispatch({
          type: "success",
          items: json.items || [],
          total: json.total || 0,
          page: json.page || 1,
          totalPages: json.totalPages || 0,
          mode: "replace",
        });
      })
      .catch(() => {
        if (active) {
          dispatch({ type: "error", error: t.common.errorOccurred });
        }
      });
    return () => {
      active = false;
    };
  }, [typeFilter, categoryFilter, albumFilter, debouncedSearch, refreshTick, t.common.errorOccurred]);

  const refetch = useCallback(() => {
    setRefreshTick((tk) => tk + 1);
  }, []);

  const hasMore = state.items.length < state.total;

  // ---------- Load more (appends next page) ----------
  const loadMore = async () => {
    if (state.loadingMore || !hasMore) return;
    const gen = fetchGen.current;
    dispatch({ type: "startMore" });
    const nextPage = state.page + 1;
    const params = new URLSearchParams();
    params.set("page", String(nextPage));
    params.set("limit", String(PAGE_SIZE));
    if (typeFilter !== "all") params.set("type", typeFilter);
    if (categoryFilter !== "all") params.set("category", categoryFilter);
    if (albumFilter !== "all") params.set("albumId", albumFilter);
    if (debouncedSearch) params.set("search", debouncedSearch);

    try {
      const res = await fetchWithTimeout(`/api/admin/media?${params.toString()}`, {
        cache: "no-store",
        headers: { Accept: "application/json" },
      }, READ_TIMEOUT_MS);
      if (res.status === 401) {
        window.location.href = adminPath("/login");
        return;
      }
      const json = (await res.json()) as MediaListResponse;
      // Stale append: the filters changed while this request was in
      // flight — drop the response instead of polluting the new list.
      if (gen !== fetchGen.current) return;
      dispatch({
        type: "success",
        items: json.items || [],
        total: json.total || 0,
        page: json.page || nextPage,
        totalPages: json.totalPages || 0,
        mode: "append",
      });
    } catch {
      if (gen === fetchGen.current) {
        dispatch({ type: "error", error: t.common.errorOccurred });
      }
    }
  };

  // ---------- Toggle publish — PIN-guarded ----------
  const handleTogglePublish = (item: MediaItem) => {
    requirePin(async () => {
      setActionId(item.id);
      const res = await apiCall(`/api/admin/media/${item.id}`, "PUT", {
        action: "toggle-publish",
      });
      setActionId(null);
      if (res.success) {
        toast.success(
          item.isPublished
            ? locale === "ar"
              ? "تم إخفاء الوسيلة"
              : "Media hidden"
            : locale === "ar"
              ? "تم نشر الوسيلة بنجاح"
              : "Media published"
        );
        refetch();
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  const handleDelete = (item: MediaItem) => {
    setDeleteTarget(item);
  };

  // Run the destructive flow (PIN + soft-delete API) for the media item
  // currently staged in `deleteTarget`. Called by ConfirmDialog.onConfirm.
  const runDelete = async () => {
    const item = deleteTarget;
    if (!item) return;
    requirePin(async () => {
      setDeleting(true);
      setActionId(item.id);
      const res = await apiCall(`/api/admin/media/${item.id}`, "PUT", {
        action: "delete",
      });
      setActionId(null);
      setDeleting(false);
      if (res.success) {
        premiumToast.deleted(t.common.deleteSuccess);
        setDeleteTarget(null);
        refetch();
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  const openCreate = () => {
    clearUploads();
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (item: MediaItem) => {
    clearUploads();
    setEditing(item);
    setModalOpen(true);
  };

  const openBatch = () => {
    clearUploads();
    setBatchOpen(true);
  };

  // ---------- Album handlers ----------
  const openCreateAlbum = () => {
    setAlbumEditing(null);
    setAlbumModalOpen(true);
  };

  const openEditAlbum = (album: MediaAlbum) => {
    clearUploads();
    setAlbumEditing(album);
    setAlbumModalOpen(true);
  };

  const openAlbum = (album: MediaAlbum) => {
    setAlbumFilter(album.id);
    setView("all");
    // Reset filters so the user clearly sees the album's contents.
    setTypeFilter("all");
    setCategoryFilter("all");
    setSearch("");
    setDebouncedSearch("");
  };

  const handleAlbumDelete = (album: MediaAlbum) => {
    setAlbumDeleteTarget(album);
  };

  // Run the destructive flow (PIN + soft-delete) for the album
  // currently staged in `albumDeleteTarget`.
  const runAlbumDelete = async () => {
    const album = albumDeleteTarget;
    if (!album) return;
    requirePin(async () => {
      setAlbumDeleting(true);
      const res = await apiCall(`/api/admin/albums/${album.id}`, "DELETE");
      setAlbumDeleting(false);
      if (res.success) {
        premiumToast.deleted(t.common.deleteSuccess);
        setAlbumDeleteTarget(null);
        refreshAlbums();
        // If we were viewing the now-deleted album, drop the filter.
        if (albumFilter === album.id) setAlbumFilter("all");
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  // ---------- Save (create + edit) — PIN-guarded ----------
  const handleSubmit = (payload: MediaFormPayload) => {
    if (!payload.title.trim() || !payload.src.trim()) {
      toast.error(t.common.required);
      return;
    }
    requirePin(async () => {
      setSubmitting(true);
      if (editing) {
        const res = await apiCall(`/api/admin/media/${editing.id}`, "PUT", {
          action: "update",
          ...payload,
        });
        setSubmitting(false);
        if (res.success) {
          toast.success(t.common.saveSuccess);
          setModalOpen(false);
          clearUploads();
          refetch();
        } else {
          toast.error(res.error || t.common.errorOccurred);
        }
      } else {
        const res = await apiCall("/api/admin/media", "POST", payload);
        setSubmitting(false);
        if (res.success) {
          toast.success(t.common.saveSuccess);
          setModalOpen(false);
          clearUploads();
          refetch();
          // If a new item was created inside an album, refresh album
          // counts so the badge on the album card stays accurate.
          if (payload.albumId) refreshAlbums();
        } else {
          toast.error(res.error || t.common.errorOccurred);
        }
      }
    });
  };

  // Batch creation completes the modal + refetch + toast
  const handleBatchComplete = (created: number, total: number) => {
    setBatchOpen(false);
    clearUploads();
    refetch();
    if (created === total) {
      toast.success(
        locale === "ar"
          ? `تم إنشاء ${created} وسيلة بنجاح`
          : `Created ${created} media items`
      );
    } else {
      toast.warning(
        locale === "ar"
          ? `تم إنشاء ${created} من ${total} وسيلة`
          : `Created ${created} of ${total} media items`
      );
    }
  };

  const typeOptions = [
    { val: "all", label: t.common.all },
    { val: "PHOTO", label: t.media.photo },
    { val: "VIDEO", label: t.media.video },
  ];

  // Build category options from the dynamic list — show all categories,
  // but visually mark inactive ones (admin can still filter by them).
  const categoryOptions = useMemo(
    () =>
      [
        { val: "all", label: t.common.all, color: "#1E6B5C", icon: "Tag" },
        ...categories.map((c) => ({
          val: c.name,
          label: locale === "ar" ? c.nameAr : c.nameEn,
          color: c.color,
          icon: c.icon,
        })),
      ] as Array<{ val: string; label: string; color: string; icon: string }>,
    [categories, locale, t.common.all]
  );

  const { loading, error, items, total } = state;

  // Active album object (when the user is filtering by an album).
  const activeAlbum =
    albumFilter !== "all" ? albums.find((a) => a.id === albumFilter) || null : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-ink flex items-center gap-2">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center"
              style={{
                background: "linear-gradient(135deg, #1E6B5C, #2D8B6E)",
                color: "white",
              }}
            >
              <Film className="h-5 w-5" />
            </span>
            {t.media.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">
            {t.media.subtitle} — {total}{" "}
            {locale === "ar" ? "وسيلة" : "items"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={refetch}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
            aria-label={t.common.refresh}
            title={t.common.refresh}
          >
            <RefreshCw className="h-4 w-4 text-brand-600" />
          </button>
          <button
            onClick={() => setCategoriesOpen(true)}
            className="btn-secondary !py-2.5 !px-4 !text-sm"
            title={locale === "ar" ? "إدارة الفئات" : "Manage categories"}
          >
            <Settings2 className="h-4 w-4" />
            <span className="hidden sm:inline">
              {locale === "ar" ? "الفئات" : "Categories"}
            </span>
          </button>
          <button
            onClick={openBatch}
            className="btn-secondary !py-2.5 !px-4 !text-sm"
            title={t.media.batchUpload}
          >
            <Layers className="h-4 w-4" />
            <span className="hidden sm:inline">{t.media.batchUpload}</span>
            <span className="sm:hidden">
              {locale === "ar" ? "دفعة" : "Batch"}
            </span>
          </button>
          <button
            onClick={openCreate}
            className="btn-primary !py-2.5 !px-4 !text-sm"
          >
            <Plus className="h-4 w-4" />
            {t.media.add}
          </button>
        </div>
      </div>

      {/* Stats band — the unified Premium StatCard design system */}
      <StatsGrid cols={5}>
        {statsLoading || !stats
          ? Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="skeleton-box rounded-2xl border border-brand-50 h-[104px]"
                aria-hidden
              />
            ))
          : (
            <>
              <StatCard
                label={t.media.statPhotos}
                value={stats.photos}
                icon={ImageIcon}
                color="brand"
              />
              <StatCard
                label={t.media.statVideos}
                value={stats.videos}
                icon={Video}
                color="blue"
              />
              <StatCard
                label={t.media.statAlbums}
                value={stats.albums}
                icon={FolderOpen}
                color="gold"
              />
              <StatCard
                label={t.media.statCategories}
                value={stats.categories}
                icon={Tag}
                color="purple"
              />
              <StatCard
                label={t.media.statViews}
                value={stats.views}
                icon={Eye}
                color="coral"
              />
            </>
          )}
      </StatsGrid>

      {/* View toggle: All Media | Albums */}
      <div className="flex items-center gap-2">
        <div className="inline-flex bg-cream rounded-xl p-1 gap-1">
          <button
            onClick={() => {
              setView("all");
              if (albumFilter !== "all") {
                // Keep album filter when switching back to "all" so the
                // user stays inside the album they were viewing.
              }
            }}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5",
              view === "all"
                ? "bg-white text-brand-700 shadow-sm"
                : "text-ink-soft hover:text-ink"
            )}
          >
            <Images className="h-3.5 w-3.5" />
            {locale === "ar" ? "كل الوسائط" : "All Media"}
          </button>
          <button
            onClick={() => setView("albums")}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5",
              view === "albums"
                ? "bg-white text-brand-700 shadow-sm"
                : "text-ink-soft hover:text-ink"
            )}
          >
            <AlbumIcon className="h-3.5 w-3.5" />
            {locale === "ar" ? "الألبومات" : "Albums"}
            {albums.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded text-[9px] bg-brand-100 text-brand-700">
                {albums.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ========== Albums view ========== */}
      {view === "albums" ? (
        <>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-xs text-ink-soft">
              {locale === "ar"
                ? `${albums.length} ألبوم`
                : `${albums.length} albums`}
            </p>
            <button
              onClick={openCreateAlbum}
              className="btn-primary !py-2.5 !px-4 !text-sm"
            >
              <Plus className="h-4 w-4" />
              {locale === "ar" ? "إنشاء ألبوم" : "Create Album"}
            </button>
          </div>

          {albumsLoading ? (
            <SkeletonGrid count={4} />
          ) : albums.length === 0 ? (
            <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
              <EmptyState
                icon={AlbumIcon}
                title={locale === "ar" ? "لا توجد ألبومات بعد" : "No albums yet"}
                message={
                  locale === "ar"
                    ? "أنشئ ألبوماً لتنظيم صورك وفيديوهاتك حسب الموضوع أو الحدث"
                    : "Create an album to organize your photos and videos by theme or event"
                }
                action={
                  <button
                    onClick={openCreateAlbum}
                    className="btn-primary !py-2.5 !px-5 !text-sm"
                  >
                    <Plus className="h-4 w-4" />
                    {locale === "ar" ? "إنشاء ألبوم" : "Create Album"}
                  </button>
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {albums.map((album) => (
                <AlbumCard
                  key={album.id}
                  album={album}
                  t={t}
                  locale={locale}
                  onOpen={() => openAlbum(album)}
                  onEdit={() => openEditAlbum(album)}
                  onDelete={() => handleAlbumDelete(album)}
                />
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          {/* "Back to albums" bar when filtering inside an album */}
          {activeAlbum && (
            <div className="flex items-center justify-between gap-3 p-3 bg-brand-50/60 border border-brand-100 rounded-xl">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  onClick={() => {
                    setAlbumFilter("all");
                    setView("albums");
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-brand-100 hover:border-brand-300 text-xs font-semibold text-brand-700 transition flex-shrink-0"
                  title={locale === "ar" ? "العودة للألبومات" : "Back to albums"}
                >
                  {isRtl ? (
                    <ChevronDown className="h-3.5 w-3.5 rotate-90" />
                  ) : (
                    <ChevronLeft className="h-3.5 w-3.5" />
                  )}
                  {locale === "ar" ? "الألبومات" : "Albums"}
                </button>
                <FolderOpen className="h-4 w-4 text-brand-600 flex-shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-ink truncate">
                    {locale === "ar" ? activeAlbum.nameAr : activeAlbum.nameEn}
                  </div>
                  {activeAlbum.description && (
                    <div className="text-[11px] text-ink-soft truncate">
                      {activeAlbum.description}
                    </div>
                  )}
                </div>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-brand-100 text-brand-700 font-bold flex-shrink-0">
                {activeAlbum.itemCount}{" "}
                {locale === "ar" ? "وسيلة" : "items"}
              </span>
            </div>
          )}

      {/* Filter bar */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Type filter */}
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.media.type}
            </label>
            <div className="flex bg-cream rounded-lg p-1 gap-1">
              {typeOptions.map((opt) => (
                <button
                  key={opt.val}
                  onClick={() => setTypeFilter(opt.val)}
                  className={cn(
                    "flex-1 py-1.5 px-2 rounded-md text-xs font-semibold transition",
                    typeFilter === opt.val
                      ? "bg-white text-brand-700 shadow-sm"
                      : "text-ink-soft hover:text-ink"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Category filter */}
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.media.category}
            </label>
            <div className="flex bg-cream rounded-lg p-1 gap-1 flex-wrap">
              {categoryOptions.map((opt) => {
                const Icon = resolveIcon(opt.icon);
                const active = categoryFilter === opt.val;
                return (
                  <button
                    key={opt.val}
                    onClick={() => setCategoryFilter(opt.val)}
                    className={cn(
                      "flex-1 min-w-[60px] py-1.5 px-2 rounded-md text-xs font-semibold transition flex items-center justify-center gap-1",
                      active
                        ? "bg-white shadow-sm"
                        : "text-ink-soft hover:text-ink"
                    )}
                    style={active ? { color: opt.color } : undefined}
                  >
                    <Icon className="h-3 w-3" />
                    <span className="truncate max-w-[80px]">{opt.label}</span>
                  </button>
                );
              })}
              {categoriesLoading && (
                <span className="px-2 py-1 text-[10px] text-ink-soft">
                  <Loader2 className="h-3 w-3 animate-spin inline" />
                </span>
              )}
            </div>
          </div>

          {/* Search */}
          <div className="md:col-span-5">
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.common.search}
            </label>
            <div className="relative">
              <Search
                className={cn(
                  "absolute top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft",
                  isRtl ? "right-3" : "left-3"
                )}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t.media.search}
                className={cn(
                  "form-input !py-2.5 !text-sm",
                  isRtl ? "!pr-10" : "!pl-10"
                )}
                dir="auto"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <SkeletonGrid count={8} />
      ) : error ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState message={error} onRetry={refetch} />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={ImageIcon}
            title={t.media.noMedia}
            message={
              locale === "ar"
                ? "ابدأ بإضافة صور أو فيديوهات للمركز الإعلامي"
                : "Start by adding photos or videos to the media center"
            }
            action={
              <button
                onClick={openCreate}
                className="btn-primary !py-2.5 !px-5 !text-sm"
              >
                <Plus className="h-4 w-4" />
                {t.media.add}
              </button>
            }
          />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {items.map((item) => (
              <MediaCard
                key={item.id}
                item={item}
                busy={actionId === item.id}
                onTogglePublish={() => handleTogglePublish(item)}
                onEdit={() => openEdit(item)}
                onDelete={() => handleDelete(item)}
                t={t}
                locale={locale}
                categories={categories}
              />
            ))}
          </div>

          {/* Page counter */}
          <div className="text-center text-xs text-ink-soft py-2">
            {locale === "ar"
              ? `عرض ${items.length.toLocaleString("ar-EG")} من ${total.toLocaleString("ar-EG")} وسيلة`
              : `Showing ${items.length.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} items`}
          </div>

          {/* Load more */}
          {hasMore && (
            <div className="flex justify-center pt-2 pb-4">
              <button
                onClick={loadMore}
                disabled={state.loadingMore}
                className="btn-secondary !py-2.5 !px-6 !text-sm disabled:opacity-60"
              >
                {state.loadingMore ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t.common.loading}
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-4 w-4" />
                    {locale === "ar"
                      ? "تحميل المزيد"
                      : "Load more"}
                  </>
                )}
              </button>
            </div>
          )}
        </>
      )}
      </>
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <MediaModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          editing={editing}
          submitting={submitting}
          onSubmit={handleSubmit}
          t={t}
          locale={locale}
          categories={categories}
          onCategoriesChanged={refreshCategories}
          albums={albums}
          defaultAlbumId={albumFilter !== "all" ? albumFilter : ""}
        />
      )}

      {/* Batch Upload Modal */}
      {batchOpen && (
        <BatchUploadModal
          open={batchOpen}
          onClose={() => setBatchOpen(false)}
          onComplete={handleBatchComplete}
          t={t}
          locale={locale}
          categories={categories}
          albums={albums}
          defaultAlbumId={albumFilter !== "all" ? albumFilter : ""}
        />
      )}

      {/* Categories Manager Modal */}
      {categoriesOpen && (
        <CategoriesModal
          open={categoriesOpen}
          onClose={() => setCategoriesOpen(false)}
          t={t}
          locale={locale}
          categories={categories}
          onChanged={refreshCategories}
        />
      )}

      {/* Album Create/Edit Modal */}
      {albumModalOpen && (
        <AlbumModal
          open={albumModalOpen}
          onClose={() => setAlbumModalOpen(false)}
          editing={albumEditing}
          t={t}
          locale={locale}
          onChanged={refreshAlbums}
        />
      )}

      {/* Premium delete confirmation — replaces native confirm() */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={runDelete}
        variant="danger"
        icon="trash"
        loading={deleting}
        title={locale === "ar" ? "حذف الوسيلة" : "Delete Media"}
        description={
          deleteTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من حذف{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.title}&quot;
                  </strong>
                  ؟ سيتم نقل الوسيلة إلى سلة المحذوفات ويمكن استرجاعها لاحقاً.
                </>
              ) : (
                <>
                  Are you sure you want to delete{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.titleEn || deleteTarget.title}&quot;
                  </strong>
                  ? It will be moved to the trash bin and can be restored
                  later.
                </>
              )}
            </span>
          ) : null
        }
        confirmLabel={locale === "ar" ? "نعم، حذف" : "Yes, delete"}
        cancelLabel={t.common.cancel}
      />

      {/* Album delete confirmation */}
      <ConfirmDialog
        open={albumDeleteTarget !== null}
        onClose={() => {
          if (!albumDeleting) setAlbumDeleteTarget(null);
        }}
        onConfirm={runAlbumDelete}
        variant="danger"
        icon="trash"
        loading={albumDeleting}
        title={locale === "ar" ? "حذف الألبوم" : "Delete Album"}
        description={
          albumDeleteTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من حذف ألبوم{" "}
                  <strong className="text-ink">
                    &quot;{albumDeleteTarget.nameAr}&quot;
                  </strong>
                  ؟ سيتم نقل الألبوم إلى سلة المحذوفات. الوسائط بداخله لن تُحذف
                  — ستبقى كما هي دون ربط بألبوم.
                </>
              ) : (
                <>
                  Are you sure you want to delete album{" "}
                  <strong className="text-ink">
                    &quot;{albumDeleteTarget.nameEn}&quot;
                  </strong>
                  ? The album will be moved to the trash bin. Media items
                  inside it will not be deleted — they will simply become
                  unassigned.
                </>
              )}
            </span>
          ) : null
        }
        confirmLabel={locale === "ar" ? "نعم، حذف" : "Yes, delete"}
        cancelLabel={t.common.cancel}
      />
    </div>
  );
}

// ============================================================
// Media Card
// ============================================================

function MediaCard({
  item,
  busy,
  onTogglePublish,
  onEdit,
  onDelete,
  t,
  locale,
  categories,
}: {
  item: MediaItem;
  busy: boolean;
  onTogglePublish: () => void;
  onEdit: () => void;
  onDelete: () => void;
  t: AdminDictionary;
  locale: "ar" | "en";
  categories: MediaCategory[];
}) {
  const thumbnail =
    item.thumbnail || (item.type === "PHOTO" ? item.src : "");
  const date = new Date(item.date);
  // Locale-aware display: show ONLY the title in the admin's current
  // language (the other language stays available in the edit form but
  // is hidden from list views for a clean, focused presentation).
  const primaryTitle =
    locale === "ar"
      ? item.title
      : item.titleEn || item.title;
  return (
    <div className="group bg-white rounded-2xl border border-brand-50 shadow-sm overflow-hidden transition-all hover:shadow-lg hover:-translate-y-1 hover:border-brand-200 flex flex-col">
      {/* Thumbnail */}
      <div className="relative aspect-[4/3] bg-cream-dark overflow-hidden">
        {thumbnail ? (
          <img
            src={thumbnail}
            alt={primaryTitle}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-brand-50 to-cream-dark">
            {item.type === "VIDEO" ? (
              <Video className="h-12 w-12 text-brand-300" />
            ) : (
              <ImageIcon className="h-12 w-12 text-brand-300" />
            )}
          </div>
        )}

        {/* Gradient overlay on hover */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

        {/* Type badge */}
        <span
          className={cn(
            "absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[10px] font-bold backdrop-blur-md flex items-center gap-1",
            TYPE_STYLES[item.type]
          )}
        >
          {item.type === "VIDEO" ? (
            <Video className="h-3 w-3" />
          ) : (
            <ImageIcon className="h-3 w-3" />
          )}
          {item.type === "PHOTO" ? t.media.photo : t.media.video}
        </span>

        {/* Status badge */}
        <span
          className={cn(
            "absolute top-3 left-3 px-2.5 py-1 rounded-lg text-[10px] font-bold backdrop-blur-md flex items-center gap-1",
            item.isPublished
              ? "bg-green-500/90 text-white"
              : "bg-ink/70 text-white"
          )}
        >
          {item.isPublished ? (
            <EyeOpen className="h-3 w-3" />
          ) : (
            <EyeOff className="h-3 w-3" />
          )}
          {item.isPublished ? t.common.published : t.common.draft}
        </span>

        {/* Play icon for video */}
        {item.type === "VIDEO" && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="w-14 h-14 rounded-full bg-white/90 backdrop-blur-md flex items-center justify-center shadow-lg group-hover:scale-110 group-hover:bg-gold-400 transition-all duration-300">
              <PlayTriangle />
            </div>
          </div>
        )}

        {/* Quick actions overlay */}
        <div className="absolute bottom-3 inset-x-3 flex items-center justify-end gap-1.5 opacity-0 group-hover:opacity-100 translate-y-2 group-hover:translate-y-0 transition-all duration-300">
          <button
            onClick={onEdit}
            className="w-8 h-8 rounded-lg bg-white/95 backdrop-blur-md flex items-center justify-center text-brand-600 hover:bg-brand-500 hover:text-white transition shadow-md"
            title={t.common.edit}
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            onClick={onTogglePublish}
            disabled={busy}
            className="w-8 h-8 rounded-lg bg-white/95 backdrop-blur-md flex items-center justify-center text-gold-600 hover:bg-gold-400 hover:text-white transition shadow-md disabled:opacity-50"
            title={
              item.isPublished
                ? locale === "ar"
                  ? "إخفاء"
                  : "Hide"
                : locale === "ar"
                  ? "نشر"
                  : "Publish"
            }
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : item.isPublished ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <EyeOpen className="h-4 w-4" />
            )}
          </button>
          <button
            onClick={onDelete}
            disabled={busy}
            className="w-8 h-8 rounded-lg bg-white/95 backdrop-blur-md flex items-center justify-center text-coral-500 hover:bg-coral-500 hover:text-white transition shadow-md disabled:opacity-50"
            title={t.common.delete}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 flex-1 flex flex-col">
        {/* Primary (locale-aware) title — untitled items show a soft hint */}
        <h3 className="font-bold text-sm text-ink line-clamp-2 leading-snug mb-1">
          {primaryTitle || (
            <span className="text-ink-soft/70 font-medium">
              {locale === "ar" ? "(بدون عنوان — اكتب عنوانًا مناسبًا)" : "(Untitled — add a caption)"}
            </span>
          )}
        </h3>

        <div className="flex items-center gap-2 mb-3 mt-1 flex-wrap">
          {(() => {
            const cat = categories.find((c) => c.name === item.category);
            const color = cat?.color || "#1E6B5C";
            const label = cat
              ? locale === "ar"
                ? cat.nameAr
                : cat.nameEn
              : item.category;
            return (
              <span
                className="px-2 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1"
                style={{
                  backgroundColor: `${color}1A`, // 10% alpha
                  color,
                }}
              >
                <DynamicIcon name={cat?.icon || "Tag"} className="h-3 w-3" />
                {label}
              </span>
            );
          })()}
          {/* Album badge (if assigned) */}
          {item.album && (
            <span
              className="px-2 py-0.5 rounded-md text-[10px] font-bold inline-flex items-center gap-1 bg-brand-50 text-brand-700"
              title={locale === "ar" ? "ألبوم" : "Album"}
            >
              <Folder className="h-3 w-3" />
              <span className="truncate max-w-[100px]">
                {locale === "ar" ? item.album.nameAr : item.album.nameEn}
              </span>
            </span>
          )}
        </div>

        {/* Meta */}
        <div className="mt-auto space-y-1.5 text-xs text-ink-soft">
          {(item.location || item.locationEn) && (
            <div className="flex items-center gap-1.5">
              <MapPin className="h-3 w-3 flex-shrink-0" />
              <span className="truncate">
                {locale === "ar"
                  ? item.location || item.locationEn
                  : item.locationEn || item.location}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3 w-3 flex-shrink-0" />
              <span>
                {date.toLocaleDateString(
                  locale === "ar" ? "ar-EG" : "en-US",
                  {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  }
                )}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Eye className="h-3 w-3 flex-shrink-0" />
              <span className="font-semibold">
                {item.views.toLocaleString(
                  locale === "ar" ? "ar-EG" : "en-US"
                )}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function PlayTriangle() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className="h-5 w-5 ml-0.5 text-brand-600 group-hover:text-white"
    >
      <path d="M8 5v14l11-7z" />
    </svg>
  );
}

// ============================================================
// Premium source picker primitives (Task 5-b)
// ------------------------------------------------------------
// Shared building blocks for the "external link vs upload" choosers
// used by the media source field, the video thumbnail field and the
// album cover field. Presentation layer only — every picker keeps its
// own state / setField / UploadManager wiring exactly as before.
// ============================================================

/** Live URL validation — absolute http(s) only (non-blocking feedback). */
function isValidHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

/** Two side-by-side option cards (radiogroup) — URL vs device upload. */
function SourceModeChooser({
  mode,
  onChange,
  label,
  t,
}: {
  mode: "upload" | "url";
  onChange: (m: "upload" | "url") => void;
  label: string;
  t: AdminDictionary;
}) {
  const options = [
    {
      key: "url" as const,
      icon: Link2,
      title: t.media.sourceViaUrl,
      hint: t.media.sourceViaUrlHint,
    },
    {
      key: "upload" as const,
      icon: UploadCloud,
      title: t.media.sourceViaUpload,
      hint: t.media.sourceViaUploadHint,
    },
  ];
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5"
    >
      {options.map((opt) => {
        const active = mode === opt.key;
        const Icon = opt.icon;
        return (
          <button
            key={opt.key}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.key)}
            className={cn(
              "relative flex items-center gap-2.5 p-2.5 sm:p-3 rounded-2xl border-2 text-start transition-all duration-200 cursor-pointer",
              active
                ? "border-brand-500 bg-brand-50 shadow-sm"
                : "border-brand-100 bg-white hover:border-brand-300 hover:-translate-y-0.5 hover:shadow-sm"
            )}
          >
            <span
              className={cn(
                "w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 transition-colors duration-200",
                active
                  ? "bg-brand-500 text-white shadow-md"
                  : "bg-cream text-brand-500"
              )}
            >
              <Icon className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  "block text-sm font-bold truncate",
                  active ? "text-brand-700" : "text-ink"
                )}
              >
                {opt.title}
              </span>
              <span className="block text-[10px] text-ink-soft truncate">
                {opt.hint}
              </span>
            </span>
            {active && (
              <span
                className="w-6 h-6 rounded-full bg-brand-500 text-white flex items-center justify-center flex-shrink-0 shadow-md"
                aria-hidden
              >
                <Check className="h-3.5 w-3.5" />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Premium URL input — Link2 icon inside, live validity feedback chips. */
function PremiumUrlInput({
  value,
  onChange,
  onClear,
  t,
}: {
  value: string;
  onChange: (v: string) => void;
  onClear: () => void;
  t: AdminDictionary;
}) {
  const trimmed = value.trim();
  const showFeedback = trimmed.length > 0;
  const valid = isValidHttpUrl(trimmed);
  return (
    <div>
      <div className="relative">
        <Link2
          className="absolute top-1/2 -translate-y-1/2 start-3.5 h-4 w-4 text-ink-soft/70 pointer-events-none"
          aria-hidden
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://"
          dir="ltr"
          maxLength={500}
          className={cn(
            "form-input !py-2.5 !text-sm !ps-10 !pe-9 transition-all duration-200",
            showFeedback &&
              (valid
                ? "!border-brand-400 ring-2 ring-brand-500/15"
                : "!border-coral-400 ring-2 ring-coral-400/15")
          )}
        />
        {value && (
          <button
            type="button"
            onClick={onClear}
            className="absolute top-1/2 -translate-y-1/2 end-1.5 w-7 h-7 rounded-lg text-ink-soft/60 hover:text-coral-500 hover:bg-coral-500/10 flex items-center justify-center transition-colors"
            aria-label={t.media.removeSource}
            title={t.media.removeSource}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {/* Live, non-blocking feedback */}
      {showFeedback &&
        (valid ? (
          <span className="inline-flex items-center gap-1 mt-1.5 px-2.5 py-1 rounded-full bg-brand-50 border border-brand-100 text-[10px] font-bold text-brand-700">
            <CheckCircle2 className="h-3 w-3" />
            {t.media.validUrl}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 mt-1.5 px-2.5 py-1 rounded-full bg-coral-500/10 border border-coral-400/30 text-[10px] font-bold text-coral-600">
            <AlertCircle className="h-3 w-3 flex-shrink-0" />
            <span className="text-ink-soft font-semibold">
              {t.media.invalidUrlHint}
            </span>
          </span>
        ))}
    </div>
  );
}

/** Selected-source card — image preview (next/image) or video-styled card. */
function SelectedSourceCard({
  src,
  isVideo,
  onRemove,
  t,
}: {
  src: string;
  isVideo: boolean;
  onRemove: () => void;
  t: AdminDictionary;
}) {
  // Remember WHICH src failed so editing the URL retries the preview.
  const [erroredSrc, setErroredSrc] = useState("");
  const imageFailed = !isVideo && src === erroredSrc;

  if (isVideo || imageFailed) {
    // Video-styled card (or image fallback when the URL can't render)
    return (
      <div className="flex items-center gap-3 p-2.5 rounded-xl border border-brand-100 bg-white shadow-sm">
        <span
          className={cn(
            "w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0",
            isVideo
              ? "bg-brand-500 text-white shadow-md"
              : "bg-cream text-brand-500 border border-brand-100"
          )}
        >
          {isVideo ? (
            <Play className="h-4 w-4 fill-current" />
          ) : (
            <ImageIcon className="h-4 w-4" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold text-brand-600 leading-tight">
            {t.media.selectedFile}
          </p>
          <p
            className="text-[11px] font-mono text-ink-soft truncate"
            dir="ltr"
            title={src}
          >
            {src}
          </p>
        </div>
        <button
          type="button"
          onClick={onRemove}
          className="w-8 h-8 rounded-lg bg-coral-500/10 hover:bg-coral-500/20 text-coral-600 flex items-center justify-center flex-shrink-0 transition-colors"
          aria-label={t.media.removeSource}
          title={t.media.removeSource}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  // Image preview with glass path chip + remove button
  return (
    <div className="relative h-28 rounded-xl overflow-hidden border border-brand-100 shadow-sm group">
      <Image
        src={src}
        alt={t.media.selectedFile}
        fill
        unoptimized
        sizes="(max-width: 640px) 90vw, 420px"
        className="object-cover"
        onError={() => setErroredSrc(src)}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/0 to-transparent pointer-events-none" />
      <div
        className="absolute bottom-1.5 start-1.5 end-1.5 flex items-center min-w-0 px-2 py-1 rounded-lg bg-black/45 backdrop-blur-md text-white text-[10px] font-mono"
        dir="ltr"
        title={src}
      >
        <span className="truncate">{src}</span>
      </div>
      <button
        type="button"
        onClick={onRemove}
        className="absolute top-1.5 end-1.5 w-7 h-7 rounded-lg bg-black/45 hover:bg-coral-500 backdrop-blur-md text-white flex items-center justify-center transition-colors"
        aria-label={t.media.removeSource}
        title={t.media.removeSource}
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

/** Success chip shown near the field label once a source is picked. */
function SourceSelectedChip({ t }: { t: AdminDictionary }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-50 border border-brand-100 text-[10px] font-bold text-brand-700">
      <CheckCircle2 className="h-3 w-3" />
      {t.media.sourceSelected}
    </span>
  );
}

/** Premium formats/limit strip — communicates the size cap elegantly. */
function FormatsHintChip({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gold-50 border border-gold-200/60 text-[10px] font-bold text-gold-600">
      <Info className="h-3 w-3 flex-shrink-0" />
      {text}
    </span>
  );
}

// ============================================================
// Album cover LIVE dual preview (Task 5-b — innovative)
// ------------------------------------------------------------
// Shows how the cover will look on the public site while the admin
// types a URL or finishes an upload: (1) a mini album-card replica
// (gradient overlay + FolderOpen badge + album name) and (2) a tight
// circular crop for avatar-style contexts. Elegant empty state when
// no cover is set (the album falls back to its first photo).
// ============================================================
function CoverLivePreview({
  coverImage,
  nameAr,
  nameEn,
  locale,
  t,
}: {
  coverImage: string;
  nameAr: string;
  nameEn: string;
  locale: "ar" | "en";
  t: AdminDictionary;
}) {
  const [erroredSrc, setErroredSrc] = useState("");
  const hasCover = coverImage.trim().length > 0;
  const imageFailed = hasCover && coverImage.trim() === erroredSrc;
  const displayName =
    (locale === "ar" ? nameAr : nameEn) || nameAr || nameEn || "";

  return (
    <div className="mt-3 p-3 rounded-2xl border border-brand-100 bg-white/70">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="flex items-center gap-1.5 text-[10px] font-bold text-ink-soft uppercase tracking-wide">
          <Eye className="h-3 w-3 text-brand-500" />
          {t.media.coverPreview}
        </span>
        {hasCover && !imageFailed && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-50 border border-brand-100 text-[9px] font-bold text-brand-700">
            <Sparkles className="h-2.5 w-2.5" />
            {t.media.sourceSelected}
          </span>
        )}
      </div>

      {hasCover && !imageFailed ? (
        <div className="flex flex-wrap items-center gap-4">
          {/* (1) Mini album-card replica — how it appears in the gallery */}
          <div className="flex-1 min-w-[170px] max-w-[260px]">
            <div className="relative aspect-[16/10] rounded-2xl overflow-hidden border border-brand-100 shadow-md">
              <Image
                src={coverImage}
                alt={displayName || t.media.coverPreviewCard}
                fill
                unoptimized
                sizes="260px"
                className="object-cover"
                onError={() => setErroredSrc(coverImage.trim())}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent pointer-events-none" />
              <span className="absolute top-2 end-2 w-7 h-7 rounded-lg bg-white/90 backdrop-blur text-brand-600 flex items-center justify-center shadow-sm">
                <FolderOpen className="h-3.5 w-3.5" />
              </span>
              <div className="absolute bottom-2 inset-x-2 px-2.5 py-1.5 rounded-xl bg-black/40 backdrop-blur-md">
                <p className="text-white text-xs font-bold truncate leading-tight">
                  {displayName ||
                    (locale === "ar" ? "اسم الألبوم" : "Album name")}
                </p>
                <p className="text-white/70 text-[9px] font-medium truncate">
                  {t.media.coverPreviewCard}
                </p>
              </div>
            </div>
          </div>

          {/* (2) Tight circular crop — avatar-style contexts */}
          <div className="flex flex-col items-center gap-1.5 flex-shrink-0">
            <div className="relative h-14 w-14 rounded-full overflow-hidden border-2 border-white shadow-md ring-2 ring-brand-100">
              <Image
                src={coverImage}
                alt=""
                fill
                unoptimized
                sizes="56px"
                className="object-cover"
                onError={() => setErroredSrc(coverImage.trim())}
              />
            </div>
            <span className="text-[9px] font-bold text-ink-soft">
              {t.media.coverPreviewAvatar}
            </span>
          </div>
        </div>
      ) : (
        /* Elegant empty state / preview-load failure */
        <div className="flex items-center gap-3 p-3.5 rounded-xl border-2 border-dashed border-brand-200 bg-cream/40">
          <span className="w-10 h-10 rounded-xl bg-white text-brand-400 flex items-center justify-center flex-shrink-0 shadow-sm">
            <ImagePlus className="h-5 w-5" />
          </span>
          <p className="text-[11px] text-ink-soft leading-relaxed">
            {imageFailed ? t.media.coverPreviewError : t.media.noCoverYet}
          </p>
        </div>
      )}
    </div>
  );
}

// ============================================================
// Add/Edit Modal — premium source picker (external link / upload)
// + bilingual fields (AR primary, EN below with subtle separator)
// + live URL validation + selected-source preview cards (Task 5-b)
// ============================================================

function MediaModal({
  open,
  onClose,
  editing,
  submitting,
  onSubmit,
  t,
  locale,
  categories,
  onCategoriesChanged,
  albums,
  defaultAlbumId,
}: {
  open: boolean;
  onClose: () => void;
  editing: MediaItem | null;
  submitting: boolean;
  onSubmit: (payload: MediaFormPayload) => void;
  t: AdminDictionary;
  locale: "ar" | "en";
  categories: MediaCategory[];
  onCategoriesChanged: () => void;
  albums: MediaAlbum[];
  defaultAlbumId: string;
}) {
  const today = new Date().toISOString().slice(0, 10);

  // Lazy init from editing prop — no useEffect needed
  const defaultCategory = categories[0]?.name || "RELIEF";
  const [formData, setFormData] = useState<MediaFormPayload>({
    title: editing?.title || "",
    titleEn: editing?.titleEn || "",
    description: editing?.description || "",
    descriptionEn: editing?.descriptionEn || "",
    type: editing?.type || "PHOTO",
    category: editing?.category || defaultCategory,
    src: editing?.src || "",
    thumbnail: editing?.thumbnail || "",
    location: editing?.location || "",
    locationEn: editing?.locationEn || "",
    date: editing?.date
      ? new Date(editing.date).toISOString().slice(0, 10)
      : today,
    isPublished: editing?.isPublished ?? true,
    // Prefer the item's existing album; fall back to the active album
    // filter (if the user opened "Add" from inside an album view).
    albumId: editing?.albumId || defaultAlbumId || "",
  });

  const [srcMode, setSrcMode] = useState<"upload" | "url">("url");
  const [thumbMode, setThumbMode] = useState<"upload" | "url">("url");
  const [addCatOpen, setAddCatOpen] = useState(false);

  const setField = <K extends keyof MediaFormPayload>(
    key: K,
    value: MediaFormPayload[K]
  ) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // STRICT REQUIRED FIELDS: bilingual completeness — every content
    // field must exist in Arabic AND English (English visitors see the
    // En fields on the public site), plus the media source itself.
    const missing: string[] = [];
    if (!formData.title.trim()) missing.push(t.media.fields.title);
    if (!formData.titleEn.trim()) missing.push(t.media.fields.titleEn);
    if (!formData.description.trim())
      missing.push(t.media.fields.description);
    if (!formData.descriptionEn.trim())
      missing.push(t.media.fields.descriptionEn);
    if (!formData.location.trim()) missing.push(t.media.fields.location);
    if (!formData.locationEn.trim())
      missing.push(t.media.fields.locationEn);
    if (!formData.src.trim()) missing.push(t.media.fields.source);
    if (missing.length > 0) {
      toast.error(
        `${t.common.missingFields}: ${missing.join(" • ")}`,
        { description: t.common.requiredFields }
      );
      return;
    }
    onSubmit({
      ...formData,
      title: formData.title.trim(),
      titleEn: formData.titleEn.trim(),
      description: formData.description.trim(),
      descriptionEn: formData.descriptionEn.trim(),
      src: formData.src.trim(),
      thumbnail: formData.thumbnail.trim(),
      location: formData.location.trim(),
      locationEn: formData.locationEn.trim(),
    });
  };

  const isVideo = formData.type === "VIDEO";
  const uploadLabel = isVideo ? t.media.uploadVideo : t.media.uploadImage;
  const uploadAccept = isVideo ? "video/*" : "image/*";
  const uploadCategory = isVideo ? "video" : "image";
  const uploadMaxSize = isVideo
    ? 250 * 1024 * 1024 // 250 MB — matches the server limit (/api/admin/upload, Task 5-b)
    : 10 * 1024 * 1024; // 10 MB — matches the server limit (/api/admin/upload)
  const enLabel = locale === "ar" ? "الإنجليزية" : "English";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? t.media.edit : t.media.add}
      size="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Title (Arabic) */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.media.fields.title} <span className="text-coral-500">*</span>
          </label>
          <input
            type="text"
            value={formData.title}
            onChange={(e) => setField("title", e.target.value)}
            placeholder={t.media.fields.title}
            className="form-input !py-2.5 !text-sm"
            maxLength={200}
            dir="auto"
          />
        </div>

        {/* Title (English) — REQUIRED (bilingual completeness) */}
        <div>
          <label className="flex items-center justify-between text-xs font-semibold text-ink-soft mb-1.5">
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-1 h-3 rounded-full bg-brand-300" />
              {t.media.fields.titleEn} <span className="text-coral-500">*</span>
            </span>
            <span className="text-[10px] text-ink-soft/70 font-normal">
              {enLabel}
            </span>
          </label>
          <input
            type="text"
            required
            value={formData.titleEn}
            onChange={(e) => setField("titleEn", e.target.value)}
            placeholder={t.media.fields.titleEn}
            className="form-input !py-2.5 !text-sm"
            maxLength={200}
            dir="ltr"
          />
        </div>

        {/* Subtle separator between AR + EN field groups */}
        <div className="border-t border-dashed border-brand-100 -mx-1" />

        {/* Description (Arabic) — REQUIRED */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.media.fields.description} <span className="text-coral-500">*</span>
          </label>
          <textarea
            required
            value={formData.description}
            onChange={(e) => setField("description", e.target.value)}
            placeholder={t.media.fields.description}
            className="form-input !py-2.5 !text-sm min-h-[80px] resize-y"
            maxLength={1000}
            dir="auto"
          />
        </div>

        {/* Description (English) — REQUIRED */}
        <div>
          <label className="flex items-center justify-between text-xs font-semibold text-ink-soft mb-1.5">
            <span className="flex items-center gap-1.5">
              <span className="inline-block w-1 h-3 rounded-full bg-brand-300" />
              {t.media.fields.descriptionEn}{" "}
              <span className="text-coral-500">*</span>
            </span>
            <span className="text-[10px] text-ink-soft/70 font-normal">
              {enLabel}
            </span>
          </label>
          <textarea
            required
            value={formData.descriptionEn}
            onChange={(e) => setField("descriptionEn", e.target.value)}
            placeholder={t.media.fields.descriptionEn}
            className="form-input !py-2.5 !text-sm min-h-[80px] resize-y"
            maxLength={1000}
            dir="ltr"
          />
        </div>

        {/* Type + Category */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.media.fields.type}
            </label>
            <select
              value={formData.type}
              onChange={(e) => setField("type", e.target.value as MediaType)}
              className="form-input !py-2.5 !text-sm"
            >
              <option value="PHOTO">{t.media.photo}</option>
              <option value="VIDEO">{t.media.video}</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.media.fields.category}
            </label>
            <div className="flex gap-2">
              <select
                value={formData.category}
                onChange={(e) => setField("category", e.target.value)}
                className="form-input !py-2.5 !text-sm flex-1"
              >
                {categories.length === 0 && (
                  <option value="">
                    {locale === "ar"
                      ? "لا توجد فئات — أنشئ واحدة"
                      : "No categories — create one"}
                  </option>
                )}
                {categories.map((c) => (
                  <option key={c.name} value={c.name}>
                    {locale === "ar" ? c.nameAr : c.nameEn} ({c.name})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setAddCatOpen(true)}
                className="flex-shrink-0 w-10 h-10 rounded-xl border-2 border-dashed border-brand-300 text-brand-600 hover:bg-brand-50 transition flex items-center justify-center"
                title={locale === "ar" ? "إضافة فئة جديدة" : "Add new category"}
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            {/* Show selected category preview */}
            {formData.category && (() => {
              const cat = categories.find((c) => c.name === formData.category);
              if (!cat) return null;
              const Icon = resolveIcon(cat.icon);
              return (
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-[10px] text-ink-soft">
                    {locale === "ar" ? "معاينة:" : "Preview:"}
                  </span>
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold"
                    style={{
                      backgroundColor: `${cat.color}1A`,
                      color: cat.color,
                    }}
                  >
                    <Icon className="h-3 w-3" />
                    {locale === "ar" ? cat.nameAr : cat.nameEn}
                  </span>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Album selector — optional */}
        <div>
          <label className="flex items-center justify-between text-xs font-semibold text-ink-soft mb-1.5">
            <span className="flex items-center gap-1.5">
              <Folder className="h-3.5 w-3.5" />
              {locale === "ar" ? "الألبوم" : "Album"}
            </span>
            <span className="text-[10px] text-ink-soft/70 font-normal">
              {t.common.optional}
            </span>
          </label>
          <select
            value={formData.albumId}
            onChange={(e) => setField("albumId", e.target.value)}
            className="form-input !py-2.5 !text-sm"
          >
            <option value="">
              {locale === "ar" ? "— بدون ألبوم —" : "— No album —"}
            </option>
            {albums.map((a) => (
              <option key={a.id} value={a.id}>
                {locale === "ar" ? a.nameAr : a.nameEn} ({a.name}) ·{" "}
                {a.itemCount}
              </option>
            ))}
          </select>
          {formData.albumId && (() => {
            const alb = albums.find((a) => a.id === formData.albumId);
            if (!alb) return null;
            return (
              <div className="mt-2 flex items-center gap-2">
                <span className="text-[10px] text-ink-soft">
                  {locale === "ar" ? "معاينة:" : "Preview:"}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-brand-50 text-brand-700">
                  <Folder className="h-3 w-3" />
                  {locale === "ar" ? alb.nameAr : alb.nameEn}
                </span>
              </div>
            );
          })()}
        </div>

        {/* Source — premium two-card chooser (external link vs upload) */}
        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
            <label className="text-xs font-semibold text-ink-soft">
              {t.media.fields.source} <span className="text-coral-500">*</span>
            </label>
            {formData.src.trim() && <SourceSelectedChip t={t} />}
          </div>

          <SourceModeChooser
            mode={srcMode}
            onChange={setSrcMode}
            label={t.media.fields.source}
            t={t}
          />

          {srcMode === "url" ? (
            <div className="mt-2.5">
              <PremiumUrlInput
                value={formData.src}
                onChange={(v) => setField("src", v)}
                onClear={() => setField("src", "")}
                t={t}
              />
            </div>
          ) : (
            <div className="mt-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-[11px] text-ink-soft flex items-center gap-1.5 min-w-0">
                  <UploadCloud className="h-3.5 w-3.5 text-brand-500 flex-shrink-0" />
                  <span className="truncate">{t.media.uploadFromDevice}</span>
                </p>
                <FormatsHintChip
                  text={isVideo ? t.media.videoFormatsHint : t.media.imageFormatsHint}
                />
              </div>
              <UploadManager
                category={uploadCategory}
                accept={uploadAccept}
                maxSize={uploadMaxSize}
                title={uploadLabel}
                onCompleted={(item) => {
                  if (item.result) setField("src", item.result);
                }}
                multiple={false}
              />
              {formData.src && (
                <SelectedSourceCard
                  src={formData.src}
                  isVideo={isVideo}
                  onRemove={() => setField("src", "")}
                  t={t}
                />
              )}
            </div>
          )}
        </div>

        {/* Thumbnail (video only) — premium two-card chooser */}
        {isVideo && (
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
              <label className="text-xs font-semibold text-ink-soft">
                {t.media.fields.thumbnail}
              </label>
              {formData.thumbnail.trim() && <SourceSelectedChip t={t} />}
            </div>

            <SourceModeChooser
              mode={thumbMode}
              onChange={setThumbMode}
              label={t.media.fields.thumbnail}
              t={t}
            />

            {thumbMode === "url" ? (
              <div className="mt-2.5">
                <PremiumUrlInput
                  value={formData.thumbnail}
                  onChange={(v) => setField("thumbnail", v)}
                  onClear={() => setField("thumbnail", "")}
                  t={t}
                />
              </div>
            ) : (
              <div className="mt-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className="text-[11px] text-ink-soft flex items-center gap-1.5 min-w-0">
                    <UploadCloud className="h-3.5 w-3.5 text-brand-500 flex-shrink-0" />
                    <span className="truncate">{t.media.uploadFromDevice}</span>
                  </p>
                  <FormatsHintChip text={t.media.imageFormatsHint} />
                </div>
                <UploadManager
                  category="image"
                  accept="image/*"
                  maxSize={10 * 1024 * 1024} // 10 MB — matches server limit
                  title={t.media.uploadImage}
                  onCompleted={(item) => {
                    if (item.result) setField("thumbnail", item.result);
                  }}
                  multiple={false}
                />
                {formData.thumbnail && (
                  <SelectedSourceCard
                    src={formData.thumbnail}
                    isVideo={false}
                    onRemove={() => setField("thumbnail", "")}
                    t={t}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* Location + Date (Arabic location + REQUIRED English location) */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.media.fields.location} <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              required
              value={formData.location}
              onChange={(e) => setField("location", e.target.value)}
              placeholder={t.media.fields.location}
              className="form-input !py-2.5 !text-sm"
              maxLength={200}
              dir="auto"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-soft mb-1.5">
              {t.media.fields.locationEn} <span className="text-coral-500">*</span>
            </label>
            <input
              type="text"
              required
              value={formData.locationEn}
              onChange={(e) => setField("locationEn", e.target.value)}
              placeholder={t.media.fields.locationEn}
              className="form-input !py-2.5 !text-sm"
              maxLength={200}
              dir="ltr"
            />
          </div>
        </div>

        {/* Date — REQUIRED (defaults to today) */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {t.media.fields.date} <span className="text-coral-500">*</span>
          </label>
          <input
            type="date"
            required
            value={formData.date}
            onChange={(e) => setField("date", e.target.value)}
            className="form-input !py-2.5 !text-sm"
          />
        </div>

        {/* Published checkbox */}
        <label className="flex items-center gap-3 p-3 bg-cream rounded-xl cursor-pointer hover:bg-cream-dark transition">
          <input
            type="checkbox"
            checked={formData.isPublished}
            onChange={(e) => setField("isPublished", e.target.checked)}
            className="w-5 h-5 rounded accent-brand-500"
          />
          <div className="flex-1">
            <div className="text-sm font-semibold text-ink">
              {t.media.fields.isPublished}
            </div>
            <div className="text-xs text-ink-soft">
              {locale === "ar"
                ? "عند التفعيل، ستظهر الوسيلة في الموقع للزوار"
                : "When enabled, this media will be visible on the website"}
            </div>
          </div>
        </label>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-brand-100">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary !py-2.5 !px-5 !text-sm"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.common.loading}
              </>
            ) : editing ? (
              t.common.save
            ) : (
              t.common.add
            )}
          </button>
        </div>
      </form>

      {/* Inline "Add new category" popover */}
      {addCatOpen && (
        <AddCategoryModal
          open={addCatOpen}
          onClose={() => setAddCatOpen(false)}
          t={t}
          locale={locale}
          onCreated={(newCat) => {
            // Refresh the categories list, then select the newly created one
            onCategoriesChanged();
            setField("category", newCat);
            setAddCatOpen(false);
            toast.success(
              locale === "ar"
                ? "تم إنشاء الفئة بنجاح"
                : "Category created successfully"
            );
          }}
        />
      )}
    </Modal>
  );
}

// ============================================================
// Batch Upload Modal — uploads up to 7 images at once
// and auto-creates one MediaItem per file (default title = filename)
function BatchUploadModal({
  open,
  onClose,
  onComplete,
  t,
  locale,
  categories,
  albums,
  defaultAlbumId,
}: {
  open: boolean;
  onClose: () => void;
  onComplete: (created: number, total: number) => void;
  t: AdminDictionary;
  locale: "ar" | "en";
  categories: MediaCategory[];
  albums: MediaAlbum[];
  defaultAlbumId: string;
}) {
  const items = useUploadStore((s) => s.items);
  // Track creation status per upload-item id. Updated only inside
  // the runCreate async function (an event handler) — never inside
  // an effect body, so the set-state-in-effect rule never fires.
  const [statusMap, setStatusMap] = useState<Record<string, BatchItem["status"]>>({});
  const [errorMap, setErrorMap] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  // Selected album for the batch (defaults to the active album filter
  // when the modal was opened). "" = no album.
  const [batchAlbumId, setBatchAlbumId] = useState<string>(defaultAlbumId || "");

  // Derive the "ready to create" list directly from the upload store
  // (pure derived state — no sync useEffect needed, no setState-in-effect).
  const readyItems = items
    .filter((it) => it.status === "completed" && it.result)
    .slice(0, MAX_BATCH_FILES);
  const totalReady = readyItems.length;
  const canCreate = !running && totalReady > 0;

  // Default category for batch uploads — first available category.
  const batchCategory = categories[0]?.name || "RELIEF";

  const runCreate = async () => {
    if (readyItems.length === 0) return;
    setRunning(true);
    let created = 0;
    const total = readyItems.length;
    for (const it of readyItems) {
      setStatusMap((prev) => ({ ...prev, [it.id]: "creating" }));
      const res = await apiCall("/api/admin/media", "POST", {
        // UNTITLED by design: uploaded file names must never leak to the
        // public gallery (premium presentation). The admin curates real
        // bilingual captions afterwards via the edit modal.
        title: "",
        type: "PHOTO",
        category: batchCategory,
        src: it.result || "",
        isPublished: true,
        albumId: batchAlbumId || undefined,
      });
      if (res.success) {
        created++;
        setStatusMap((prev) => ({ ...prev, [it.id]: "done" }));
      } else {
        setErrorMap((prev) => ({
          ...prev,
          [it.id]:
            res.error || (locale === "ar" ? "فشل الإنشاء" : "Create failed"),
        }));
        setStatusMap((prev) => ({ ...prev, [it.id]: "failed" }));
      }
    }
    setRunning(false);
    onComplete(created, total);
  };

  const handleClose = () => {
    if (running) return;
    setStatusMap({});
    setErrorMap({});
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={t.media.batchUpload}
      size="lg"
    >
      <div className="space-y-4">
        {/* Hint */}
        <div className="p-3 bg-brand-50/60 border border-brand-100 rounded-xl text-xs text-ink-soft leading-relaxed">
          <p className="font-semibold text-brand-700 mb-1">
            {locale === "ar" ? "ملاحظة:" : "Note:"}
          </p>
          {t.media.batchUploadHint}
        </div>

        {/* Upload zone (multiple files) */}
        <UploadManager
          category="image"
          accept="image/*"
          maxSize={10 * 1024 * 1024} // 10 MB — matches server limit
          title={
            locale === "ar"
              ? `رفع حتى ${MAX_BATCH_FILES} صور`
              : `Upload up to ${MAX_BATCH_FILES} images`
          }
          multiple
        />

        {/* Album selector — applied to every item in this batch */}
        <div>
          <label className="flex items-center justify-between text-xs font-semibold text-ink-soft mb-1.5">
            <span className="flex items-center gap-1.5">
              <Folder className="h-3.5 w-3.5" />
              {locale === "ar" ? "الألبوم" : "Album"}
            </span>
            <span className="text-[10px] text-ink-soft/70 font-normal">
              {t.common.optional}
            </span>
          </label>
          <select
            value={batchAlbumId}
            onChange={(e) => setBatchAlbumId(e.target.value)}
            className="form-input !py-2.5 !text-sm"
          >
            <option value="">
              {locale === "ar" ? "— بدون ألبوم —" : "— No album —"}
            </option>
            {albums.map((a) => (
              <option key={a.id} value={a.id}>
                {locale === "ar" ? a.nameAr : a.nameEn} · {a.itemCount}
              </option>
            ))}
          </select>
        </div>

        {/* Cap enforcement notice */}
        {totalReady > MAX_BATCH_FILES && (
          <div className="p-2.5 bg-coral-400/10 border border-coral-400/30 rounded-lg text-xs text-coral-600 font-semibold">
            {locale === "ar"
              ? `سيتم إنشاء أول ${MAX_BATCH_FILES} ملفات فقط.`
              : `Only the first ${MAX_BATCH_FILES} files will be created.`}
          </div>
        )}

        {/* Queue preview */}
        {readyItems.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-ink-soft">
              {locale === "ar"
                ? `الملفات الجاهزة (${readyItems.length}):`
                : `Ready files (${readyItems.length}):`}
            </h4>
            {readyItems.map((it, idx) => {
              const st = statusMap[it.id] || "pending";
              const err = errorMap[it.id];
              return (
                <div
                  key={it.id}
                  className="flex items-center justify-between gap-2 p-2.5 bg-cream rounded-lg"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold text-ink-soft w-6 flex-shrink-0">
                      {idx + 1}.
                    </span>
                    <span
                      className="text-sm text-ink truncate"
                      dir="ltr"
                      title={it.filename}
                    >
                      {it.filename}
                    </span>
                    <span className="text-[10px] text-ink-soft truncate">
                      → {locale === "ar" ? "بدون عنوان (أضفه لاحقاً)" : "untitled (caption later)"}
                    </span>
                  </div>
                  <div className="flex-shrink-0">
                    {st === "pending" && (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-gray-100 text-gray-600 font-bold">
                        {locale === "ar" ? "بانتظار" : "Pending"}
                      </span>
                    )}
                    {st === "creating" && (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 font-bold flex items-center gap-1">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        {locale === "ar" ? "إنشاء..." : "Creating..."}
                      </span>
                    )}
                    {st === "done" && (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-green-100 text-green-700 font-bold flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3" />
                        {locale === "ar" ? "تم" : "Done"}
                      </span>
                    )}
                    {st === "failed" && (
                      <span
                        className="text-[10px] px-2 py-0.5 rounded-md bg-red-100 text-red-700 font-bold"
                        title={err}
                      >
                        {locale === "ar" ? "فشل" : "Failed"}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-brand-100">
          <p className="text-xs text-ink-soft">
            {totalReady > 0
              ? locale === "ar"
                ? `${totalReady} ملف جاهز للإنشاء`
                : `${totalReady} file(s) ready to create`
              : locale === "ar"
                ? "ارفع الملفات أولاً"
                : "Upload files first"}
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={handleClose}
              disabled={running}
              className="btn-secondary !py-2.5 !px-5 !text-sm disabled:opacity-50"
            >
              {t.common.cancel}
            </button>
            <button
              onClick={runCreate}
              disabled={!canCreate}
              className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-60"
            >
              {running ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t.common.loading}
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  {locale === "ar"
                    ? `إنشاء ${totalReady} وسيلة`
                    : `Create ${totalReady} items`}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ============================================================
// Add Category Modal — inline form for creating a new category
// ============================================================

function AddCategoryModal({
  open,
  onClose,
  t,
  locale,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  t: AdminDictionary;
  locale: "ar" | "en";
  onCreated: (newCatName: string) => void;
}) {
  const { requirePin } = usePinGuard();
  const [submitting, setSubmitting] = useState(false);

  // Lazy-init form state — no useEffect sync
  const [name, setName] = useState("");
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [color, setColor] = useState("#1E6B5C");
  const [icon, setIcon] = useState<string>("Tag");

  // Auto-derive the uppercase key from the English name (sanitized).
  // Users can override by typing directly in the key field.
  const derivedKey = useMemo(() => {
    const base = (nameEn || nameAr)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    return base;
  }, [nameEn, nameAr]);

  // Keep `name` synced to derivedKey unless the user manually edits it.
  const [nameTouched, setNameTouched] = useState(false);
  const effectiveName = nameTouched ? name : derivedKey;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveName || !nameAr.trim() || !nameEn.trim()) {
      toast.error(t.common.required);
      return;
    }
    requirePin(async () => {
      setSubmitting(true);
      const res = await apiCall("/api/admin/media-categories", "POST", {
        name: effectiveName,
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim(),
        color,
        icon,
        sortOrder: 99,
        isActive: true,
      });
      setSubmitting(false);
      if (res.success) {
        onCreated(effectiveName);
        // Reset
        setName("");
        setNameAr("");
        setNameEn("");
        setColor("#1E6B5C");
        setIcon("Tag");
        setNameTouched(false);
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={locale === "ar" ? "إضافة فئة جديدة" : "Add New Category"}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Name (English) — auto-derives the uppercase key */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {locale === "ar" ? "الاسم بالإنجليزية" : "English Name"}{" "}
            <span className="text-coral-500">*</span>
          </label>
          <input
            type="text"
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            placeholder="e.g. Events, Campaigns"
            className="form-input !py-2.5 !text-sm"
            maxLength={80}
            dir="ltr"
          />
        </div>

        {/* Arabic name */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {locale === "ar" ? "الاسم بالعربية" : "Arabic Name"}{" "}
            <span className="text-coral-500">*</span>
          </label>
          <input
            type="text"
            value={nameAr}
            onChange={(e) => setNameAr(e.target.value)}
            placeholder="مثال: فعاليات"
            className="form-input !py-2.5 !text-sm"
            maxLength={80}
            dir="rtl"
          />
        </div>

        {/* Key (auto-derived, editable) */}
        <div>
          <label className="block text-xs font-semibold text-ink-soft mb-1.5">
            {locale === "ar" ? "المفتاح (تلقائي)" : "Key (auto)"}
          </label>
          <input
            type="text"
            value={effectiveName}
            onChange={(e) => {
              setName(e.target.value);
              setNameTouched(true);
            }}
            placeholder="EVENTS"
            className="form-input !py-2.5 !text-sm font-mono"
            dir="ltr"
            maxLength={50}
          />
          <p className="text-[10px] text-ink-soft mt-1">
            {locale === "ar"
              ? "حروف كبيرة وأرقام وشرطة سفلية فقط"
              : "Uppercase letters, digits, and underscore only"}
          </p>
        </div>

        {/* Color picker */}
        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft mb-1.5">
            <Palette className="h-3.5 w-3.5" />
            {locale === "ar" ? "اللون" : "Color"}
          </label>
          <div className="flex items-center gap-3">
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-12 h-12 rounded-lg border border-brand-100 cursor-pointer"
              aria-label={locale === "ar" ? "اختر اللون" : "Pick color"}
            />
            <input
              type="text"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="form-input !py-2.5 !text-sm font-mono flex-1"
              dir="ltr"
              maxLength={7}
            />
            {/* Preset swatches */}
            <div className="flex items-center gap-1.5">
              {[
                "#1E6B5C",
                "#2D8B6E",
                "#E89947",
                "#D45D3E",
                "#2563EB",
                "#7C3AED",
                "#DC2626",
                "#059669",
              ].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={cn(
                    "w-6 h-6 rounded-full border-2 transition",
                    color.toLowerCase() === c.toLowerCase()
                      ? "border-ink scale-110"
                      : "border-white shadow-sm"
                  )}
                  style={{ backgroundColor: c }}
                  aria-label={c}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Icon picker */}
        <div>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft mb-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            {locale === "ar" ? "الأيقونة" : "Icon"}
          </label>
          <div className="grid grid-cols-8 sm:grid-cols-10 gap-1.5 max-h-44 overflow-y-auto admin-scrollbar p-2 bg-cream/40 rounded-xl border border-brand-50">
            {ICON_OPTIONS.map((iconName) => {
              const Icon = resolveIcon(iconName);
              const selected = icon === iconName;
              return (
                <button
                  key={iconName}
                  type="button"
                  onClick={() => setIcon(iconName)}
                  className={cn(
                    "aspect-square rounded-lg flex items-center justify-center transition",
                    selected
                      ? "bg-brand-500 text-white shadow-md"
                      : "bg-white text-ink-soft hover:bg-brand-50 hover:text-brand-600"
                  )}
                  title={iconName}
                  aria-label={iconName}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Preview */}
        <div className="p-4 bg-cream/60 rounded-xl border border-brand-100">
          <p className="text-[10px] font-semibold text-ink-soft mb-2">
            {locale === "ar" ? "معاينة:" : "Preview:"}
          </p>
          <div className="flex items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold"
              style={{
                backgroundColor: `${color}1A`,
                color,
              }}
            >
              <DynamicIcon name={icon} className="h-4 w-4" />
              {nameAr || nameEn || (locale === "ar" ? "اسم الفئة" : "Category Name")}
            </span>
            <span className="text-[10px] text-ink-soft font-mono" dir="ltr">
              {effectiveName || "KEY"}
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-brand-100">
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary !py-2.5 !px-5 !text-sm"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t.common.loading}
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                {t.common.add}
              </>
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ============================================================
// Categories Manager Modal — list, edit, delete categories
// ============================================================

function CategoriesModal({
  open,
  onClose,
  t,
  locale,
  categories,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  t: AdminDictionary;
  locale: "ar" | "en";
  categories: MediaCategory[];
  onChanged: () => void;
}) {
  const { requirePin } = usePinGuard();
  const [addOpen, setAddOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaCategory | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleDelete = (cat: MediaCategory) => {
    if (cat.isDefault) {
      toast.error(
        locale === "ar"
          ? "لا يمكن حذف الفئات الافتراضية"
          : "Default categories cannot be deleted"
      );
      return;
    }
    setDeleteTarget(cat);
  };

  // Run the destructive flow (PIN + DELETE) for the category currently
  // staged in `deleteTarget`. Called by ConfirmDialog.onConfirm.
  const runDelete = async () => {
    const cat = deleteTarget;
    if (!cat) return;
    requirePin(async () => {
      setDeleting(true);
      setDeletingId(cat.id);
      const res = await apiCall(`/api/admin/media-categories/${cat.id}`, "DELETE");
      setDeletingId(null);
      setDeleting(false);
      if (res.success) {
        premiumToast.deleted(t.common.deleteSuccess);
        setDeleteTarget(null);
        onChanged();
      } else {
        premiumToast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={locale === "ar" ? "إدارة الفئات" : "Manage Categories"}
      size="lg"
    >
      <div className="space-y-4">
        {/* Header bar */}
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-ink-soft">
            {locale === "ar"
              ? `${categories.length} فئة`
              : `${categories.length} categories`}
          </p>
          <button
            onClick={() => setAddOpen(true)}
            className="btn-primary !py-2 !px-3 !text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            {locale === "ar" ? "إضافة فئة" : "Add Category"}
          </button>
        </div>

        {/* List */}
        <div className="space-y-2">
          {categories.length === 0 && (
            <div className="text-center py-10 text-sm text-ink-soft">
              {locale === "ar"
                ? "لا توجد فئات بعد. أنشئ أول فئة."
                : "No categories yet. Create your first one."}
            </div>
          )}
          {categories.map((cat) => {
            const Icon = resolveIcon(cat.icon);
            const isEditing = editingId === cat.id;
            const isDeleting = deletingId === cat.id;
            return (
              <div
                key={cat.id}
                className="flex items-center gap-3 p-3 bg-white rounded-xl border border-brand-50 hover:border-brand-200 transition"
              >
                {/* Color dot / icon */}
                <div
                  className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{
                    backgroundColor: `${cat.color}1A`,
                    color: cat.color,
                  }}
                >
                  <Icon className="h-5 w-5" />
                </div>

                {/* Name + key */}
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm text-ink flex items-center gap-1.5">
                    {locale === "ar" ? cat.nameAr : cat.nameEn}
                    {cat.isDefault && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] bg-gold-100 text-gold-700 font-bold">
                        {locale === "ar" ? "افتراضي" : "Default"}
                      </span>
                    )}
                    {!cat.isActive && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] bg-cream-dark text-ink-soft font-bold">
                        {locale === "ar" ? "مخفي" : "Hidden"}
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-ink-soft font-mono" dir="ltr">
                    {cat.name} • {cat.color} • {cat.icon}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => setEditingId(isEditing ? null : cat.id)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition"
                    title={t.common.edit}
                    aria-label={t.common.edit}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(cat)}
                    disabled={cat.isDefault || isDeleting}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition disabled:opacity-30 disabled:cursor-not-allowed"
                    title={
                      cat.isDefault
                        ? locale === "ar"
                          ? "الفئات الافتراضية لا تُحذف"
                          : "Default categories cannot be deleted"
                        : t.common.delete
                    }
                    aria-label={t.common.delete}
                  >
                    {isDeleting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {/* Inline editor */}
                {isEditing && (
                  <div className="col-span-full mt-2 p-3 bg-cream/60 rounded-lg border border-brand-100">
                    <EditCategoryForm
                      category={cat}
                      t={t}
                      locale={locale}
                      onCancel={() => setEditingId(null)}
                      onSaved={() => {
                        setEditingId(null);
                        onChanged();
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Hint */}
        <div className="p-3 bg-brand-50/40 border border-brand-100 rounded-xl text-xs text-ink-soft leading-relaxed">
          {locale === "ar"
            ? "يمكنك تعديل أسماء وألوان وأيقونات الفئات الافتراضية، لكن لا يمكن حذفها. الفئات المخصصة قابلة للحذف إذا لم تُستخدم في أي وسيلة."
            : "You can rename, recolor, or hide default categories, but you cannot delete them. Custom categories can be deleted only if no media items use them."}
        </div>
      </div>

      {/* Inline add category */}
      {addOpen && (
        <AddCategoryModal
          open={addOpen}
          onClose={() => setAddOpen(false)}
          t={t}
          locale={locale}
          onCreated={() => {
            setAddOpen(false);
            onChanged();
            toast.success(
              locale === "ar"
                ? "تم إنشاء الفئة بنجاح"
                : "Category created successfully"
            );
          }}
        />
      )}

      {/* Premium delete confirmation — replaces native confirm() */}
      <ConfirmDialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={runDelete}
        variant="danger"
        icon="trash"
        loading={deleting}
        title={locale === "ar" ? "حذف الفئة" : "Delete Category"}
        description={
          deleteTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من حذف فئة{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.nameAr}&quot;
                  </strong>
                  ؟ لا يمكن التراجع عن هذا الإجراء.
                </>
              ) : (
                <>
                  Are you sure you want to delete category{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.nameEn}&quot;
                  </strong>
                  ? This action cannot be undone.
                </>
              )}
            </span>
          ) : null
        }
        confirmLabel={locale === "ar" ? "نعم، حذف" : "Yes, delete"}
        cancelLabel={t.common.cancel}
      />
    </Modal>
  );
}

// ============================================================
// Edit Category Form (inline within the CategoriesModal)
// ============================================================

function EditCategoryForm({
  category,
  t,
  locale,
  onCancel,
  onSaved,
}: {
  category: MediaCategory;
  t: AdminDictionary;
  locale: "ar" | "en";
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { requirePin } = usePinGuard();
  const [nameAr, setNameAr] = useState(category.nameAr);
  const [nameEn, setNameEn] = useState(category.nameEn);
  const [color, setColor] = useState(category.color);
  const [icon, setIcon] = useState(category.icon);
  const [isActive, setIsActive] = useState(category.isActive);
  const [saving, setSaving] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAr.trim() || !nameEn.trim()) {
      toast.error(t.common.required);
      return;
    }
    requirePin(async () => {
      setSaving(true);
      const res = await apiCall(`/api/admin/media-categories/${category.id}`, "PUT", {
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim(),
        color,
        icon,
        isActive,
      });
      setSaving(false);
      if (res.success) {
        toast.success(t.common.saveSuccess);
        onSaved();
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[10px] font-semibold text-ink-soft mb-1">
            {locale === "ar" ? "بالعربية" : "Arabic"}
          </label>
          <input
            type="text"
            value={nameAr}
            onChange={(e) => setNameAr(e.target.value)}
            className="form-input !py-2 !text-sm"
            dir="rtl"
            maxLength={80}
          />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-ink-soft mb-1">
            {locale === "ar" ? "بالإنجليزية" : "English"}
          </label>
          <input
            type="text"
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            className="form-input !py-2 !text-sm"
            dir="ltr"
            maxLength={80}
          />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          className="w-10 h-10 rounded-lg border border-brand-100 cursor-pointer"
          aria-label="Color"
        />
        <div className="flex items-center gap-1 flex-1">
          {[
            "#1E6B5C",
            "#2D8B6E",
            "#E89947",
            "#D45D3E",
            "#2563EB",
            "#7C3AED",
            "#DC2626",
            "#059669",
          ].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              className={cn(
                "w-6 h-6 rounded-full border-2 transition",
                color.toLowerCase() === c.toLowerCase()
                  ? "border-ink scale-110"
                  : "border-white shadow-sm"
              )}
              style={{ backgroundColor: c }}
              aria-label={c}
            />
          ))}
        </div>
        <span
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold"
          style={{ backgroundColor: `${color}1A`, color }}
        >
          <DynamicIcon name={icon} className="h-3.5 w-3.5" />
          {locale === "ar" ? nameAr : nameEn}
        </span>
      </div>

      <div className="grid grid-cols-8 sm:grid-cols-12 gap-1 max-h-32 overflow-y-auto">
        {ICON_OPTIONS.map((iconName) => {
          const Icon = resolveIcon(iconName);
          const selected = icon === iconName;
          return (
            <button
              key={iconName}
              type="button"
              onClick={() => setIcon(iconName)}
              className={cn(
                "aspect-square rounded-md flex items-center justify-center transition",
                selected
                  ? "bg-brand-500 text-white"
                  : "bg-white text-ink-soft hover:bg-brand-50"
              )}
              aria-label={iconName}
            >
              <Icon className="h-3.5 w-3.5" />
            </button>
          );
        })}
      </div>

      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
          className="w-4 h-4 accent-brand-500"
        />
        <span className="text-xs font-medium text-ink">
          {locale === "ar" ? "ظاهر في الموقع" : "Visible on site"}
        </span>
      </label>

      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="btn-secondary !py-2 !px-3 !text-xs"
        >
          {t.common.cancel}
        </button>
        <button
          type="submit"
          disabled={saving}
          className="btn-primary !py-2 !px-3 !text-xs disabled:opacity-60"
        >
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            t.common.save
          )}
        </button>
      </div>
    </form>
  );
}

// ============================================================
// Album Card — premium cover-image card with hover actions
// ============================================================

function AlbumCard({
  album,
  t,
  locale,
  onOpen,
  onEdit,
  onDelete,
}: {
  album: MediaAlbum;
  t: AdminDictionary;
  locale: "ar" | "en";
  onOpen: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  // Only show the CURRENT locale's name on the album cover. The other
  // language's name is intentionally hidden so the card doesn't display
  // both names stacked (a previous UX issue). Both names remain editable
  // in the album create/edit modal.
  const title = locale === "ar" ? album.nameAr : album.nameEn;
  const cover = album.coverImage;
  const isEmpty = album.itemCount === 0;

  return (
    <div className="group bg-white rounded-2xl border border-brand-50 shadow-sm overflow-hidden transition-all hover:shadow-lg hover:-translate-y-1 hover:border-brand-200 flex flex-col">
      {/* Cover */}
      <button
        onClick={onOpen}
        className="relative aspect-[16/10] bg-gradient-to-br from-brand-100 to-cream-dark overflow-hidden block text-left"
        title={locale === "ar" ? "فتح الألبوم" : "Open album"}
      >
        {cover ? (
          <img
            src={cover}
            alt={title}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Folder className="h-14 w-14 text-brand-300 group-hover:text-brand-400 transition" />
          </div>
        )}

        {/* Gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />

        {/* Album count badge */}
        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[10px] font-bold backdrop-blur-md bg-white/90 text-brand-700 flex items-center gap-1">
          <Images className="h-3 w-3" />
          {album.itemCount}
        </span>

        {/* Inactive badge */}
        {!album.isActive && (
          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg text-[10px] font-bold backdrop-blur-md bg-ink/70 text-white">
            {locale === "ar" ? "مخفي" : "Hidden"}
          </span>
        )}

        {/* Title (centered, on the overlay) */}
        <div className="absolute bottom-0 inset-x-0 p-3 text-white">
          <h3 className="font-bold text-base leading-tight line-clamp-2 drop-shadow-sm">
            {title}
          </h3>
        </div>
      </button>

      {/* Body */}
      <div className="p-4 flex-1 flex flex-col gap-2">
        {/* Description */}
        {album.description ? (
          <p className="text-xs text-ink-soft line-clamp-2 leading-relaxed">
            {album.description}
          </p>
        ) : (
          <p className="text-xs text-ink-soft/60 italic line-clamp-1">
            {locale === "ar" ? "لا يوجد وصف" : "No description"}
          </p>
        )}

        {/* Empty state hint */}
        {isEmpty && (
          <div className="text-[11px] text-coral-600 bg-coral-400/10 border border-coral-400/20 rounded-lg px-2 py-1.5 flex items-center gap-1.5">
            <Images className="h-3 w-3 flex-shrink-0" />
            <span>
              {locale === "ar"
                ? "لا توجد وسائط بعد — أضف بعضاً!"
                : "No media in this album yet — add some!"}
            </span>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-between gap-2 mt-auto pt-2">
          <button
            onClick={onOpen}
            className="text-xs font-bold text-brand-700 hover:text-brand-800 transition flex items-center gap-1"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            {locale === "ar" ? "فتح" : "Open"}
          </button>
          <div className="flex items-center gap-1">
            <button
              onClick={onEdit}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition"
              title={t.common.edit}
              aria-label={t.common.edit}
            >
              <Pencil className="h-4 w-4" />
            </button>
            <button
              onClick={onDelete}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition"
              title={t.common.delete}
              aria-label={t.common.delete}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Album Modal — create / edit (bilingual, cover upload)
// ============================================================

function AlbumModal({
  open,
  onClose,
  editing,
  t,
  locale,
  onChanged,
}: {
  open: boolean;
  onClose: () => void;
  editing: MediaAlbum | null;
  t: AdminDictionary;
  locale: "ar" | "en";
  onChanged: () => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [coverMode, setCoverMode] = useState<"upload" | "url">("url");

  // Scroll lock + Escape-to-close (mirrors the premium dialog family).
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose, submitting]);

  // Lazy-init form state — no useEffect sync
  const [name, setName] = useState(editing?.name || "");
  const [nameAr, setNameAr] = useState(editing?.nameAr || "");
  const [nameEn, setNameEn] = useState(editing?.nameEn || "");
  const [description, setDescription] = useState(editing?.description || "");
  const [coverImage, setCoverImage] = useState(editing?.coverImage || "");
  const [sortOrder, setSortOrder] = useState<number>(editing?.sortOrder ?? 99);
  const [isActive, setIsActive] = useState<boolean>(editing?.isActive ?? true);
  const [nameTouched, setNameTouched] = useState(false);

  // Auto-derive the uppercase key from English name (sanitized).
  const derivedKey = useMemo(() => {
    const base = (nameEn || nameAr)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");
    return base;
  }, [nameEn, nameAr]);
  const effectiveName = nameTouched ? name : derivedKey;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // STRICT REQUIRED FIELDS: key + bilingual names + description
    // (the public album cards show the description).
    const missing: string[] = [];
    if (!effectiveName) missing.push(t.common.required);
    if (!nameAr.trim())
      missing.push(locale === "ar" ? "اسم الألبوم بالعربية" : "Album name (Arabic)");
    if (!nameEn.trim())
      missing.push(locale === "ar" ? "اسم الألبوم بالإنجليزية" : "Album name (English)");
    if (!description.trim())
      missing.push(locale === "ar" ? "الوصف" : "Description");
    if (missing.length > 0) {
      toast.error(`${t.common.missingFields}: ${missing.join(" • ")}`, {
        description: t.common.requiredFields,
      });
      return;
    }
    const submit = async () => {
      setSubmitting(true);
      const payload = {
        name: effectiveName,
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim(),
        description: description.trim() || "",
        coverImage: coverImage.trim() || "",
        sortOrder,
        isActive,
      };
      const res = editing
        ? await apiCall(`/api/admin/albums/${editing.id}`, "PUT", payload)
        : await apiCall("/api/admin/albums", "POST", payload);
      setSubmitting(false);
      if (res.success) {
        toast.success(t.common.saveSuccess);
        setName("");
        setNameAr("");
        setNameEn("");
        setDescription("");
        setCoverImage("");
        setSortOrder(99);
        setIsActive(true);
        setNameTouched(false);
        onChanged();
        onClose();
      } else {
        toast.error(res.error || t.common.errorOccurred);
      }
    };
    submit();
  };

  if (!open) return null;

  const isEditing = !!editing;

  return (
    <div
      className="fixed inset-0 z-[150] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? "تعديل الألبوم" : "إنشاء ألبوم"}
      dir={locale === "ar" ? "rtl" : "ltr"}
    >
      {/* Dark overlay with blur */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-md"
        onClick={() => {
          if (!submitting) onClose();
        }}
      />

      {/* Premium card */}
      <div className="relative w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl overflow-hidden shadow-2xl bg-cream">
        {/* Brand gradient header */}
        <div
          className="relative px-6 pt-7 pb-6 text-center flex-shrink-0"
          style={{
            background:
              "linear-gradient(135deg, #0A2A24 0%, #1E6B5C 55%, #2D8B6E 100%)",
            color: "white",
          }}
        >
          {/* soft glow */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 h-24 opacity-30 blur-2xl"
            style={{
              background:
                "linear-gradient(135deg, #0A2A24 0%, #1E6B5C 55%, #2D8B6E 100%)",
            }}
          />

          {/* Cancel button */}
          <button
            type="button"
            onClick={() => {
              if (!submitting) onClose();
            }}
            disabled={submitting}
            aria-label={t.pin.cancel}
            className="absolute top-3 ltr:right-3 rtl:left-3 w-9 h-9 rounded-xl flex items-center justify-center bg-white/10 hover:bg-white/20 text-white transition disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>

          {/* Album icon tile */}
          <div className="relative w-16 h-16 mx-auto mb-3">
            <span
              className="absolute inset-0 rounded-full"
              style={{
                background:
                  "radial-gradient(circle, rgba(232,153,71,0.35) 0%, transparent 70%)",
                animation: "pin-pulse 2s ease-in-out infinite",
              }}
            />
            <div
              className="relative w-16 h-16 rounded-2xl flex items-center justify-center"
              style={{
                background: "linear-gradient(135deg, #E89947, #D97F3A)",
                boxShadow: "0 8px 24px rgba(232,153,71,0.45)",
              }}
            >
              <AlbumIcon className="h-7 w-7 text-white" />
            </div>
          </div>

          <h2 className="text-lg font-bold mb-1">
            {isEditing
              ? locale === "ar" ? "تعديل الألبوم" : "Edit Album"
              : locale === "ar" ? "إنشاء ألبوم جديد" : "Create New Album"}
          </h2>
          <p className="text-xs text-white/75 max-w-sm mx-auto">
            {isEditing
              ? locale === "ar"
                ? "حدّث بيانات الألبوم وغلافه"
                : "Update the album details and cover"
              : locale === "ar"
                ? "نظّم صورك وفيديوهاتك في مجموعة مواضيعية أنيقة"
                : "Organize your photos and videos into an elegant themed collection"}
          </p>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto admin-scrollbar">
          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            {/* Bilingual names — side by side on desktop */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Arabic name */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft mb-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-500" />
                  {locale === "ar" ? "الاسم بالعربية" : "Arabic Name"}{" "}
                  <span className="text-coral-500">*</span>
                </label>
                <input
                  type="text"
                  value={nameAr}
                  onChange={(e) => setNameAr(e.target.value)}
                  placeholder="مثال: عمليات الإغاثة 2024"
                  className="form-input !py-2.5 !text-sm"
                  maxLength={120}
                  dir="rtl"
                  required
                />
              </div>

              {/* English name */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft mb-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-gold-500" />
                  {locale === "ar" ? "الاسم بالإنجليزية" : "English Name"}{" "}
                  <span className="text-coral-500">*</span>
                </label>
                <input
                  type="text"
                  value={nameEn}
                  onChange={(e) => setNameEn(e.target.value)}
                  placeholder="e.g. Relief Operations 2024"
                  className="form-input !py-2.5 !text-sm"
                  maxLength={120}
                  dir="ltr"
                  required
                />
              </div>
            </div>

            {/* Key (auto-derived, editable) */}
            <div className="bg-white/70 rounded-2xl border border-brand-100 p-4">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft mb-1.5">
                <KeyRound className="h-3.5 w-3.5 text-brand-500" />
                {locale === "ar" ? "المفتاح (تلقائي)" : "Key (auto)"}
              </label>
              <input
                type="text"
                value={effectiveName}
                onChange={(e) => {
                  setName(e.target.value);
                  setNameTouched(true);
                }}
                placeholder="RELIEF_OPERATIONS_2024"
                className="form-input !py-2.5 !text-sm font-mono !bg-white"
                dir="ltr"
                maxLength={60}
                disabled={isEditing}
              />
              <p className="text-[10px] text-ink-soft mt-1.5 flex items-center gap-1">
                <Info className="h-3 w-3 flex-shrink-0" />
                {isEditing
                  ? locale === "ar"
                    ? "لا يمكن تغيير المفتاح بعد الإنشاء"
                    : "Key cannot be changed after creation"
                  : locale === "ar"
                    ? "حروف كبيرة وأرقام وشرطة سفلية فقط — يُشتق تلقائياً من الاسم"
                    : "Uppercase letters, digits, and underscore only — derived from the name"}
              </p>
            </div>

            {/* Description — REQUIRED */}
            <div>
              <label className="flex items-center justify-between text-xs font-semibold text-ink-soft mb-1.5">
                <span className="flex items-center gap-1.5">
                  <AlignRight className="h-3.5 w-3.5 text-brand-500" />
                  {locale === "ar" ? "الوصف" : "Description"}{" "}
                  <span className="text-coral-500">*</span>
                </span>
              </label>
              <textarea
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  locale === "ar"
                    ? "وصف موجز لمحتوى الألبوم... يظهر في الموقع تحت اسم الألبوم"
                    : "Short description of the album contents... shown on the site under the album name"
                }
                className="form-input !py-2.5 !text-sm min-h-[80px] resize-y"
                maxLength={500}
                dir="auto"
              />
            </div>

            {/* Cover image — premium two-card chooser + LIVE dual preview */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft">
                  <ImageIcon className="h-3.5 w-3.5 text-brand-500" />
                  {locale === "ar" ? "صورة الغلاف" : "Cover Image"}{" "}
                  <span className="text-[10px] text-ink-soft/70 font-normal">
                    ({t.common.optional})
                  </span>
                </label>
                {coverImage.trim() && <SourceSelectedChip t={t} />}
              </div>

              <SourceModeChooser
                mode={coverMode}
                onChange={setCoverMode}
                label={locale === "ar" ? "صورة الغلاف" : "Cover Image"}
                t={t}
              />

              {coverMode === "url" ? (
                <div className="mt-2.5">
                  <PremiumUrlInput
                    value={coverImage}
                    onChange={setCoverImage}
                    onClear={() => setCoverImage("")}
                    t={t}
                  />
                </div>
              ) : (
                <div className="mt-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <p className="text-[11px] text-ink-soft flex items-center gap-1.5 min-w-0">
                      <UploadCloud className="h-3.5 w-3.5 text-brand-500 flex-shrink-0" />
                      <span className="truncate">{t.media.uploadFromDevice}</span>
                    </p>
                    <FormatsHintChip text={t.media.imageFormatsHint} />
                  </div>
                  <UploadManager
                    category="image"
                    accept="image/*"
                    maxSize={10 * 1024 * 1024} // 10 MB — matches server limit
                    title={locale === "ar" ? "رفع صورة الغلاف" : "Upload cover image"}
                    onCompleted={(item) => {
                      if (item.result) setCoverImage(item.result);
                    }}
                    multiple={false}
                  />
                  {coverImage && (
                    <SelectedSourceCard
                      src={coverImage}
                      isVideo={false}
                      onRemove={() => setCoverImage("")}
                      t={t}
                    />
                  )}
                </div>
              )}

              {/* LIVE cover preview — gallery card + tight crop (updates as you type) */}
              <CoverLivePreview
                coverImage={coverImage}
                nameAr={nameAr}
                nameEn={nameEn}
                locale={locale}
                t={t}
              />
            </div>

            {/* Sort + active */}
            <div className="grid grid-cols-2 gap-4 bg-white/70 rounded-2xl border border-brand-100 p-4">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft mb-1.5">
                  <ListOrdered className="h-3.5 w-3.5 text-brand-500" />
                  {locale === "ar" ? "ترتيب العرض" : "Sort Order"}
                </label>
                <input
                  type="number"
                  value={sortOrder}
                  onChange={(e) => setSortOrder(parseInt(e.target.value || "0", 10))}
                  min={0}
                  max={9999}
                  className="form-input !py-2.5 !text-sm !bg-white"
                  dir="ltr"
                />
              </div>
              <div className="flex items-center">
                <label className="flex items-center gap-2 cursor-pointer pb-1 select-none">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="w-4 h-4 accent-brand-500"
                  />
                  <span className="text-xs font-semibold text-ink">
                    {locale === "ar" ? "ظاهر في الموقع" : "Visible on site"}
                  </span>
                </label>
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-brand-100">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="btn-secondary !py-2.5 !px-5 !text-sm disabled:opacity-60"
              >
                {t.common.cancel}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="btn-primary !py-2.5 !px-5 !text-sm disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t.common.loading}
                  </>
                ) : isEditing ? (
                  t.common.save
                ) : (
                  <>
                    <Plus className="h-4 w-4" />
                    {locale === "ar" ? "إنشاء الألبوم" : "Create Album"}
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Animations (shared keyframes with the PIN dialog) */}
        <style>{`
          @keyframes pin-pulse {
            0%, 100% { transform: scale(1); opacity: 0.6; }
            50% { transform: scale(1.25); opacity: 0.2; }
          }
        `}</style>
      </div>
    </div>
  );
}
