"use client";

import { useState, useMemo, useRef } from "react";
import { useFetch, apiCall } from "@/lib/admin/use-fetch";
import { usePermissions } from "@/lib/admin/use-permissions";
import { Modal } from "@/components/admin/modal";
import { LoadingState, ErrorState, EmptyState } from "@/components/admin/states";
import { UploadManager } from "@/components/admin/upload-manager";
import { useUploadStore } from "@/lib/admin/upload-store";
import { useAdminLanguage } from "@/lib/admin/admin-language-provider";
import { usePinGuard } from "@/components/admin/pin-dialog";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { StatCard } from "@/components/shared/stat-card";
import { premiumToast } from "@/lib/admin/toast";
import { toast } from "sonner";
import {
  Plus,
  FileText,
  Pencil,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  Calendar,
  Clock,
  User,
  Hash,
  Search,
  Newspaper,
  // Premium editor icons (Task 2-b)
  Lock,
  Feather,
  ImagePlus,
  Link2,
  Timer,
  Type,
  Languages,
  AlignRight,
  AlignLeft,
  Sparkles,
  X,
  Tag,
  UploadCloud,
  Save,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getAdminName, getAdminTitle } from "@/lib/admin/admin-language-provider";

// ============================================================
// Blog Management — Premium UI (bilingual via useAdminLanguage)
// Task 2-b: premium integrated editor + AUTO-AUTHOR policy.
// The author is determined automatically from the logged-in
// admin (server-enforced); there is NO author selection UI.
// ============================================================

interface BlogAuthor {
  id: string;
  nameAr: string;
  nameEn: string;
  title?: string | null;
  titleEn?: string | null;
  photo: string | null;
  gender: string;
}

interface AdminMeResponse {
  admin: {
    id: string;
    nameAr: string;
    nameEn: string;
    title?: string | null;
    titleEn?: string | null;
    photo?: string | null;
    gender?: string;
  } | null;
}

interface BlogPost {
  id: string;
  titleAr: string;
  titleEn: string;
  excerptAr: string | null;
  excerptEn: string | null;
  contentAr: string;
  contentEn: string;
  coverImage: string | null;
  tags: string | null;
  slug: string;
  isPublished: boolean;
  isDeleted: boolean;
  views: number;
  authorId: string | null;
  author: BlogAuthor | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface BlogListResponse {
  items: BlogPost[];
  total: number;
  page: number;
  totalPages: number;
  // True GLOBAL stats computed server-side (not page-local).
  stats?: { total: number; published: number; drafts: number; views: number };
}

// Precise date + time ("high precision" timestamp display) — the
// admin blog card shows the exact publish/create moment, not just a date.
function formatPreciseDateTime(
  date: Date,
  locale: "ar" | "en",
): string {
  try {
    return date.toLocaleString(locale === "ar" ? "ar-EG" : "en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return "—";
  }
}

// Full ISO-style precision for tooltips
function formatFullTimestamp(date: Date, locale: "ar" | "en"): string {
  try {
    return date.toLocaleString(locale === "ar" ? "ar-EG" : "en-US", {
      dateStyle: "full",
      timeStyle: "medium",
    });
  } catch {
    return "—";
  }
}

// Premium pluralization for the posts count in the header
function postsCountLabel(count: number, locale: "ar" | "en"): string {
  if (locale === "en") {
    return `${count.toLocaleString("en-US")} ${count === 1 ? "post" : "posts"}`;
  }
  if (count === 0) return "لا توجد مقالات";
  if (count === 1) return "مقال واحد";
  if (count === 2) return "مقالان";
  if (count <= 10) return `${count.toLocaleString("ar-EG")} مقالات`;
  return `${count.toLocaleString("ar-EG")} مقالاً`;
}

// Premium views pluralization for the cover chip
function viewsCountLabel(count: number, locale: "ar" | "en"): string {
  const formatted = count.toLocaleString(locale === "ar" ? "ar-EG" : "en-US");
  if (locale === "en") return `${formatted} ${count === 1 ? "view" : "views"}`;
  if (count === 1) return "مشاهدة واحدة";
  if (count === 2) return "مشاهدتان";
  return `${formatted} ${count <= 10 ? "مشاهدات" : "مشاهدة"}`;
}

function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^\w\u0600-\u06FF\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 300);
}

// ---- Writing stats helpers (live word count + reading time) ----

function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

// 200 words-per-minute reading pace (industry standard estimate)
function readingMinutes(words: number): number {
  if (words === 0) return 0;
  return Math.max(1, Math.round(words / 200));
}

