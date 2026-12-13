"use client";

import { useEffect, useMemo, useState, type FormEvent, type ChangeEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import type { ElementType } from "react";
import {
  Search, Plus, X, MapPin, Phone, MessageCircle, BriefcaseBusiness,
  Wrench, GraduationCap, Car, Camera, Sparkles, PartyPopper, House,
  ShieldCheck, LoaderCircle, CheckCircle2, Filter, ImagePlus, ArrowRight,
} from "lucide-react";
import imageCompression from "browser-image-compression";
import DashboardLayout from "@/components/DashboardLayout";
import { supabase } from "@/lib/supabase";

type Service = {
  id: string;
  provider_name: string;
  service_name: string;
  category: string;
  subcategory: string | null;
  description: string | null;
  phone: string;
  whatsapp: string | null;
  locality: string;
  full_address: string | null;
  image_url: string | null;
  is_verified: boolean;
  status: string;
  created_at: string;
};

const CATEGORIES: Record<string, string[]> = {
  "Home Services": ["Electrician", "Plumber", "Carpenter", "Painter", "Cleaning", "AC Repair", "Other"],
  Education: ["Home Tutor", "Coaching", "Computer Classes", "Music Classes", "Dance Classes", "Other"],
  "Repair Services": ["Mobile Repair", "Laptop Repair", "Computer Repair", "Refrigerator Repair", "Washing Machine Repair", "Other"],
  Automobile: ["Car Mechanic", "Bike Mechanic", "Car Wash", "Tyre Repair", "Vehicle Services", "Other"],
  Photography: ["Photographer", "Videographer", "Wedding Photography", "Product Photography", "Other"],
  "Personal Care": ["Salon", "Makeup Artist", "Beauty Services", "Mehndi Artist", "Other"],
  Professional: ["CA", "Lawyer", "Graphic Designer", "Web Developer", "Architect", "Other"],
  "Event Services": ["Caterer", "Decorator", "Tent House", "DJ", "Event Planner", "Other"],
};

const CATEGORY_ICONS: Record<string, ElementType> = {
  "Home Services": House,
  Education: GraduationCap,
  "Repair Services": Wrench,
  Automobile: Car,
  Photography: Camera,
  "Personal Care": Sparkles,
  Professional: BriefcaseBusiness,
  "Event Services": PartyPopper,
};

const POPULAR_AREAS = [
  "Lashkar", "Morar", "Thatipur", "City Centre", "Gole Ka Mandir",
  "Phool Bagh", "Govindpuri", "DD Nagar", "Hazira", "Padav","others",
];

const INITIAL_FORM = {
  provider_name: "",
  service_name: "",
  category: "",
  subcategory: "",
  description: "",
  phone: "",
  whatsapp: "",
  locality: "",
  full_address: "",
};

function whatsappNumber(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

export default function ServicesPage() {
  const router = useRouter();

  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [areaFilter, setAreaFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [subcategoryFilter, setSubcategoryFilter] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");          // shown inside the form modal
  const [pageError, setPageError] = useState("");  // shown on the page (e.g. load failures)
  const [success, setSuccess] = useState("");

  async function loadServices() {
    setLoading(true);
    setPageError("");
    const { data, error: fetchError } = await supabase
      .from("services")
      .select("*")
      .eq("status", "approved")
      .order("created_at", { ascending: false });

    if (fetchError) {
      console.error("Services loading error:", fetchError);
      setPageError("Services could not be loaded. Please refresh and try again.");
    } else {
      setServices((data || []) as Service[]);
    }
    setLoading(false);
  }

  useEffect(() => {
    void loadServices();
  }, []);

  // Revokes the previous blob URL whenever the preview changes or the page unmounts
  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview);
    };
  }, [imagePreview]);

  // Modal: close on Escape and lock background scroll while it is open
  useEffect(() => {
    if (!showForm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) closeForm();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [showForm, submitting]);

  const areas = useMemo(
    () => [...new Set([...POPULAR_AREAS, ...services.map((s) => s.locality).filter(Boolean)])].sort(),
    [services]
  );

  const availableSubcategories = useMemo(() => {
    if (categoryFilter) return CATEGORIES[categoryFilter] || [];
    return [...new Set(services.map((s) => s.subcategory).filter((v): v is string => Boolean(v)))].sort();
  }, [categoryFilter, services]);

  const filteredServices = useMemo(() => {
    const term = search.trim().toLowerCase();
    return services.filter((service) => {
      const searchable = [
        service.provider_name, service.service_name, service.category,
        service.subcategory || "", service.description || "", service.locality,
      ].join(" ").toLowerCase();

      return (!term || searchable.includes(term))
        && (!areaFilter || service.locality.toLowerCase() === areaFilter.toLowerCase())
        && (!categoryFilter || service.category === categoryFilter)
        && (!subcategoryFilter || service.subcategory === subcategoryFilter);
    });
  }, [services, search, areaFilter, categoryFilter, subcategoryFilter]);

  function updateForm<K extends keyof typeof INITIAL_FORM>(key: K, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function clearFilters() {
    setSearch("");
    setAreaFilter("");
    setCategoryFilter("");
    setSubcategoryFilter("");
  }

  function openForm() {
    setError("");
    setSuccess("");
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setError("");
  }

  function handleImageChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setError("Please select an image file.");
      event.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Image must be under 5 MB.");
      event.target.value = "";
      return;
    }

    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setError("");
  }

  async function uploadServiceImage(): Promise<string | null> {
    if (!imageFile) return null;

    const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
    const uploadPreset = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

    if (!cloudName || !uploadPreset) {
      throw new Error("Cloudinary is not configured. Check your NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME and NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET environment variables.");
    }

    setUploadingImage(true);
    try {
      let fileToUpload = imageFile;

      if (imageFile.size > 500 * 1024) {
        fileToUpload = await imageCompression(imageFile, {
          maxSizeMB: 0.5,
          useWebWorker: true,
          initialQuality: 0.75,
        });
      }

      const body = new FormData();
      body.append("file", fileToUpload);
      body.append("upload_preset", uploadPreset);
      body.append("folder", "gwaliorhub/services");

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
        { method: "POST", body }
      );

      if (!response.ok) {
        const details = await response.text();
        console.error("Cloudinary upload error:", response.status, details);
        throw new Error("Image upload failed. Please try another image.");
      }

      const result = await response.json();
      return result.secure_url as string;
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!form.category || !form.subcategory) {
      setError("Please select a category and subcategory.");
      return;
    }

    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError || !authData.user) {
      setError("Please log in before adding your service.");
      return;
    }

    setSubmitting(true);

    try {
      const imageUrl = imageFile ? await uploadServiceImage() : null;

      const { error: insertError } = await supabase.from("services").insert({
        provider_name: form.provider_name.trim(),
        service_name: form.service_name.trim(),
        category: form.category,
        subcategory: form.subcategory,
        description: form.description.trim() || null,
        phone: form.phone.trim(),
        whatsapp: form.whatsapp.trim() || form.phone.trim(),
        locality: form.locality.trim(),
        full_address: form.full_address.trim() || null,
        image_url: imageUrl,
        submitted_by: authData.user.id,
        status: "pending",
        is_verified: false,
      });

      if (insertError) throw insertError;

      setForm(INITIAL_FORM);
      setImageFile(null);
      setImagePreview(""); // the effect above revokes the old blob URL
      setShowForm(false);
      setSuccess("Your service has been submitted for review. It will appear in the directory after admin approval.");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      console.error("Service submission error:", err);
      setError(err instanceof Error ? err.message : "Unable to submit your service. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <DashboardLayout>
      {/* DashboardLayout already renders <main>, so this is a <div> to avoid nested <main> */}
      <div className="min-h-screen bg-[#0b0712] text-white">
        {/* Hero */}
        <section className="relative isolate overflow-hidden border-b border-white/10">
          <div className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,rgba(219,39,119,0.22),transparent_48%),radial-gradient(ellipse_at_top_right,rgba(124,58,237,0.22),transparent_50%)]" />
          <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 md:py-16">
            <div className="mx-auto max-w-3xl text-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-pink-400/20 bg-pink-500/10 px-4 py-2 text-xs font-semibold tracking-wide text-pink-200">
                <BriefcaseBusiness size={15} /> GWALIOR LOCAL SERVICES
              </span>
              <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-5xl">
                Find the right service
                <span className="block bg-gradient-to-r from-pink-400 via-purple-300 to-orange-300 bg-clip-text text-transparent">
                  in Gwalior
                </span>
              </h1>
              <p className="mx-auto mt-4 max-w-xl text-sm leading-7 text-slate-400 sm:text-base">
                Discover local professionals, explore services by area and contact providers directly.
              </p>
              <button
                onClick={openForm}
                className="mt-7 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-500 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-pink-900/20 transition hover:brightness-110"
              >
                <Plus size={18} /> Add Your Service
              </button>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          {success && (
            <div className="mb-6 flex items-start gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4 text-sm text-emerald-200">
              <CheckCircle2 size={20} className="shrink-0" />
              <span>{success}</span>
              <button onClick={() => setSuccess("")} className="ml-auto" aria-label="Dismiss"><X size={18} /></button>
            </div>
          )}

          {pageError && (
            <div className="mb-6 flex items-start gap-3 rounded-2xl border border-red-400/20 bg-red-500/10 p-4 text-sm text-red-200">
              <span>{pageError}</span>
              <button onClick={() => void loadServices()} className="ml-auto shrink-0 font-semibold underline">Retry</button>
            </div>
          )}

          {/* Search + filters */}
          <section className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#1b1128] to-[#100c19] p-4 shadow-xl shadow-black/20 sm:p-6">
            <div className="mb-4">
              <h2 className="text-xl font-bold">Explore Services</h2>
              <p className="mt-1 text-sm text-slate-400">Search by service, provider, category or locality.</p>
            </div>

            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" size={19} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="What service are you looking for?"
                className="form-inp !mt-0 !rounded-2xl !py-4 !pl-12"
              />
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <FilterSelect label="Area / Locality" value={areaFilter} onChange={setAreaFilter} options={areas} placeholder="All areas" />
              <FilterSelect
                label="Category"
                value={categoryFilter}
                onChange={(value) => { setCategoryFilter(value); setSubcategoryFilter(""); }}
                options={Object.keys(CATEGORIES)}
                placeholder="All categories"
              />
              <FilterSelect label="Subcategory" value={subcategoryFilter} onChange={setSubcategoryFilter} options={availableSubcategories} placeholder="All subcategories" disabled={!availableSubcategories.length} />
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-400"><Filter size={13} className="mr-1 inline" /> {filteredServices.length} services found</p>
              <button onClick={clearFilters} className="text-xs font-semibold text-pink-300 transition hover:text-orange-300">Clear all filters</button>
            </div>
          </section>

          {/* Category shortcuts */}
          <section className="mt-9">
            <div className="mb-4 flex items-end justify-between">
              <div>
                <h2 className="text-xl font-bold">Browse by Category</h2>
                <p className="mt-1 text-xs text-slate-500">Choose a category to narrow your search.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {Object.keys(CATEGORIES).map((category) => {
                const Icon = CATEGORY_ICONS[category];
                const active = categoryFilter === category;
                return (
                  <button
                    key={category}
                    onClick={() => { setCategoryFilter(active ? "" : category); setSubcategoryFilter(""); }}
                    className={`group flex min-h-28 flex-col items-center justify-center gap-3 rounded-2xl border p-3 text-center transition ${
                      active
                        ? "border-pink-400/50 bg-gradient-to-br from-pink-500/20 to-purple-500/20 text-white"
                        : "border-white/10 bg-white/[0.035] text-slate-300 hover:border-purple-400/40 hover:bg-white/[0.07]"
                    }`}
                  >
                    <span className={`rounded-xl p-3 ${active ? "bg-pink-500/20 text-pink-200" : "bg-purple-500/10 text-purple-200 group-hover:text-pink-200"}`}>
                      <Icon size={22} />
                    </span>
                    <span className="text-xs font-semibold">{category}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Listings */}
          <section className="mt-10">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">Available Service Providers</h2>
                <p className="mt-1 text-xs text-slate-500">Contact providers directly by phone or WhatsApp.</p>
              </div>
              <button onClick={openForm} className="inline-flex items-center gap-1.5 text-sm font-semibold text-pink-300 hover:text-orange-300">
                List your service <ArrowRight size={15} />
              </button>
            </div>

            {loading ? (
              <div className="flex min-h-48 items-center justify-center gap-3 text-sm text-slate-400">
                <LoaderCircle className="animate-spin text-pink-400" /> Loading services...
              </div>
            ) : filteredServices.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.025] px-5 py-16 text-center">
                <BriefcaseBusiness size={38} className="mx-auto mb-4 text-slate-600" />
                <h3 className="text-lg font-bold">No services found</h3>
                <p className="mt-2 text-sm text-slate-500">Try changing your filters or be the first to add this service.</p>
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <button onClick={clearFilters} className="rounded-xl border border-white/10 px-4 py-2.5 text-sm text-slate-300 hover:bg-white/5">Clear filters</button>
                  <button onClick={openForm} className="rounded-xl bg-gradient-to-r from-pink-500 to-orange-500 px-4 py-2.5 text-sm font-semibold">Add your service</button>
                </div>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {filteredServices.map((service) => (
                  <article key={service.id} className="group overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#1a1325] to-[#100d18] transition hover:-translate-y-1 hover:border-purple-400/30 hover:shadow-xl hover:shadow-purple-950/20">
                    {service.image_url ? (
                      <div className="h-44 overflow-hidden bg-black/20">
                        <img src={service.image_url} alt={service.provider_name} className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
                      </div>
                    ) : (
                      <div className="flex h-32 items-center justify-center bg-gradient-to-br from-pink-500/10 via-purple-500/10 to-orange-500/10">
                        <BriefcaseBusiness size={38} className="text-purple-200/70" />
                      </div>
                    )}

                    <div className="p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-base font-bold text-white">{service.provider_name}</h3>
                          <p className="mt-1 text-sm font-medium text-pink-300">{service.service_name}</p>
                        </div>
                        {service.is_verified && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-300">
                            <ShieldCheck size={12} /> Verified
                          </span>
                        )}
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2">
                        <span className="rounded-full border border-purple-400/15 bg-purple-500/10 px-3 py-1 text-[11px] text-purple-200">{service.category}</span>
                        {service.subcategory && <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] text-slate-300">{service.subcategory}</span>}
                      </div>

                      <p className="mt-3 flex items-center gap-2 text-xs text-slate-400">
                        <MapPin size={14} className="shrink-0 text-orange-300" /> {service.locality}
                      </p>
                      {service.description && <p className="mt-3 line-clamp-2 text-sm leading-6 text-slate-400">{service.description}</p>}

                      <div className="mt-5 grid grid-cols-2 gap-2 border-t border-white/10 pt-4">
                        <a href={`tel:${service.phone.replace(/[^\d+]/g, "")}`} className="flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 py-3 text-sm font-semibold text-white transition hover:border-purple-400/30 hover:bg-purple-500/10">
                          <Phone size={16} /> Call
                        </a>
                        <a href={`https://wa.me/${whatsappNumber(service.whatsapp || service.phone)}`} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-xl border border-emerald-400/20 bg-emerald-500/10 py-3 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-500/20">
                          <MessageCircle size={16} /> WhatsApp
                        </a>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Add service modal */}
        {showForm && createPortal(
          <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-6">
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Add your service"
              className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-purple-400/20 bg-[#15101f] shadow-2xl shadow-black/50"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-gradient-to-r from-pink-500/10 via-purple-500/10 to-orange-500/10 p-5 sm:p-6">
                <div>
                  <h2 className="text-xl font-bold">Add Your Service</h2>
                  <p className="mt-1 text-xs text-slate-400">Help Gwalior discover your business or skill.</p>
                </div>
                <button type="button" onClick={closeForm} className="shrink-0 rounded-xl border border-white/20 bg-white/10 p-2 text-white hover:bg-white/20" aria-label="Close form"><X size={19} /></button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4 overflow-y-auto p-5 sm:p-6">
                {error && (
                  <div className="rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-200">
                    {error}
                    {error.toLowerCase().includes("log in") && (
                      <button type="button" onClick={() => router.push("/auth")} className="ml-2 font-bold underline">Login</button>
                    )}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Provider / Business Name *">
                    <input required maxLength={100} value={form.provider_name} onChange={(e) => updateForm("provider_name", e.target.value)} placeholder="Your business name" className="form-inp" />
                  </Field>
                  <Field label="Service Name *">
                    <input required maxLength={100} value={form.service_name} onChange={(e) => updateForm("service_name", e.target.value)} placeholder="e.g. Electrical repair" className="form-inp" />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Category *">
                    <select required value={form.category} onChange={(e) => setForm((v) => ({ ...v, category: e.target.value, subcategory: "" }))} className="form-inp">
                      <option value="">Select category</option>
                      {Object.keys(CATEGORIES).map((category) => <option key={category} value={category}>{category}</option>)}
                    </select>
                  </Field>
                  <Field label="Subcategory *">
                    <select required disabled={!form.category} value={form.subcategory} onChange={(e) => updateForm("subcategory", e.target.value)} className="form-inp disabled:cursor-not-allowed disabled:opacity-40">
                      <option value="">Select subcategory</option>
                      {(CATEGORIES[form.category] || []).map((sub) => <option key={sub} value={sub}>{sub}</option>)}
                    </select>
                  </Field>
                </div>

                <Field label="Description">
                  <textarea rows={3} maxLength={1000} value={form.description} onChange={(e) => updateForm("description", e.target.value)} placeholder="Describe your service, experience and what customers can contact you for..." className="form-inp resize-none" />
                </Field>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Phone Number *">
                    <input required type="tel" minLength={10} maxLength={15} pattern="[0-9+ \-]{10,15}" value={form.phone} onChange={(e) => updateForm("phone", e.target.value)} placeholder="Contact number" className="form-inp" />
                  </Field>
                  <Field label="WhatsApp Number">
                    <input type="tel" maxLength={15} value={form.whatsapp} onChange={(e) => updateForm("whatsapp", e.target.value)} placeholder="Leave blank to use phone" className="form-inp" />
                  </Field>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Area / Locality *">
                    <input
                      required
                      list="service-areas"
                      maxLength={100}
                      value={form.locality}
                      onChange={(e) => updateForm("locality", e.target.value)}
                      placeholder="Select or type your area"
                      className="form-inp"
                    />
                    <datalist id="service-areas">
                      {POPULAR_AREAS.map((area) => <option key={area} value={area} />)}
                    </datalist>
                  </Field>
                  <Field label="Full Address (optional)">
                    <input maxLength={250} value={form.full_address} onChange={(e) => updateForm("full_address", e.target.value)} placeholder="Street, shop or landmark" className="form-inp" />
                  </Field>
                </div>

                <Field label="Service / Business Image (optional)">
                  {imagePreview ? (
                    <div className="relative mt-2 overflow-hidden rounded-2xl border border-white/10 bg-black/20">
                      <img src={imagePreview} alt="Service image preview" className="max-h-56 w-full object-cover" />
                      <button type="button" onClick={() => { setImageFile(null); setImagePreview(""); }} className="absolute right-3 top-3 rounded-full bg-black/70 p-2 text-white hover:bg-black" aria-label="Remove image"><X size={17} /></button>
                    </div>
                  ) : (
                    <label className="mt-2 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-purple-300/25 bg-purple-500/[0.06] px-4 py-8 text-center transition hover:border-pink-400/50 hover:bg-purple-500/10">
                      <span className="rounded-2xl bg-gradient-to-br from-pink-500/20 to-purple-500/20 p-3 text-pink-200"><ImagePlus size={25} /></span>
                      <span className="text-sm font-semibold text-slate-200">Click to upload an image</span>
                      <span className="text-xs text-slate-500">JPG, PNG or WebP · Maximum 5 MB</span>
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleImageChange} />
                    </label>
                  )}
                </Field>

                <div className="rounded-2xl border border-amber-400/15 bg-amber-500/[0.06] p-3 text-xs leading-5 text-amber-100/70">
                  Your listing will be reviewed by GwaliorHub before it becomes public. Only share contact details you are comfortable making public.
                </div>

                <button type="submit" disabled={submitting || uploadingImage} className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-orange-500 py-3.5 text-sm font-bold text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">
                  {(submitting || uploadingImage) && <LoaderCircle size={17} className="animate-spin" />}
                  {uploadingImage ? "Uploading image..." : submitting ? "Submitting..." : "Submit for Review"}
                </button>
                <button type="button" onClick={closeForm} disabled={submitting} className="w-full rounded-xl border border-white/10 bg-white/5 py-3 text-sm font-semibold text-slate-300 transition hover:bg-white/10 disabled:opacity-50">
                  Cancel
                </button>
              </form>
            </div>
          </div>,
          document.body
        )}

        {/*
          Plain <style> instead of <style jsx global>.
          styled-jsx injected a hashed "jsx-xxxx" class onto every element, and the hash
          differed between server and client, which caused the hydration mismatch.
          (Cleaner still: move these rules into app/globals.css and delete this tag.)
        */}
        <style>{`
          .form-inp {
            width: 100%;
            margin-top: 0.5rem;
            border-radius: 0.85rem;
            border: 1px solid rgba(255,255,255,0.10);
            background: rgba(0,0,0,0.22);
            padding: 0.8rem 0.95rem;
            color: #fff;
            font-size: 0.875rem;
            outline: none;
            transition: border-color 0.2s, background 0.2s;
          }
          .form-inp::placeholder { color: rgba(148,163,184,0.55); }
          .form-inp:focus { border-color: rgba(192,132,252,0.65); background: rgba(0,0,0,0.3); }
          .form-inp option { background: #1a1025; color: #fff; }
          .form-inp:disabled { opacity: 0.45; cursor: not-allowed; }
        `}</style>
      </div>
    </DashboardLayout>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</label>
      {children}
    </div>
  );
}

function FilterSelect({
  label, value, onChange, options, placeholder, disabled = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder: string;
  disabled?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-xs font-semibold text-slate-400">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled}
        className="w-full rounded-xl border border-white/10 bg-[#171020] px-4 py-3 text-sm text-white outline-none transition focus:border-purple-400/60 disabled:opacity-40"
      >
        <option value="">{placeholder}</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </label>
  );
}
