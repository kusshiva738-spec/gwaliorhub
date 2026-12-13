"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import DashboardLayout from "@/components/DashboardLayout";
import { supabase } from "@/lib/supabase";
import imageCompression from "browser-image-compression";

/* ──────────────────────────────────────────────────────────────
   Types & constants
   ────────────────────────────────────────────────────────────── */

type CategoryKey = "story" | "poetry" | "thoughts" | "local_impact";
type Language    = "Hindi" | "English" | "Hinglish";
type Status      = "pending" | "approved" | "rejected";
type Tab         = "read" | "write" | "mine";

interface VoicePost {
  id:          string;
  user_id:     string;
  author_name: string;
  title:       string;
  content:     string;
  category:    CategoryKey;
  language:    Language;
  cover_image: string | null;
  status:      Status;
  created_at:  string;
}

interface CategoryDef {
  label:              string;
  icon:               string;
  titlePlaceholder:   string;
  contentPlaceholder: string;
}

const CATEGORIES: Record<CategoryKey, CategoryDef> = {
  story: {
    label: "Story", icon: "📖",
    titlePlaceholder:   "Give your story a title...",
    contentPlaceholder: "Start writing your story...",
  },
  poetry: {
    label: "Poetry", icon: "📝",
    titlePlaceholder:   "Give your poem a title...",
    contentPlaceholder: "Write your poem. Line breaks are kept as you type them.",
  },
  thoughts: {
    label: "Thoughts", icon: "💭",
    titlePlaceholder:   "Give your thoughts a title...",
    contentPlaceholder: "Write what's on your mind...",
  },
  local_impact: {
    label: "Local Impact", icon: "🌱",
    titlePlaceholder:   "What is the work or initiative about?",
    contentPlaceholder: "Tell Gwalior about the work, the people behind it and the difference it makes...",
  },
};

const CATEGORY_KEYS = Object.keys(CATEGORIES) as CategoryKey[];
const LANGUAGES: Language[] = ["Hindi", "English", "Hinglish"];

const PAGE_SIZE     = 10;
const MAX_IMAGE_MB  = 5;
const TITLE_MAX     = 120;
const CONTENT_MIN   = 20;
const CONTENT_MAX   = 10000;
const ORG_NAME_MAX  = 80;

