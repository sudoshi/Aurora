import { useState, useEffect } from "react";
import { Loader2, Save, CheckCircle2, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/authStore";
import { useUpdateProfile } from "../hooks/useProfile";
import { AvatarUpload } from "./AvatarUpload";

interface Toast {
  id: number;
  message: string;
  type: "success" | "error";
}

export function ProfileTab() {
  const user = useAuthStore((s) => s.user);
  const updateMutation = useUpdateProfile();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [saveFeedback, setSaveFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [form, setForm] = useState({
    name: "",
    phone_number: "",
    job_title: "",
    department: "",
    organization: "",
    bio: "",
  });

  useEffect(() => {
    if (user) {
      setForm({
        name: user.name ?? "",
        phone_number: user.phone_number ?? "",
        job_title: user.job_title ?? "",
        department: user.department ?? "",
        organization: user.organization ?? "",
        bio: user.bio ?? "",
      });
    }
  }, [user]);

  const showToast = (message: string, type: "success" | "error") => {
    const toastId = Date.now();
    setToasts((prev) => [...prev, { id: toastId, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== toastId));
    }, 4000);
  };

  const handleChange = (field: string, value: string) => {
    setSaveFeedback(null);
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = () => {
    setSaveFeedback(null);
    updateMutation.mutate(
      {
        name: form.name,
        phone_number: form.phone_number || null,
        job_title: form.job_title || null,
        department: form.department || null,
        organization: form.organization || null,
        bio: form.bio || null,
      },
      {
        onSuccess: () => {
          const msg = "Profile saved successfully";
          setSaveFeedback({ type: "success", message: msg });
          showToast(msg, "success");
        },
        onError: () => {
          const msg = "Failed to save profile";
          setSaveFeedback({ type: "error", message: msg });
          showToast(msg, "error");
        },
      },
    );
  };

  const inputClass = cn(
    "w-full rounded-lg border border-[#1C1C48] bg-[#0A0A18] px-3 py-2 text-sm",
    "text-[#E8ECF4] placeholder:text-[var(--text-ghost)]",
    "focus:border-[#2DD4BF] focus:outline-none focus:ring-1 focus:ring-[#2DD4BF]/40",
  );

  return (
    <div className="max-w-2xl space-y-8">
      {/* Avatar */}
      <section className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-6">
        <h2 className="text-sm font-semibold text-[#E8ECF4] mb-4">Profile Photo</h2>
        <AvatarUpload />
      </section>

      {/* Profile Details */}
      <section className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-6 space-y-5">
        <h2 className="text-sm font-semibold text-[#E8ECF4]">Profile Details</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="profile-name"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            >
              Name <span className="text-[#F0607A]" aria-hidden="true">*</span>
            </label>
            <input
              id="profile-name"
              type="text"
              required
              value={form.name}
              onChange={(e) => handleChange("name", e.target.value)}
              className={inputClass}
              placeholder="Full name"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-phone"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            >
              Phone
            </label>
            <input
              id="profile-phone"
              type="tel"
              value={form.phone_number}
              onChange={(e) => handleChange("phone_number", e.target.value)}
              className={inputClass}
              placeholder="+1 (555) 000-0000"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-job-title"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            >
              Job Title
            </label>
            <input
              id="profile-job-title"
              type="text"
              value={form.job_title}
              onChange={(e) => handleChange("job_title", e.target.value)}
              className={inputClass}
              placeholder="e.g. Clinical Data Analyst"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="profile-department"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            >
              Department
            </label>
            <input
              id="profile-department"
              type="text"
              value={form.department}
              onChange={(e) => handleChange("department", e.target.value)}
              className={inputClass}
              placeholder="e.g. Clinical Informatics"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label
              htmlFor="profile-organization"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            >
              Organization
            </label>
            <input
              id="profile-organization"
              type="text"
              value={form.organization}
              onChange={(e) => handleChange("organization", e.target.value)}
              className={inputClass}
              placeholder="e.g. Acumenus Data Sciences"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label
              htmlFor="profile-bio"
              className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
            >
              Bio
            </label>
            <textarea
              id="profile-bio"
              value={form.bio}
              onChange={(e) => handleChange("bio", e.target.value)}
              rows={4}
              maxLength={2000}
              className={cn(inputClass, "resize-none")}
              placeholder="A brief description about yourself and your clinical interests..."
            />
            <p className="text-xs text-[var(--text-muted)] text-right">
              {form.bio.length}/2000
            </p>
          </div>
        </div>
      </section>

      {saveFeedback && (
        <div
          role={saveFeedback.type === "error" ? "alert" : "status"}
          className={cn(
            "flex items-center gap-2 rounded-lg border px-4 py-3 text-sm",
            saveFeedback.type === "success"
              ? "border-[#2DD4BF]/30 bg-[#2DD4BF]/10 text-[#2DD4BF]"
              : "border-[#F0607A]/30 bg-[#F0607A]/10 text-[#F0607A]",
          )}
        >
          {saveFeedback.type === "success" ? (
            <CheckCircle2 size={16} aria-hidden="true" />
          ) : (
            <AlertCircle size={16} aria-hidden="true" />
          )}
          <span>{saveFeedback.message}</span>
        </div>
      )}

      {/* Save */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={handleSave}
          disabled={updateMutation.isPending || !form.name.trim()}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium transition-colors",
            "bg-[#2DD4BF] text-[#0A0A18] hover:bg-[#26B8A5] disabled:opacity-50",
          )}
        >
          {updateMutation.isPending ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <Save size={14} aria-hidden="true" />
          )}
          Save Profile
        </button>
      </div>

      {/* Toasts */}
      <div className="fixed bottom-6 right-6 z-50 space-y-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.type === "error" ? "alert" : "status"}
            className={cn(
              "flex items-center gap-2 rounded-lg border px-4 py-3 text-sm shadow-lg animate-in slide-in-from-bottom-2",
              toast.type === "success"
                ? "border-[#2DD4BF]/30 bg-[#10102A] text-[#2DD4BF]"
                : "border-[#F0607A]/30 bg-[#10102A] text-[#F0607A]",
            )}
          >
            {toast.type === "success" ? (
              <CheckCircle2 size={16} aria-hidden="true" />
            ) : (
              <AlertCircle size={16} aria-hidden="true" />
            )}
            {toast.message}
          </div>
        ))}
      </div>
    </div>
  );
}