// Split a legacy comma-separated tags string into chips
function splitTags(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function BlogPage() {
  const { t, locale } = useAdminLanguage();
  const clearUploads = useUploadStore((s) => s.clearCompleted);
  const { requirePin } = usePinGuard();

  const [tick, setTick] = useState(0);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "published" | "drafts">("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BlogPost | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionId, setActionId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BlogPost | null>(null);
  const [deleting, setDeleting] = useState(false);
  // How many posts to request (grows via the Load More button).
  const [visibleCount, setVisibleCount] = useState(50);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const queryParams = useMemo(() => {
    const params = new URLSearchParams();
    if (filter === "published") params.set("isPublished", "true");
    if (filter === "drafts") params.set("isPublished", "false");
    if (debouncedSearch) params.set("search", debouncedSearch);
    // PAGINATION FIX: previously a hard limit=50 with no way to load
    // more — posts beyond 50 were unreachable in the panel.
    params.set("limit", String(visibleCount));
    params.set("_", String(tick));
    return params.toString();
  }, [filter, debouncedSearch, tick, visibleCount]);

  const { data, loading, error, refetch } = useFetch<BlogListResponse>(
    `/api/admin/blog?${queryParams}`,
  );

  // Currently-authenticated admin — the AUTO author for new posts.
  // The server enforces this regardless (POST ignores client authorId),
  // this fetch only feeds the locked "author card" in the editor.
  // /ME DEDUPE: served from the single-flight cache (use-permissions)
  // instead of a dedicated network request per page view.
  const { data: meData } = usePermissions();

  const posts = data?.items || [];

  // STATS FIX: use the server-computed GLOBAL stats when available;
  // the previous client-side aggregation only saw the loaded window,
  // so the cards contradicted the header total once posts > 50.
  const stats = useMemo(() => {
    if (data?.stats) {
      return {
        total: data.stats.total,
        published: data.stats.published,
        drafts: data.stats.drafts,
        totalViews: data.stats.views,
      };
    }
    const total = posts.length;
    const published = posts.filter((p) => p.isPublished).length;
    const drafts = posts.filter((p) => !p.isPublished).length;
    const totalViews = posts.reduce((sum, p) => sum + (p.views || 0), 0);
    return { total, published, drafts, totalViews };
  }, [data, posts]);

  // Map /auth/me into the shape the author card expects.
  const meAuthor: BlogAuthor | null = meData?.admin
    ? {
        id: meData.admin.id,
        nameAr: meData.admin.nameAr,
        nameEn: meData.admin.nameEn,
        title: meData.admin.title ?? null,
        titleEn: meData.admin.titleEn ?? null,
        photo: meData.admin.photo ?? null,
        gender: meData.admin.gender ?? "MALE",
      }
    : null;

  const onSearchChange = (val: string) => {
    setSearch(val);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setDebouncedSearch(val);
      setTick((tVal) => tVal + 1);
    }, 350);
  };

  const handleTogglePublish = (post: BlogPost) => {
    requirePin(async () => {
      setActionId(post.id);
      const res = await apiCall(`/api/admin/blog/${post.id}`, "PUT", {
        action: post.isPublished ? "unpublish" : "publish",
      });
      setActionId(null);
      if (res.success) {
        toast.success(
          post.isPublished ? t.blog.unpublishSuccess : t.blog.publishSuccess,
        );
        setTick((tVal) => tVal + 1);
      } else {
        toast.error(res.error || t.blog.updateFailed);
      }
    });
  };

  const handleDelete = (post: BlogPost) => {
    setDeleteTarget(post);
  };

  // Run the destructive flow (PIN + soft-delete API) for the blog post
  // currently staged in `deleteTarget`. Called by ConfirmDialog.onConfirm.
  const runDelete = async () => {
    const post = deleteTarget;
    if (!post) return;
    requirePin(async () => {
      setDeleting(true);
      setActionId(post.id);
      const res = await apiCall(`/api/admin/blog/${post.id}`, "PUT", {
        action: "delete",
      });
      setActionId(null);
      setDeleting(false);
      if (res.success) {
        premiumToast.deleted(t.blog.deleteSuccess);
        setDeleteTarget(null);
        setTick((tVal) => tVal + 1);
      } else {
        premiumToast.error(res.error || t.blog.deleteFailed);
      }
    });
  };

  const openCreate = () => {
    setEditing(null);
    clearUploads();
    setModalOpen(true);
  };

  const openEdit = (post: BlogPost) => {
    setEditing(post);
    clearUploads();
    setModalOpen(true);
  };

  // Save (create + edit) — PIN-guarded. Closes modal + clears uploads +
  // refreshes list on success. NOTE: no authorId is sent — the server
  // attributes new posts to the authenticated admin automatically and
  // never changes the author on update.
  const handleSave = (payload: BlogFormPayload) => {
    requirePin(async () => {
      setSubmitting(true);
      if (editing) {
        const res = await apiCall(
          `/api/admin/blog/${editing.id}`,
          "PUT",
          {
            action: "update",
            ...payload,
          },
        );
        setSubmitting(false);
        if (res.success) {
          toast.success(t.blog.updateSuccess);
          clearUploads();
          setModalOpen(false);
          setTick((v) => v + 1);
        } else {
          toast.error(res.error || t.blog.updateFailed);
        }
      } else {
        const res = await apiCall("/api/admin/blog", "POST", payload);
        setSubmitting(false);
        if (res.success) {
          toast.success(t.blog.createSuccess);
          clearUploads();
          setModalOpen(false);
          setTick((v) => v + 1);
        } else {
          toast.error(res.error || t.blog.createFailed);
        }
      }
    });
  };

  return (
    <div className="space-y-6">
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
              <Newspaper className="h-5 w-5" />
            </span>
            {t.blog.title}
          </h1>
          <p className="text-sm text-ink-soft mt-1.5">
            {t.blog.subtitle} · {postsCountLabel(data?.total ?? 0, locale)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              clearUploads();
              refetch();
            }}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-white border border-brand-100 hover:bg-brand-50 transition"
            aria-label={t.common.refresh}
            title={t.common.refresh}
          >
            <RefreshCw className="h-4 w-4 text-brand-600" />
          </button>
          <button
            onClick={openCreate}
            className="btn-primary !py-2.5 !px-4 !text-sm"
          >
            <Plus className="h-4 w-4" />
            {t.blog.add}
          </button>
        </div>
      </div>

      {/* Stats — unified Premium StatCards (was a local StatPill) */}
      <div className="stat-stagger grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard
          label={t.blog.statsTotal}
          value={stats.total}
          icon={<FileText className="h-4 w-4" />}
          color="brand"
        />
        <StatCard
          label={t.blog.statsPublished}
          value={stats.published}
          icon={<Eye className="h-4 w-4" />}
          color="green"
        />
        <StatCard
          label={t.blog.statsDrafts}
          value={stats.drafts}
          icon={<EyeOff className="h-4 w-4" />}
          color="gold"
        />
        <StatCard
          label={t.blog.statsViews}
          value={stats.totalViews}
          icon={<Eye className="h-4 w-4" />}
          color="coral"
        />
      </div>

      {/* Filter + Search */}
      <div className="bg-white rounded-2xl border border-brand-50 shadow-sm p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Filter tabs */}
          <div className="md:col-span-5">
            <div className="flex bg-cream rounded-lg p-1 gap-1">
              {[
                { val: "all", label: t.blog.filterAll },
                { val: "published", label: t.blog.filterPublished },
                { val: "drafts", label: t.blog.filterDrafts },
              ].map((opt) => (
                <button
                  key={opt.val}
                  onClick={() => setFilter(opt.val as typeof filter)}
                  className={cn(
                    "flex-1 py-1.5 px-2 rounded-md text-xs font-semibold transition",
                    filter === opt.val
                      ? "bg-white text-brand-700 shadow-sm"
                      : "text-ink-soft hover:text-ink",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          {/* Search */}
          <div className="md:col-span-7">
            <div className="relative">
              <Search
                className={cn(
                  "absolute top-1/2 -translate-y-1/2 h-4 w-4 text-ink-soft",
                  locale === "ar" ? "right-3" : "left-3",
                )}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={t.blog.searchPlaceholder}
                className={cn(
                  "form-input !py-2.5 !text-sm",
                  locale === "ar" ? "!pr-10" : "!pl-10",
                )}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <LoadingState message={t.blog.loadingMessage} />
        </div>
      ) : error ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <ErrorState message={error} onRetry={() => setTick((v) => v + 1)} />
        </div>
      ) : posts.length === 0 ? (
        <div className="bg-white rounded-2xl border border-brand-50 shadow-sm">
          <EmptyState
            icon={FileText}
            title={t.blog.emptyTitle}
            message={t.blog.emptyMessage}
            action={
              <button
                onClick={openCreate}
                className="btn-primary !py-2.5 !px-5 !text-sm"
              >
                <Plus className="h-4 w-4" />
                {t.blog.emptyAction}
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {posts.map((post) => (
            <BlogCard
              key={post.id}
              post={post}
              locale={locale}
              busy={actionId === post.id}
              onTogglePublish={() => handleTogglePublish(post)}
              onEdit={() => openEdit(post)}
              onDelete={() => handleDelete(post)}
              t={t}
            />
          ))}
        </div>
      )}

      {/* PAGINATION FIX: Load more — the list previously stopped at the
          first 50 posts with no way to reach older ones. */}
      {!loading && !error && data && posts.length < data.total && (
        <div className="flex justify-center mt-6">
          <button
            type="button"
            onClick={() => setVisibleCount((v) => v + 50)}
            className="px-6 py-2.5 rounded-xl bg-white border border-brand-100 text-brand-600 hover:bg-brand-50 transition font-medium text-sm shadow-sm"
          >
            {t.blog.loadMore || (locale === "ar" ? "تحميل المزيد" : "Load more")}
            {` (${data.total - posts.length})`}
          </button>
        </div>
      )}

      {/* Add/Edit Modal — Premium integrated editor */}
      {modalOpen && (
        <BlogModal
          open={modalOpen}
          onClose={() => {
            clearUploads();
            setModalOpen(false);
          }}
          editing={editing}
          submitting={submitting}
          t={t}
          locale={locale}
          meAuthor={meAuthor}
          onSubmit={handleSave}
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
        title={locale === "ar" ? "حذف المقال" : "Delete Post"}
        description={
          deleteTarget ? (
            <span>
              {locale === "ar" ? (
                <>
                  هل أنت متأكد من حذف مقال{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.titleAr}&quot;
                  </strong>
                  ؟ سيتم نقل المقال إلى سلة المحذوفات ويمكن استرجاعه لاحقاً.
                </>
              ) : (
                <>
                  Are you sure you want to delete post{" "}
                  <strong className="text-ink">
                    &quot;{deleteTarget.titleEn}&quot;
                  </strong>
                  ؟ It will be moved to the trash bin and can be restored
                  later.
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
// Author Avatar
// ============================================================

function AuthorAvatar({
  author,
  locale,
}: {
  author: BlogAuthor | null;
  locale: "ar" | "en";
}) {
  if (!author) {
    return (
      <div className="w-7 h-7 rounded-full bg-cream-dark flex items-center justify-center flex-shrink-0">
        <User className="h-3.5 w-3.5 text-ink-soft" />
      </div>
    );
  }
  const name =
    locale === "ar"
      ? author.nameAr || author.nameEn || "?"
      : author.nameEn || author.nameAr || "?";
  if (author.photo) {
    return (
      <img
        src={author.photo}
        alt={name}
        className="w-7 h-7 rounded-full object-cover flex-shrink-0 border border-white shadow-sm"
      />
    );
  }
  const initial = name.charAt(0);
  return (
    <div
      className={cn(
        "w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0",
        author.gender === "FEMALE"
          ? "bg-gradient-to-br from-gold-400 to-gold-500"
          : "bg-gradient-to-br from-brand-500 to-brand-600",
      )}
    >
      {initial}
    </div>
  );
}

// ============================================================
// Author Card — AUTO-AUTHOR (locked, no selection)
// ------------------------------------------------------------
// The author is fixed automatically: on CREATE it is the logged-in
// admin (server-enforced via requirePermission), on EDIT it is the
// post's original author (the PUT API never changes authorId).
// A lock badge communicates that it cannot be changed.
// ============================================================

function AuthorCard({
  author,
  mode,
  locale,
  t,
}: {
  author: BlogAuthor | null;
  mode: "create" | "edit";
  locale: "ar" | "en";
  t: ReturnType<typeof useAdminLanguage>["t"];
}) {
  const name = author ? getAdminName(author, locale) : "";
  const jobTitle = author ? getAdminTitle(author, locale) : "";
  const hint =
    mode === "create" ? t.blog.authorAutoHintCreate : t.blog.authorAutoHintEdit;
  const initial = name?.charAt(0) || "?";

  return (
    <div className="blog-premium-ring rounded-2xl p-[1.5px] shadow-sm">
      <div className="rounded-2xl bg-white p-3.5">
        {/* Header — label + automatic lock badge */}
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-ink-soft min-w-0">
            <Feather className="h-3.5 w-3.5 text-brand-600 flex-shrink-0" />
            <span className="truncate">{t.blog.authorField}</span>
          </span>
          <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-100 flex-shrink-0">
            <Lock className="h-2.5 w-2.5" />
            <span className="text-[9px] font-bold">{t.blog.authorAutoBadge}</span>
            <span className="w-1 h-1 rounded-full bg-brand-500 blog-dot-pulse" />
          </span>
        </div>

        {/* Body — avatar + name + job title */}
        {author ? (
          <div className="flex items-center gap-3">
            {author.photo ? (
              <img
                src={author.photo}
                alt={name}
                className="w-11 h-11 rounded-full object-cover border-2 border-white shadow-md flex-shrink-0"
              />
            ) : (
              <div
                className={cn(
                  "w-11 h-11 rounded-full flex items-center justify-center text-white text-sm font-bold flex-shrink-0 shadow-md",
                  author.gender === "FEMALE"
                    ? "bg-gradient-to-br from-gold-400 to-gold-500"
                    : "bg-gradient-to-br from-brand-500 to-brand-600",
                )}
              >
                {initial}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-ink truncate leading-tight flex items-center gap-1.5">
                <span className="truncate">{name || t.blog.noAuthor}</span>
                {mode === "create" && (
                  <span className="text-[9px] font-semibold text-brand-600 flex-shrink-0">
                    {t.blog.authorYou}
                  </span>
                )}
              </div>
              {jobTitle && (
                <div className="text-[10px] text-ink-soft truncate leading-tight mt-0.5">
                  {jobTitle}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-full bg-cream skeleton-box flex-shrink-0" />
            <div className="text-xs text-ink-soft animate-pulse">
              {t.blog.authorLoadingSelf}
            </div>
          </div>
        )}

        {/* Lock hint */}
        <p className="text-[10px] text-ink-soft/75 mt-2.5 flex items-center gap-1">
          <Lock className="h-2.5 w-2.5 flex-shrink-0" />
          {hint}
        </p>
      </div>
    </div>
  );
}

// ============================================================
// Blog Card (Premium)
// ============================================================

function BlogCard({
  post,
  busy,
  onTogglePublish,
  onEdit,
  onDelete,
  t,
  locale,
}: {
  post: BlogPost;
  busy: boolean;
  onTogglePublish: () => void;
  onEdit: () => void;
  onDelete: () => void;
  t: ReturnType<typeof useAdminLanguage>["t"];
  locale: "ar" | "en";
}) {
  const createdDate = new Date(post.createdAt);
  const publishedDate = post.publishedAt ? new Date(post.publishedAt) : null;
  const tagsList: string[] = (post as { tagList?: { name: string }[] }).tagList
    ? (post as { tagList?: { name: string }[] }).tagList!.map((t) => t.name)
    : post.tags
      ? post.tags.split(",").map((tg) => tg.trim()).filter(Boolean)
      : [];
  // Only show the CURRENT locale's title in the list. The other
  // language's title is intentionally hidden so the card doesn't
  // display both names side-by-side (a previous UX issue). Both
  // titles remain editable in the modal form.
  const title = locale === "ar" ? post.titleAr : post.titleEn;
  const excerpt =
    locale === "ar" ? post.excerptAr : post.excerptEn;
  const authorName = post.author
    ? locale === "ar"
      ? post.author.nameAr || post.author.nameEn || "—"
      : post.author.nameEn || post.author.nameAr || "—"
    : t.blog.noAuthor;

  return (
    <div
      className={cn(
        "group bg-white rounded-2xl border shadow-sm overflow-hidden transition-all hover:shadow-xl hover:-translate-y-1 flex flex-col",
        post.isPublished ? "border-brand-50" : "border-ink-soft/15 opacity-95",
      )}
    >
      {/* Premium top accent — brand teal → gold gradient hairline */}
      <div className="h-1 w-full bg-gradient-to-r from-brand-600 via-brand-400 to-gold-400 opacity-70" />

      {/* Cover image */}
      <div className="relative aspect-[16/9] bg-cream overflow-hidden">
        {post.coverImage ? (
          <img
            src={post.coverImage}
            alt={title}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-brand-50 to-cream">
            <FileText className="h-12 w-12 text-brand-200" />
          </div>
        )}
        {/* Depth gradient + views chip (glassmorphism) */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-black/0 to-transparent pointer-events-none" />
        <div className="absolute bottom-2 start-2 flex items-center gap-1 px-2 py-1 rounded-lg bg-black/45 backdrop-blur-md text-white text-[10px] font-bold">
          <Eye className="h-3 w-3" />
          {viewsCountLabel(post.views, locale)}
        </div>
        {/* Status badge */}
        <div className="absolute top-2 end-2">
          <span
            className={cn(
              "px-2 py-1 rounded-md text-[10px] font-bold flex items-center gap-1 shadow-md backdrop-blur-md",
              post.isPublished
                ? "bg-green-500/90 text-white"
                : "bg-gold-500/95 text-white",
            )}
          >
            {post.isPublished ? (
              <Eye className="h-3 w-3" />
            ) : (
              <EyeOff className="h-3 w-3" />
            )}
            {post.isPublished ? t.blog.cardPublished : t.blog.cardDraft}
          </span>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 flex-1 flex flex-col">
        <h3
          className={cn(
            "font-bold text-base text-ink line-clamp-2 mb-2 leading-snug",
            locale === "ar" && "font-display",
          )}
        >
          {title}
        </h3>
        {excerpt && (
          <p className="text-xs text-ink-soft line-clamp-2 mb-3">{excerpt}</p>
        )}

        {/* Tags */}
        {tagsList.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap mb-3">
            {tagsList.slice(0, 3).map((tag, idx) => (
              <span
                key={idx}
                className="px-1.5 py-0.5 rounded-md text-[9px] font-semibold bg-brand-50 text-brand-700"
              >
                {tag}
              </span>
            ))}
            {tagsList.length > 3 && (
              <span className="text-[9px] text-ink-soft">
                +{tagsList.length - 3}
              </span>
            )}
          </div>
        )}

        {/* Meta — author + precise timestamps */}
        <div className="mt-auto space-y-2 text-xs">
          {/* Author (real name + job title — admin-only information) */}
          <div className="flex items-center gap-2 p-2 bg-cream rounded-lg">
            <AuthorAvatar author={post.author} locale={locale} />
            <div className="min-w-0 flex-1">
              <div className="text-[10px] text-ink-soft leading-tight">
                {t.blog.author}
              </div>
              <div className="font-bold text-ink truncate leading-tight">
                {authorName}
              </div>
              {post.author && (
                <div className="text-[9px] text-ink-soft/80 truncate leading-tight">
                  {getAdminTitle(post.author, locale)}
                </div>
              )}
            </div>
          </div>

          {/* Precise timestamps */}
          <div className="space-y-1 text-ink-soft">
            {publishedDate && (
              <div
                className="flex items-center gap-1.5"
                title={formatFullTimestamp(publishedDate, locale)}
              >
                <Calendar className="h-3 w-3 flex-shrink-0 text-brand-500" />
                <span className="truncate">
                  {t.blog.publishedOn}{" "}
                  <span
                    className="font-semibold text-ink"
                    dir={locale === "ar" ? "rtl" : "ltr"}
                  >
                    {formatPreciseDateTime(publishedDate, locale)}
                  </span>
                </span>
              </div>
            )}
            <div
              className="flex items-center gap-1.5"
              title={formatFullTimestamp(createdDate, locale)}
            >
              <Clock className="h-3 w-3 flex-shrink-0 text-gold-600" />
                <span className="truncate">
                  {t.blog.createdOn}{" "}
                  <span
                    className="font-semibold text-ink"
                    dir={locale === "ar" ? "rtl" : "ltr"}
                  >
                    {formatPreciseDateTime(createdDate, locale)}
                  </span>
                </span>
              </div>
          </div>

          {/* Slug */}
          {post.slug && (
            <div className="flex items-center pt-1 border-t border-brand-50">
              <span
                className="flex items-center gap-1 text-[10px] truncate text-ink-soft"
                dir="ltr"
                title={post.slug}
              >
                <Hash className="h-3 w-3 flex-shrink-0" />
                {post.slug}
              </span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5 mt-3 pt-3 border-t border-brand-50">
          <button
            onClick={onTogglePublish}
            disabled={busy}
            className="flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-xs font-bold transition disabled:opacity-50"
            style={{
              background: post.isPublished
                ? "rgba(232, 153, 71, 0.1)"
                : "rgba(30, 107, 92, 0.1)",
              color: post.isPublished ? "#B8742F" : "#1E6B5C",
            }}
            title={post.isPublished ? t.blog.actionUnpublish : t.blog.actionPublish}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : post.isPublished ? (
              <EyeOff className="h-3.5 w-3.5" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
            {post.isPublished ? t.blog.actionUnpublish : t.blog.actionPublish}
          </button>
          <button
            onClick={onEdit}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-brand-600 hover:bg-brand-50 transition"
            title={t.blog.actionEdit}
            aria-label={t.blog.actionEdit}
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            onClick={onDelete}
            disabled={busy}
            className="w-9 h-9 rounded-lg flex items-center justify-center text-coral-500 hover:bg-coral-400/10 transition disabled:opacity-50"
            title={t.blog.actionDelete}
            aria-label={t.blog.actionDelete}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Premium editor atoms
// ============================================================

// Live character counter chip — shifts to gold near the limit and
// coral at the limit (matches API zod max lengths exactly).
function CharCounter({ value, max }: { value: number; max: number }) {
  const ratio = max > 0 ? value / max : 0;
  return (
    <span
      className={cn(
        "px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums font-mono flex-shrink-0",
        value >= max
          ? "bg-coral-400/10 text-coral-600"
          : ratio >= 0.9
            ? "bg-gold-50 text-gold-700"
            : "bg-cream text-ink-soft/80",
      )}
    >
      {value}/{max}
    </span>
  );
}

// Elegant field label with icon + bilingual badge + counter slot
function EditorLabel({
  icon,
  text,
  required,
  badge,
  counter,
}: {
  icon: React.ReactNode;
  text: string;
  required?: boolean;
  badge?: { label: string; tone: "ar" | "en" };
  counter?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 mb-1.5">
      <label className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft min-w-0">
        <span
          className={cn(
            "w-5 h-5 rounded-md flex items-center justify-center flex-shrink-0",
            badge?.tone === "en"
              ? "bg-gold-50 text-gold-600"
              : "bg-brand-50 text-brand-600",
          )}
        >
          {icon}
        </span>
        <span className="truncate">{text}</span>
        {required && <span className="text-coral-500">*</span>}
      </label>
      <span className="flex items-center gap-1.5 flex-shrink-0">
        {badge && (
          <span
            className={cn(
              "px-1.5 py-0.5 rounded-md text-[9px] font-bold border",
              badge.tone === "ar"
                ? "bg-brand-50 text-brand-700 border-brand-100"
                : "bg-gold-50 text-gold-700 border-gold-100",
            )}
          >
            {badge.label}
          </span>
        )}
        {counter}
      </span>
    </div>
  );
}

// Section heading with gradient icon tile + trailing slot
function SectionHeader({
  icon,
  title,
  tone = "brand",
  trailing,
}: {
  icon: React.ReactNode;
  title: string;
  tone?: "brand" | "gold";
  trailing?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="w-6 h-6 rounded-lg flex items-center justify-center text-white flex-shrink-0 shadow-sm"
          style={
            tone === "gold"
              ? { background: "linear-gradient(135deg, #E89947, #D97F3A)" }
              : { background: "linear-gradient(135deg, #1E6B5C, #2D8B6E)" }
          }
        >
          {icon}
        </span>
        <h4 className="text-[13px] font-bold text-ink truncate">{title}</h4>
      </div>
      {trailing}
    </div>
  );
}

// Live writing-stat chip (word count / reading time)
function LiveStatChip({
  icon,
  badge,
  text,
  tone,
}: {
  icon: React.ReactNode;
  badge: string;
  text: string;
  tone: "brand" | "gold";
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-1.5 px-2 py-1.5 rounded-lg border bg-white/80 min-w-0",
        tone === "gold" ? "border-gold-100" : "border-brand-50",
      )}
    >
      <span
        className={cn(
          "flex-shrink-0",
          tone === "gold" ? "text-gold-600" : "text-brand-600",
        )}
      >
        {icon}
      </span>
      <span
        className={cn(
          "px-1 rounded text-[8px] font-bold flex-shrink-0",
          tone === "gold"
            ? "bg-gold-50 text-gold-700"
            : "bg-brand-50 text-brand-700",
        )}
      >
        {badge}
      </span>
      <span className="text-[10px] font-semibold text-ink truncate">{text}</span>
    </div>
  );
}

// Segmented upload/URL toggle for the cover image
function CoverModeToggle({
  mode,
  onChange,
  t,
}: {
  mode: "upload" | "url";
  onChange: (m: "upload" | "url") => void;
  t: ReturnType<typeof useAdminLanguage>["t"];
}) {
  return (
    <div className="flex bg-cream rounded-lg p-0.5 text-[10px] border border-brand-100 flex-shrink-0">
      {(["upload", "url"] as const).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => onChange(m)}
          className={cn(
            "px-3 py-1 rounded-md font-semibold transition",
            mode === m
              ? "bg-brand-500 text-white shadow-sm"
              : "text-ink-soft hover:text-ink",
          )}
        >
          {m === "upload" ? t.blog.modeUpload : t.blog.modeUrl}
        </button>
      ))}
    </div>
  );
}

// ============================================================
// Add/Edit Modal — PREMIUM INTEGRATED EDITOR
// ------------------------------------------------------------
// Two-column layout on lg: main content column + sticky settings
// column. Single column on mobile. No author selector — the author
// card is locked (auto-author, server-enforced).
// ============================================================

interface BlogFormPayload {
  titleAr: string;
  titleEn: string;
  excerptAr: string;
  excerptEn: string;
  contentAr: string;
  contentEn: string;
  coverImage: string;
  tags: string;
  slug: string;
  isPublished: boolean;
}

const ACCEPT_IMAGES =
  "image/jpeg,image/jpg,image/png,image/webp,image/gif,image/bmp,image/svg+xml,image/avif,image/*";
const COVER_MAX_SIZE = 10 * 1024 * 1024; // 10MB — matches UploadManager usage

function BlogModal({
  open,
  onClose,
  editing,
  submitting,
  onSubmit,
  t,
  locale,
  meAuthor,
}: {
  open: boolean;
  onClose: () => void;
  editing: BlogPost | null;
  submitting: boolean;
  onSubmit: (payload: BlogFormPayload) => void;
  t: ReturnType<typeof useAdminLanguage>["t"];
  locale: "ar" | "en";
  meAuthor: BlogAuthor | null;
}) {
  // Lazy init from editing prop — no useEffect needed (avoids set-state-in-effect).
  // The parent mounts this modal fresh on every open, so `editing` is
  // already set at mount time.
  const [titleAr, setTitleAr] = useState(editing?.titleAr || "");
  const [titleEn, setTitleEn] = useState(editing?.titleEn || "");
  const [excerptAr, setExcerptAr] = useState(editing?.excerptAr || "");
  const [excerptEn, setExcerptEn] = useState(editing?.excerptEn || "");
  const [contentAr, setContentAr] = useState(editing?.contentAr || "");
  const [contentEn, setContentEn] = useState(editing?.contentEn || "");
  const [coverImage, setCoverImage] = useState(editing?.coverImage || "");
  const [tagsList, setTagsList] = useState<string[]>(splitTags(editing?.tags));
  const [tagInput, setTagInput] = useState("");
  const [slug, setSlug] = useState(editing?.slug || "");
  const [slugTouched, setSlugTouched] = useState(!!editing?.slug);
  const [isPublished, setIsPublished] = useState(editing?.isPublished ?? false);
  const [coverMode, setCoverMode] = useState<"upload" | "url">(
    editing?.coverImage ? "url" : "upload",
  );
  const [dragOver, setDragOver] = useState(false);

  // ---- AUTO-AUTHOR (locked) ----
  // CREATE → the logged-in admin (server sets authorId = authenticated
  // admin, ignoring any client value). EDIT → the post's original
  // author (the PUT API never touches authorId).
  const fixedAuthor = editing?.author ?? meAuthor;

  // ---- Live writing stats (word count + reading time) ----
  const statsAr = useMemo(() => {
    const words = countWords(contentAr);
    return { words, minutes: readingMinutes(words) };
  }, [contentAr]);
  const statsEn = useMemo(() => {
    const words = countWords(contentEn);
    return { words, minutes: readingMinutes(words) };
  }, [contentEn]);

  const tagsJoined = tagsList.join(", ");

  // Auto-generate slug from titleEn, fallback to titleAr
  const handleTitleEnChange = (val: string) => {
    setTitleEn(val);
    if (!slugTouched) {
      setSlug(slugify(val || titleAr));
    }
  };

  const handleTitleArChange = (val: string) => {
    setTitleAr(val);
    if (!slugTouched && !titleEn) {
      setSlug(slugify(val));
    }
  };

  const handleSlugChange = (val: string) => {
    setSlug(slugify(val));
    setSlugTouched(true);
  };

  // ---- Tag chips ----
  // Commits a raw (possibly comma-separated) string as chips; dedupes
  // case-insensitively, caps each chip at 60 chars, and keeps the
  // joined string within the API's 500-char budget.
  const addTags = (raw: string) => {
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    setTagsList((prev) => {
      const next = [...prev];
      for (const p of parts) {
        const capped = p.slice(0, 60);
        if (next.some((x) => x.toLowerCase() === capped.toLowerCase())) continue;
        next.push(capped);
      }
      while (next.length > 1 && next.join(", ").length > 500) {
        next.pop();
      }
      return next;
    });
  };

  const handleTagInputChange = (val: string) => {
    if (val.includes(",")) {
      const parts = val.split(",");
      const keep = parts.pop() || "";
      addTags(parts.join(","));
      setTagInput(keep);
    } else {
      setTagInput(val);
    }
  };

  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (tagInput.trim()) {
        addTags(tagInput);
        setTagInput("");
      }
    } else if (e.key === "Backspace" && tagInput === "" && tagsList.length > 0) {
      e.preventDefault();
      setTagsList((prev) => prev.slice(0, -1));
    }
  };

  const removeTag = (index: number) => {
    setTagsList((prev) => prev.filter((_, i) => i !== index));
  };

  // ---- Cover drag & drop ----
  // Routes dropped files through the shared upload store so they get
  // the SAME validation + progress UI as the UploadManager (which
  // displays store items without an instanceId).
  const handleDropFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    useUploadStore.getState().addFiles(Array.from(files).slice(0, 1), {
      accept: ACCEPT_IMAGES,
      maxSize: COVER_MAX_SIZE,
      category: "image",
      onCompleted: (item) => {
        if (item.result) {
          setCoverImage(item.result);
          toast.success(t.blog.imageUploaded);
        }
      },
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!titleAr.trim()) {
      toast.error(t.blog.requiredTitleAr);
      return;
    }
    if (!titleEn.trim()) {
      toast.error(t.blog.requiredTitleEn);
      return;
    }
    if (!contentAr.trim()) {
      toast.error(t.blog.requiredContentAr);
      return;
    }
    if (!contentEn.trim()) {
      toast.error(t.blog.requiredContentEn);
      return;
    }
    // STRICT: excerpts REQUIRED in both languages (the public blog
    // cards render them — a missing language shows an empty card).
    if (!excerptAr.trim()) {
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال المقتطف بالعربية"
          : "Arabic excerpt is required"
      );
      return;
    }
    if (!excerptEn.trim()) {
      toast.error(
        locale === "ar"
          ? "الرجاء إدخال المقتطف بالإنجليزية"
          : "English excerpt is required"
      );
      return;
    }
    onSubmit({
      titleAr: titleAr.trim(),
      titleEn: titleEn.trim(),
      excerptAr: excerptAr.trim(),
      excerptEn: excerptEn.trim(),
      contentAr: contentAr.trim(),
      contentEn: contentEn.trim(),
      coverImage: coverImage.trim(),
      tags: tagsJoined.trim(),
      slug: slug.trim(),
      isPublished,
      // NOTE: no authorId — the server decides the author (auto-author).
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? t.blog.modalTitleEdit : t.blog.modalTitleAdd}
      size="xl"
    >
      <form onSubmit={handleSubmit}>
        <div className="blog-editor-enter grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-5 items-start">
          {/* ================= MAIN COLUMN ================= */}
          <div className="space-y-5 min-w-0">
            {/* ---- Titles ---- */}
            <section>
              <SectionHeader
                icon={<Type className="h-3.5 w-3.5" />}
                title={t.blog.editorSectionTitles}
              />
              <div className="mt-3 space-y-3">
                <div className="p-3 rounded-xl bg-white border border-brand-50">
                  <EditorLabel
                    icon={<Type className="h-3 w-3" />}
                    text={t.blog.fields.titleAr}
                    required
                    badge={{ label: t.blog.langBadgeAr, tone: "ar" }}
                    counter={<CharCounter value={titleAr.length} max={300} />}
                  />
                  <input
                    type="text"
                    value={titleAr}
                    onChange={(e) => handleTitleArChange(e.target.value)}
                    placeholder={t.blog.placeholderTitleAr}
                    className="form-input !py-3 !text-base font-semibold"
                    maxLength={300}
                    dir="auto"
                  />
                  {/* Live preview in the Arabic display font (Reem Kufi) */}
                  <div className="mt-2 flex items-center gap-1.5 min-w-0">
                    <Sparkles className="h-3 w-3 text-gold-500 flex-shrink-0" />
                    <span className="text-[9px] font-bold text-ink-soft/70 flex-shrink-0">
                      {t.blog.titlePreviewLabel}
                    </span>
                    <span
                      className={cn(
                        "text-sm font-display truncate",
                        titleAr ? "text-ink" : "text-ink-soft/40",
                      )}
                      dir="auto"
                    >
                      {titleAr || t.blog.titlePreviewEmpty}
                    </span>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-white border border-brand-50">
                  <EditorLabel
                    icon={<Languages className="h-3 w-3" />}
                    text={t.blog.fields.titleEn}
                    required
                    badge={{ label: t.blog.langBadgeEn, tone: "en" }}
                    counter={<CharCounter value={titleEn.length} max={300} />}
                  />
                  <input
                    type="text"
                    value={titleEn}
                    onChange={(e) => handleTitleEnChange(e.target.value)}
                    placeholder={t.blog.placeholderTitleEn}
                    className="form-input !py-3 !text-base font-semibold"
                    dir="ltr"
                    maxLength={300}
                  />
                </div>
              </div>
            </section>

            <div className="blog-editor-divider" />

            {/* ---- Content ---- */}
            <section>
              <SectionHeader
                icon={<AlignRight className="h-3.5 w-3.5" />}
                title={t.blog.editorSectionContent}
              />
              {/* Live stats strip — word count + reading time as the admin types */}
              <div className="mt-3">
                <div className="flex items-center gap-1.5 mb-2">
                  <Timer className="h-3 w-3 text-gold-600" />
                  <span className="text-[10px] font-bold text-ink-soft uppercase tracking-wide">
                    {t.blog.liveStatsTitle}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <LiveStatChip
                    icon={<AlignRight className="h-3.5 w-3.5" />}
                    badge={t.blog.langBadgeAr}
                    text={t.blog.wordsLabel(statsAr.words)}
                    tone="brand"
                  />
                  <LiveStatChip
                    icon={<Timer className="h-3.5 w-3.5" />}
                    badge={t.blog.langBadgeAr}
                    text={t.blog.readingTimeLabel(statsAr.minutes)}
                    tone="gold"
                  />
                  <LiveStatChip
                    icon={<AlignLeft className="h-3.5 w-3.5" />}
                    badge={t.blog.langBadgeEn}
                    text={t.blog.wordsLabel(statsEn.words)}
                    tone="brand"
                  />
                  <LiveStatChip
                    icon={<Timer className="h-3.5 w-3.5" />}
                    badge={t.blog.langBadgeEn}
                    text={t.blog.readingTimeLabel(statsEn.minutes)}
                    tone="gold"
                  />
                </div>
              </div>

              <div className="mt-3 space-y-3">
                <div className="p-3 rounded-xl bg-white border border-brand-50">
                  <EditorLabel
                    icon={<AlignRight className="h-3 w-3" />}
                    text={t.blog.fields.contentAr}
                    required
                    badge={{ label: t.blog.langBadgeAr, tone: "ar" }}
                    counter={<CharCounter value={contentAr.length} max={50000} />}
                  />
                  <textarea
                    value={contentAr}
                    onChange={(e) => setContentAr(e.target.value)}
                    placeholder={t.blog.placeholderContentAr}
                    className="form-input !py-3 !text-sm min-h-[220px] resize-y leading-relaxed"
                    maxLength={50000}
                    dir="auto"
                  />
                </div>

                <div className="p-3 rounded-xl bg-white border border-brand-50">
                  <EditorLabel
                    icon={<AlignLeft className="h-3 w-3" />}
                    text={t.blog.fields.contentEn}
                    required
                    badge={{ label: t.blog.langBadgeEn, tone: "en" }}
                    counter={<CharCounter value={contentEn.length} max={50000} />}
                  />
                  <textarea
                    value={contentEn}
                    onChange={(e) => setContentEn(e.target.value)}
                    placeholder={t.blog.placeholderContentEn}
                    className="form-input !py-3 !text-sm min-h-[220px] resize-y leading-relaxed"
                    dir="ltr"
                    maxLength={50000}
                  />
                </div>
              </div>
            </section>

            <div className="blog-editor-divider" />

            {/* ---- Excerpt ---- */}
            <section>
              <SectionHeader
                icon={<FileText className="h-3.5 w-3.5" />}
                title={t.blog.editorSectionExcerpt}
              />
              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-white border border-brand-50">
                  <EditorLabel
                    icon={<AlignRight className="h-3 w-3" />}
                    text={t.blog.fields.excerptAr}
                    badge={{ label: t.blog.langBadgeAr, tone: "ar" }}
                    counter={<CharCounter value={excerptAr.length} max={1000} />}
                  />
                  <textarea
                    required
                    value={excerptAr}
                    onChange={(e) => setExcerptAr(e.target.value)}
                    placeholder={t.blog.placeholderExcerptAr}
                    className="form-input !py-2.5 !text-sm min-h-[90px] resize-y"
                    maxLength={1000}
                    dir="auto"
                  />
                </div>
                <div className="p-3 rounded-xl bg-white border border-brand-50">
                  <EditorLabel
                    icon={<AlignLeft className="h-3 w-3" />}
                    text={t.blog.fields.excerptEn}
                    badge={{ label: t.blog.langBadgeEn, tone: "en" }}
                    counter={<CharCounter value={excerptEn.length} max={1000} />}
                  />
                  <textarea
                    value={excerptEn}
                    onChange={(e) => setExcerptEn(e.target.value)}
                    placeholder={t.blog.placeholderExcerptEn}
                    className="form-input !py-2.5 !text-sm min-h-[90px] resize-y"
                    dir="ltr"
                    maxLength={1000}
                  />
                </div>
              </div>
            </section>
          </div>

          {/* ================= SIDE COLUMN (sticky) ================= */}
          <aside className="space-y-4 lg:sticky lg:top-1 w-full min-w-0">
            {/* ---- Author (auto, locked) ---- */}
            <AuthorCard
              author={fixedAuthor}
              mode={editing ? "edit" : "create"}
              locale={locale}
              t={t}
            />

            {/* ---- Cover image ---- */}
            <section className="p-3.5 rounded-2xl bg-white border border-brand-50 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-3 flex-wrap">
                <SectionHeader
                  icon={<ImagePlus className="h-3.5 w-3.5" />}
                  title={t.blog.editorSectionCover}
                  tone="gold"
                />
                <CoverModeToggle mode={coverMode} onChange={setCoverMode} t={t} />
              </div>

              {/* Preview with hover overlay */}
              {coverImage ? (
                <div className="relative group rounded-xl overflow-hidden border border-brand-100 mb-3">
                  <img
                    src={coverImage}
                    alt={t.blog.fields.coverImage}
                    className="w-full h-36 object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/0 to-transparent opacity-0 group-hover:opacity-100 transition" />
                  <div className="absolute bottom-2 start-2 flex items-center gap-1 px-2 py-1 rounded-lg bg-black/45 backdrop-blur-md text-white text-[10px] font-bold opacity-0 group-hover:opacity-100 transition">
                    <ImagePlus className="h-3 w-3" />
                    {t.blog.coverUploadedBadge}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCoverImage("")}
                    className="absolute top-2 end-2 w-7 h-7 rounded-lg bg-black/45 hover:bg-coral-500 backdrop-blur-md text-white flex items-center justify-center transition"
                    aria-label={t.blog.removeImage}
                    title={t.blog.removeImage}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}

              {coverMode === "url" ? (
                <div>
                  <input
                    type="text"
                    value={coverImage}
                    onChange={(e) => setCoverImage(e.target.value)}
                    placeholder="https://example.com/image.jpg"
                    className="form-input !py-2.5 !text-sm"
                    dir="ltr"
                    maxLength={500}
                  />
                  {coverImage && (
                    <button
                      type="button"
                      onClick={() => setCoverImage("")}
                      className="text-xs text-coral-500 hover:underline mt-2"
                    >
                      {t.blog.removeImage}
                    </button>
                  )}
                </div>
              ) : (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    handleDropFiles(e.dataTransfer.files);
                  }}
                  className={cn(
                    "rounded-xl border-2 border-dashed transition-all p-2.5",
                    dragOver
                      ? "border-brand-500 bg-brand-50/50 scale-[1.01] shadow-inner"
                      : "border-brand-200 bg-cream/40",
                  )}
                >
                  {!coverImage && (
                    <div className="flex flex-col items-center justify-center py-4 text-center px-2">
                      <span
                        className={cn(
                          "w-11 h-11 rounded-full flex items-center justify-center mb-2 transition",
                          dragOver
                            ? "bg-brand-500 text-white scale-110"
                            : "bg-brand-50 text-brand-500",
                        )}
                      >
                        <UploadCloud className="h-5 w-5" />
                      </span>
                      <span className="text-xs font-bold text-ink">
                        {t.blog.dropzoneTitle}
                      </span>
                      <span className="text-[10px] text-ink-soft mt-0.5">
                        {t.blog.dropzoneHint}
                      </span>
                    </div>
                  )}
                  <UploadManager
                    category="image"
                    accept={ACCEPT_IMAGES}
                    maxSize={COVER_MAX_SIZE}
                    onCompleted={(item) => {
                      if (item.result) {
                        setCoverImage(item.result);
                        toast.success(t.blog.imageUploaded);
                      }
                    }}
                    multiple={false}
                    title={t.blog.fields.coverImage}
                  />
                </div>
              )}
            </section>

            {/* ---- Tags (visual chips) ---- */}
            <section className="p-3.5 rounded-2xl bg-white border border-brand-50 shadow-sm">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-ink-soft min-w-0">
                  <span className="w-5 h-5 rounded-md bg-gold-50 text-gold-600 flex items-center justify-center flex-shrink-0">
                    <Tag className="h-3 w-3" />
                  </span>
                  <span className="truncate">{t.blog.fields.tags}</span>
                </span>
                <span className="text-[10px] text-ink-soft/80 flex-shrink-0 flex items-center gap-1">
                  <span className="font-semibold">
                    {t.blog.tagsCounterLabel(tagsList.length)}
                  </span>
                  <span className="text-ink-soft/40">·</span>
                  <span className="tabular-nums font-mono">
                    {tagsJoined.length}/500
                  </span>
                </span>
              </div>

              {tagsList.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {tagsList.map((tag, idx) => (
                    <span
                      key={`${tag}-${idx}`}
                      className="blog-chip-in inline-flex items-center gap-1 ps-2 pe-1 py-1 rounded-full text-[11px] font-bold bg-brand-50 text-brand-700 border border-brand-100"
                    >
                      <Hash className="h-2.5 w-2.5 text-brand-500 flex-shrink-0" />
                      <span className="max-w-[120px] truncate">{tag}</span>
                      <button
                        type="button"
                        onClick={() => removeTag(idx)}
                        className="w-4 h-4 rounded-full flex items-center justify-center text-ink-soft hover:bg-coral-400/20 hover:text-coral-600 transition flex-shrink-0"
                        aria-label={t.blog.removeImage}
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <input
                type="text"
                value={tagInput}
                onChange={(e) => handleTagInputChange(e.target.value)}
                onKeyDown={handleTagKeyDown}
                placeholder={t.blog.tagsPlaceholder}
                className="form-input !py-2.5 !text-sm"
                dir="auto"
              />
              <p className="text-[10px] text-ink-soft/70 mt-1.5">
                {t.blog.tagsBackspaceHint}
              </p>
            </section>

            {/* ---- Slug ---- */}
            <section className="p-3.5 rounded-2xl bg-white border border-brand-50 shadow-sm">
              <EditorLabel
                icon={<Link2 className="h-3 w-3" />}
                text={t.blog.fields.slug}
                counter={<CharCounter value={slug.length} max={300} />}
              />
              <input
                type="text"
                value={slug}
                onChange={(e) => handleSlugChange(e.target.value)}
                placeholder={t.blog.placeholderSlug}
                className="form-input !py-2.5 !text-sm font-mono"
                dir="ltr"
                maxLength={300}
              />
              <p className="text-[10px] text-ink-soft/70 mt-1.5 flex items-center gap-1">
                <Sparkles className="h-2.5 w-2.5 text-gold-500 flex-shrink-0" />
                {slugTouched ? t.blog.placeholderSlug : t.blog.slugAutoNote}
              </p>
            </section>

            {/* ---- Publish toggle ---- */}
            <section
              className={cn(
                "p-3.5 rounded-2xl border-2 transition",
                isPublished
                  ? "border-green-500/50 bg-green-50/40"
                  : "border-brand-100 bg-white",
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                    {isPublished ? (
                      <Eye className="h-3.5 w-3.5 text-green-600 flex-shrink-0" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 text-ink-soft flex-shrink-0" />
                    )}
                    <span className="truncate">{t.blog.fields.isPublished}</span>
                  </div>
                  <div className="text-[10px] text-ink-soft mt-0.5">
                    {isPublished ? t.blog.publishedVisible : t.blog.draftHidden}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isPublished}
                  onClick={() => setIsPublished((v) => !v)}
                  className={cn(
                    "relative flex-shrink-0 w-11 h-6 rounded-full transition-all",
                    isPublished
                      ? "bg-gradient-to-r from-green-500 to-green-600 shadow-[0_2px_8px_rgba(34,197,94,0.45)]"
                      : "bg-ink-soft/25",
                  )}
                >
                  <span
                    className={cn(
                      "absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all duration-200",
                      isPublished ? "start-[22px]" : "start-0.5",
                    )}
                  />
                </button>
              </div>
            </section>
          </aside>
        </div>

        {/* Sticky footer — always-visible primary actions */}
        <div className="sticky bottom-0 z-10 -mx-5 -mb-5 px-5 py-3 mt-5 bg-cream/95 backdrop-blur-md border-t border-brand-100">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] text-ink-soft/80 hidden md:inline-flex items-center gap-1">
              <span className="text-coral-500 font-bold">*</span>
              {t.blog.requiredNote}
            </span>
            <div className="flex items-center gap-2 flex-wrap ms-auto">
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
                className="btn-primary !py-2.5 !px-6 !text-sm disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t.blog.saving}
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    {editing ? t.common.save : t.blog.add}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}