const STATUS_STYLE: Record<Status, { label: string; cls: string }> = {
  pending:  { label: "⏳ Pending review", cls: "bg-amber-500/10 text-amber-300 border-amber-500/30" },
  approved: { label: "✅ Approved",        cls: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30" },
  rejected: { label: "❌ Not approved",    cls: "bg-red-500/10 text-red-300 border-red-500/30" },
};

/* ──────────────────────────────────────────────────────────────
   Helpers
   ────────────────────────────────────────────────────────────── */

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function isLong(text: string) {
  return text.length > 280 || text.split("\n").length > 6;
}

/** Author name: profile table first, then auth metadata, then email prefix. */
async function resolveAuthorName(user: User): Promise<string> {
  // Assumes a `profiles` table keyed by auth user id. Adjust column names if yours differ.
  const { data } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const name =
    (data as any)?.full_name ||
    (data as any)?.name ||
    (data as any)?.username ||
    meta.full_name ||
    meta.name ||
    user.email?.split("@")[0] ||
    "Anonymous";
  return String(name).trim() || "Anonymous";
}

/* ──────────────────────────────────────────────────────────────
   Page
   ────────────────────────────────────────────────────────────── */

export default function VoicePage() {
  const router = useRouter();

  const [user,           setUser]           = useState<{ id: string; name: string } | null>(null);
  const [checkedAuth,    setCheckedAuth]    = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);

  const [tab, setTab] = useState<Tab>("read");

  /* ── Write form ──────────────────────────────────────────────── */
  const [category,       setCategory]       = useState<CategoryKey>("story");
  const [title,          setTitle]          = useState("");
  const [content,        setContent]        = useState("");
  const [language,       setLanguage]       = useState<Language>("Hindi");
  const [orgName,        setOrgName]        = useState("");
  const [coverFile,      setCoverFile]      = useState<File | null>(null);
  const [coverPreview,   setCoverPreview]   = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting,     setSubmitting]     = useState(false);
  const [error,          setError]          = useState("");
  const [success,        setSuccess]        = useState(false);

  /* ── Public feed ─────────────────────────────────────────────── */
  const [filter,      setFilter]      = useState<"all" | CategoryKey>("all");
  const [posts,       setPosts]       = useState<VoicePost[]>([]);
  const [likeCounts,  setLikeCounts]  = useState<Record<string, number>>({});
  const [likedIds,    setLikedIds]    = useState<Set<string>>(new Set());
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError,   setFeedError]   = useState("");
  const [hasMore,     setHasMore]     = useState(false);
  const [expanded,    setExpanded]    = useState<Set<string>>(new Set());
  const feedReq  = useRef(0);
  const likeBusy = useRef<Set<string>>(new Set());

  /* ── My submissions ──────────────────────────────────────────── */
  const [myPosts,     setMyPosts]     = useState<VoicePost[]>([]);
  const [mineLoading, setMineLoading] = useState(false);
  const [mineError,   setMineError]   = useState("");

  /* ── Auth check ──────────────────────────────────────────────── */
  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { user: authUser } } = await supabase.auth.getUser();
      if (!active) return;
      if (authUser) {
        const name = await resolveAuthorName(authUser);
        if (!active) return;
        setUser({ id: authUser.id, name });
      }
      setCheckedAuth(true);
    })();
    return () => { active = false; };
  }, []);

  /* ── Feed loading ────────────────────────────────────────────── */
  async function loadFeed(from: number) {
    const reqId = ++feedReq.current;
    setFeedLoading(true);
    setFeedError("");

    let q = supabase
      .from("voice_posts")
      .select("*")
      .eq("status", "approved")
      .order("created_at", { ascending: false })
      .range(from, from + PAGE_SIZE - 1);
    if (filter !== "all") q = q.eq("category", filter);

    const { data, error: qErr } = await q;
    if (reqId !== feedReq.current) return; // a newer request replaced this one

    if (qErr) {
      setFeedError("Couldn't load writing right now. Please try again.");
      setFeedLoading(false);
      return;
    }

    const rows = (data ?? []) as VoicePost[];
    const counts: Record<string, number> = {};
    const mine = new Set<string>();

    if (rows.length > 0) {
      const { data: likeRows } = await supabase
        .from("voice_likes")
        .select("post_id, user_id")
        .in("post_id", rows.map(r => r.id));
      if (reqId !== feedReq.current) return;
      (likeRows ?? []).forEach((l: { post_id: string; user_id: string }) => {
        counts[l.post_id] = (counts[l.post_id] || 0) + 1;
        if (user && l.user_id === user.id) mine.add(l.post_id);
      });
    }

    setPosts(prev => (from === 0 ? rows : [...prev, ...rows]));
    setLikeCounts(prev => (from === 0 ? counts : { ...prev, ...counts }));
    setLikedIds(prev => (from === 0 ? mine : new Set([...prev, ...mine])));
    setHasMore(rows.length === PAGE_SIZE);
    setFeedLoading(false);
  }

  useEffect(() => {
    if (!checkedAuth) return;
    loadFeed(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkedAuth, filter, user?.id]);

  /* ── My submissions loading ──────────────────────────────────── */
  async function loadMine() {
    if (!user) return;
    setMineLoading(true);
    setMineError("");
    const { data, error: qErr } = await supabase
      .from("voice_posts")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (qErr) setMineError("Couldn't load your writing right now. Please try again.");
    else setMyPosts((data ?? []) as VoicePost[]);
    setMineLoading(false);
  }

  useEffect(() => {
    if (tab === "mine" && user) loadMine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, user?.id]);

  /* ── Tab switching (write / mine need login) ─────────────────── */
  function openTab(next: Tab) {
    if ((next === "write" || next === "mine") && checkedAuth && !user) {
      setShowLoginModal(true);
      return;
    }
    setTab(next);
  }

  /* ── Likes ───────────────────────────────────────────────────── */
  async function toggleLike(postId: string) {
    if (!user) { setShowLoginModal(true); return; }
    if (likeBusy.current.has(postId)) return;
    likeBusy.current.add(postId);

    const wasLiked = likedIds.has(postId);

    // Optimistic update
    setLikedIds(prev => {
      const next = new Set(prev);
      wasLiked ? next.delete(postId) : next.add(postId);
      return next;
    });
    setLikeCounts(prev => ({ ...prev, [postId]: Math.max(0, (prev[postId] || 0) + (wasLiked ? -1 : 1)) }));

    const { error: likeErr } = wasLiked
      ? await supabase.from("voice_likes").delete().eq("post_id", postId).eq("user_id", user.id)
      : await supabase.from("voice_likes").insert({ post_id: postId, user_id: user.id });

    // 23505 = already liked (unique violation): the UI state is already correct
    if (likeErr && likeErr.code !== "23505") {
      setLikedIds(prev => {
        const next = new Set(prev);
        wasLiked ? next.add(postId) : next.delete(postId);
        return next;
      });
      setLikeCounts(prev => ({ ...prev, [postId]: Math.max(0, (prev[postId] || 0) + (wasLiked ? 1 : -1)) }));
    }
    likeBusy.current.delete(postId);
  }

  function toggleExpanded(id: string) {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  /* ── Cover image ─────────────────────────────────────────────── */
  function handleCoverChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_IMAGE_MB * 1024 * 1024) { setError(`Image must be under ${MAX_IMAGE_MB} MB.`); return; }
    setCoverFile(file);
    setCoverPreview(URL.createObjectURL(file));
    setError("");
  }

  function removeCover() {
    setCoverFile(null);
    setCoverPreview("");
  }

  async function uploadCover(): Promise<string | null> {
    if (!coverFile) return null;
    const cloudName    = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

    if (!cloudName || !uploadPreset) {
      setError("Image upload isn't configured. Remove the image to submit without a cover.");
      return null;
    }

    setUploadingImage(true);
    try {
      let fileToUpload: File = coverFile;
      if (coverFile.size > 500 * 1024) {
        fileToUpload = await imageCompression(coverFile, {
          maxSizeMB: 0.5,
          useWebWorker: true,
          initialQuality: 0.75,
        });
      }

      const form = new FormData();
      form.append("file", fileToUpload);
      form.append("upload_preset", uploadPreset);
      form.append("folder", "gwaliorhub/voice");

      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
        method: "POST",
        body: form,
      });
      if (!res.ok) {
        console.error("Cloudinary upload error:", res.status, await res.text());
        throw new Error(`Cloudinary upload failed (${res.status})`);
      }
      const data = await res.json();
      return data.secure_url as string;
    } catch (err) {
      console.error(err);
      setError("Cover image upload failed. Try again, or remove the image to submit without it.");
      return null;
    } finally {
      setUploadingImage(false);
    }
  }

  /* ── Submit ──────────────────────────────────────────────────── */
  function resetForm() {
    setCategory("story");
    setTitle(""); setContent(""); setLanguage("Hindi"); setOrgName("");
    setCoverFile(null); setCoverPreview("");
    setSuccess(false); setError("");
  }

  async function handleSubmit() {
    setError("");
    if (!user) { setShowLoginModal(true); return; }

    const t = title.trim();
    const c = content.trim();
    if (!t) { setError("Please add a title."); return; }
    if (c.length < CONTENT_MIN) { setError(`Your writing needs at least ${CONTENT_MIN} characters.`); return; }

    setSubmitting(true);

    let coverUrl: string | null = null;
    if (coverFile) {
      coverUrl = await uploadCover();
      // Don't submit if the chosen cover failed to upload.
      if (!coverUrl) { setSubmitting(false); return; }
    }

    // Local Impact can be posted under an organisation / initiative name
    const org = category === "local_impact" ? orgName.trim() : "";
    const authorName = org || user.name;

    const { error: insertError } = await supabase.from("voice_posts").insert({
      user_id:     user.id,
      author_name: authorName,
      title:       t,
      content:     c,
      category,
      language,
      cover_image: coverUrl,
      status:      "pending",
    });

    setSubmitting(false);
    if (insertError) { setError(insertError.message); return; }
    setSuccess(true);
  }

  /* ──────────────────────────────────────────────────────────────
     Shared UI pieces
  ────────────────────────────────────────────────────────────── */

  const loginModal = showLoginModal && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
      <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#15101f] shadow-2xl p-6 text-center">
        <div className="w-14 h-14 mx-auto rounded-full bg-gradient-to-br from-pink-500 to-orange-500 flex items-center justify-center text-2xl mb-4">🔒</div>
        <h3 className="text-white font-semibold text-lg">Login required</h3>
        <p className="text-slate-400 text-sm mt-2">Log in to write, like and see your submissions.</p>
        <div className="flex flex-col gap-2 mt-5">
          <button onClick={() => router.push("/auth")}
            className="w-full px-5 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-orange-500 text-white font-semibold text-sm hover:opacity-90 transition-opacity">
            Go to Login
          </button>
          <button onClick={() => setShowLoginModal(false)}
            className="w-full px-5 py-2.5 rounded-xl bg-white/5 text-slate-300 text-sm border border-white/10 hover:border-white/20 transition-colors">
            Keep browsing
          </button>
        </div>
      </div>
    </div>
  );

  /* ── Loading (auth check) ────────────────────────────────────── */
  if (!checkedAuth) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20">
          <div className="w-12 h-12 rounded-full border-2 border-transparent animate-spin"
            style={{ borderTopColor: "#a78bfa", borderRightColor: "#ec4899" }} />
        </div>
      </DashboardLayout>
    );
  }

  /* ──────────────────────────────────────────────────────────────
     Main render
  ────────────────────────────────────────────────────────────── */
  return (
    <DashboardLayout>
      {loginModal}

      <div className="max-w-2xl mx-auto px-4 space-y-6 pb-10">

        {/* Header */}
        <div className="rounded-3xl bg-gradient-to-r from-pink-600/20 via-purple-600/20 to-indigo-600/20 border border-white/10 p-7">
          <h1 className="text-3xl font-bold text-white">✍️ Share Your Voice</h1>
          <p className="text-purple-200 mt-1 text-sm">Every story deserves to be heard. Share yours with Gwalior.</p>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-2 text-xs font-medium flex-wrap">
          {([
            { key: "read",  label: "📚 Read" },
            { key: "write", label: "✍️ Write" },
            { key: "mine",  label: "🗂️ My Writing" },
          ] as { key: Tab; label: string }[]).map(t => (
            <button key={t.key} onClick={() => openTab(t.key)}
              className={`px-4 py-2 rounded-full border transition-all ${
                tab === t.key
                  ? "bg-gradient-to-r from-pink-500 to-orange-500 text-white border-transparent"
                  : "bg-white/5 text-slate-400 border-white/10 hover:border-white/20 hover:text-white"
              }`}>
              {t.label}
            </button>
          ))}
        </div>

        {/* ══════════════ READ ══════════════ */}
        {tab === "read" && (
          <div className="space-y-5">
            {/* Category filter */}
            <div className="flex gap-2 flex-wrap">
              {(["all", ...CATEGORY_KEYS] as ("all" | CategoryKey)[]).map(k => (
                <button key={k} onClick={() => setFilter(k)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                    filter === k
                      ? "bg-gradient-to-r from-pink-500 to-orange-500 text-white border-transparent"
                      : "bg-white/[0.04] text-slate-400 border-white/10 hover:border-pink-500/30 hover:text-white"
                  }`}>
                  {k === "all" ? "All" : `${CATEGORIES[k].icon} ${CATEGORIES[k].label}`}
                </button>
              ))}
            </div>

            {feedError && (
              <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                {feedError}
              </div>
            )}

            {/* Posts */}
            {posts.map(post => {
              const def   = CATEGORIES[post.category];
              const open  = expanded.has(post.id);
              const long  = isLong(post.content);
              const liked = likedIds.has(post.id);
              return (
                <article key={post.id}
                  className="rounded-3xl border border-white/10 bg-white/[0.04] overflow-hidden">
                  {post.cover_image && (
                    <img src={post.cover_image} alt="" className="w-full max-h-64 object-cover" />
                  )}
                  <div className="p-5 space-y-3">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="px-3 py-1 rounded-full bg-white/10 text-white">{def.icon} {def.label}</span>
                      <span className="px-3 py-1 rounded-full bg-white/5 text-slate-400 border border-white/10">{post.language}</span>
                    </div>

                    <div>
                      <h3 className="text-white font-semibold text-lg leading-snug">{post.title}</h3>
                      <p className="text-slate-500 text-xs mt-1">
                        by <span className="text-purple-300">{post.author_name}</span> · {formatDate(post.created_at)}
                      </p>
                    </div>

                    <p className={`text-slate-300 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      long && !open ? "line-clamp-6" : ""
                    }`}>
                      {post.content}
                    </p>

                    {long && (
                      <button onClick={() => toggleExpanded(post.id)}
                        className="text-xs font-semibold text-pink-400 hover:text-pink-300 transition-colors">
                        {open ? "Show less" : "Read more"}
                      </button>
                    )}

                    <div className="pt-1">
                      <button onClick={() => toggleLike(post.id)}
                        aria-pressed={liked}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all ${
                          liked
                            ? "bg-pink-500/15 text-pink-300 border-pink-500/40"
                            : "bg-white/[0.04] text-slate-400 border-white/10 hover:border-pink-500/30 hover:text-pink-300"
                        }`}>
                        <span>{liked ? "❤️" : "🤍"}</span>
                        <span>{likeCounts[post.id] || 0}</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}

            {/* Loading / empty / more */}
            {feedLoading && (
              <div className="flex items-center justify-center py-8">
                <div className="w-8 h-8 rounded-full border-2 border-transparent animate-spin"
                  style={{ borderTopColor: "#a78bfa", borderRightColor: "#ec4899" }} />
              </div>
            )}

            {!feedLoading && !feedError && posts.length === 0 && (
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-10 text-center">
                <p className="text-4xl mb-3">🪶</p>
                <p className="text-white font-semibold">Nothing published here yet</p>
                <p className="text-slate-500 text-sm mt-1">Be the first to share something with Gwalior.</p>
                <button onClick={() => openTab("write")}
                  className="mt-5 px-6 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-orange-500 text-white font-semibold text-sm hover:opacity-90 transition-opacity">
                  Write something
                </button>
              </div>
            )}

            {!feedLoading && hasMore && (
              <button onClick={() => loadFeed(posts.length)}
                className="w-full px-6 py-3 rounded-xl bg-white/5 text-slate-300 text-sm border border-white/10 hover:border-white/20 transition-colors">
                Load more
              </button>
            )}
          </div>
        )}

        {/* ══════════════ WRITE ══════════════ */}
        {tab === "write" && user && (
          success ? (
            <div className="rounded-3xl border border-emerald-500/20 bg-emerald-500/5 p-10 text-center">
              <p className="text-5xl mb-4">✅</p>
              <h2 className="text-2xl font-bold text-white">Submitted for Review</h2>
              <p className="text-slate-400 text-sm mt-2">
                Your writing will appear on Gwalior Voice once an admin approves it.
                You can follow its status under My Writing.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center mt-6">
                <button onClick={resetForm}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-orange-500 text-white font-semibold text-sm hover:opacity-90 transition-opacity">
                  Write Another
                </button>
                <button onClick={() => { resetForm(); setTab("mine"); }}
                  className="px-6 py-2.5 rounded-xl bg-white/5 text-slate-300 text-sm border border-white/10 hover:border-white/20 transition-colors">
                  View My Writing
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl border border-pink-500/20 bg-gradient-to-br from-pink-500/10 via-purple-500/10 to-indigo-500/10 p-5 space-y-5">

              {error && (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                  {error}
                </div>
              )}

              {/* Category */}
              <Field label="Writing category">
                <div className="grid grid-cols-2 gap-3 mt-2">
                  {CATEGORY_KEYS.map(k => (
                    <button key={k} type="button" onClick={() => setCategory(k)}
                      className={`rounded-2xl border p-4 text-left transition-all ${
                        category === k
                          ? "border-pink-500/50 bg-pink-500/10"
                          : "border-white/10 bg-white/[0.04] hover:border-pink-500/30 hover:bg-white/[0.07]"
                      }`}>
                      <span className="text-2xl">{CATEGORIES[k].icon}</span>
                      <p className="mt-2 text-white font-semibold text-sm">{CATEGORIES[k].label}</p>
                    </button>
                  ))}
                </div>
              </Field>

              {/* Organisation / initiative (Local Impact only) */}
              {category === "local_impact" && (
                <Field label="Organisation or initiative name">
                  <input value={orgName} maxLength={ORG_NAME_MAX}
                    onChange={e => setOrgName(e.target.value)}
                    placeholder="e.g. a Gwalior NGO, club or community drive (optional)"
                    className="form-inp" />
                  <p className="text-xs text-slate-500 mt-1.5">
                    Shown as the author. Leave empty to post under your own name.
                  </p>
                </Field>
              )}

              {/* Title */}
              <Field label="Writing title *">
                <input value={title} maxLength={TITLE_MAX}
                  onChange={e => setTitle(e.target.value)}
                  placeholder={CATEGORIES[category].titlePlaceholder}
                  className="form-inp" />
              </Field>

              {/* Content */}
              <Field label="Your writing *">
                <textarea rows={10} value={content} maxLength={CONTENT_MAX}
                  onChange={e => setContent(e.target.value)}
                  placeholder={CATEGORIES[category].contentPlaceholder}
                  className="form-inp resize-y leading-relaxed" />
                <p className="text-xs text-slate-600 mt-1.5 text-right">
                  {content.length} / {CONTENT_MAX}
                </p>
              </Field>

              {/* Language */}
              <Field label="Language">
                <div className="flex gap-2 flex-wrap mt-2">
                  {LANGUAGES.map(l => (
                    <button key={l} type="button" onClick={() => setLanguage(l)}
                      className={`px-4 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                        language === l
                          ? "bg-gradient-to-r from-pink-500 to-orange-500 text-white border-transparent"
                          : "bg-white/[0.04] text-slate-400 border-white/10 hover:border-pink-500/30 hover:text-white"
                      }`}>
                      {l}
                    </button>
                  ))}
                </div>
              </Field>

              {/* Cover image */}
              <Field label="Cover image (optional)">
                {coverPreview ? (
                  <div className="relative mt-2">
                    <img src={coverPreview} alt="Cover preview" className="w-full max-h-56 object-cover rounded-xl" />
                    <button onClick={removeCover} type="button" aria-label="Remove cover image"
                      className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 transition-colors text-sm">
                      ✕
                    </button>
                  </div>
                ) : (
                  <label className="mt-2 flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/15 bg-black/20 py-8 cursor-pointer hover:border-purple-500/40 transition-colors">
                    <span className="text-3xl">🖼️</span>
                    <span className="text-sm text-slate-400">Upload an image</span>
                    <span className="text-xs text-slate-600">JPG / PNG / WebP · max {MAX_IMAGE_MB} MB</span>
                    <input type="file" accept="image/*" className="hidden" onChange={handleCoverChange} />
                  </label>
                )}
              </Field>

              {/* Submit */}
              <div className="space-y-2">
                <button
                  onClick={handleSubmit}
                  disabled={submitting || uploadingImage || !title.trim() || content.trim().length < CONTENT_MIN}
                  className="w-full px-6 py-3.5 rounded-xl bg-gradient-to-r from-pink-500 to-orange-500 text-white font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed hover:opacity-90 transition-opacity flex items-center justify-center gap-2"
                >
                  {(submitting || uploadingImage) && (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  )}
                  {uploadingImage ? "Uploading image..." : submitting ? "Submitting..." : "Submit for Review"}
                </button>
                <p className="text-xs text-slate-500 text-center">
                  Posting as <span className="text-slate-300">
                    {category === "local_impact" && orgName.trim() ? orgName.trim() : user.name}
                  </span>. Writing is reviewed before it goes live on Gwalior Voice.
                </p>
              </div>
            </div>
          )
        )}

        {/* ══════════════ MY WRITING ══════════════ */}
        {tab === "mine" && user && (
          <div className="space-y-4">
            {mineError && (
              <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                {mineError}
              </div>
            )}

            {mineLoading && (
              <div className="flex items-center justify-center py-8">
                <div className="w-8 h-8 rounded-full border-2 border-transparent animate-spin"
                  style={{ borderTopColor: "#a78bfa", borderRightColor: "#ec4899" }} />
              </div>
            )}

            {!mineLoading && !mineError && myPosts.length === 0 && (
              <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-10 text-center">
                <p className="text-4xl mb-3">📝</p>
                <p className="text-white font-semibold">You haven't submitted anything yet</p>
                <p className="text-slate-500 text-sm mt-1">Your pending, approved and rejected writing will show up here.</p>
                <button onClick={() => setTab("write")}
                  className="mt-5 px-6 py-2.5 rounded-xl bg-gradient-to-r from-pink-500 to-orange-500 text-white font-semibold text-sm hover:opacity-90 transition-opacity">
                  Write something
                </button>
              </div>
            )}

            {myPosts.map(post => {
              const def    = CATEGORIES[post.category];
              const status = STATUS_STYLE[post.status];
              return (
                <article key={post.id}
                  className="rounded-3xl border border-white/10 bg-white/[0.04] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="px-3 py-1 rounded-full bg-white/10 text-white">{def.icon} {def.label}</span>
                      <span className="px-3 py-1 rounded-full bg-white/5 text-slate-400 border border-white/10">{post.language}</span>
                    </div>
                    <span className={`px-3 py-1 rounded-full border text-xs font-semibold ${status.cls}`}>
                      {status.label}
                    </span>
                  </div>

                  <div className="flex gap-4">
                    {post.cover_image && (
                      <img src={post.cover_image} alt="" className="w-20 h-20 rounded-xl object-cover shrink-0" />
                    )}
                    <div className="min-w-0">
                      <h3 className="text-white font-semibold leading-snug">{post.title}</h3>
                      <p className="text-slate-500 text-xs mt-1">
                        {post.author_name} · {formatDate(post.created_at)}
                      </p>
                      <p className="text-slate-400 text-sm mt-2 line-clamp-3 whitespace-pre-wrap break-words">
                        {post.content}
                      </p>
                    </div>
                  </div>

                  {post.status === "pending" && (
                    <p className="text-xs text-slate-500">An admin will review this soon. It isn't visible to others yet.</p>
                  )}
                  {post.status === "rejected" && (
                    <p className="text-xs text-red-300/80">
                      This wasn't approved for Gwalior Voice, so it isn't public. You can write a revised version and submit it again.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>

      <style>{`
        .form-inp {
          width: 100%;
          margin-top: 0.5rem;
          border-radius: 0.75rem;
          background: rgba(0,0,0,0.2);
          border: 1px solid rgba(255,255,255,0.1);
          padding: 0.75rem 1rem;
          color: white;
          font-size: 0.875rem;
          outline: none;
          transition: border-color 0.2s;
        }
        .form-inp::placeholder { color: rgba(148,163,184,0.5); }
        .form-inp:focus { border-color: rgba(168,85,247,0.5); }
      `}</style>
    </DashboardLayout>
  );
}

/* ── Shared field wrapper ─────────────────────────────────────── */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wide">{label}</label>
      {children}
    </div>
  );
}
