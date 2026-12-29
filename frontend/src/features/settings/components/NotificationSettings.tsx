import { useState, useEffect } from "react";
import {
  Loader2,
  Mail,
  Smartphone,
  CheckCircle2,
  AlertCircle,
  Bell,
  Info,
  RotateCcw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "../hooks/useNotificationPreferences";
import type { NotificationPreferences } from "../types/notifications";

interface Toast {
  id: number;
  message: string;
  type: "success" | "error";
}

const GRANULAR_LABELS: {
  key: keyof NotificationPreferences["notification_preferences"];
  label: string;
  description: string;
}[] = [
  {
    key: "analysis_completed",
    label: "Analysis Completed",
    description: "Receive a notification when a clinical analysis finishes successfully",
  },
  {
    key: "analysis_failed",
    label: "Analysis Failed",
    description: "Receive a notification when a clinical analysis encounters an error",
  },
  {
    key: "case_reviewed",
    label: "Case Reviewed",
    description: "Receive a notification when a clinical case review completes",
  },
  {
    key: "study_completed",
    label: "Study Completed",
    description: "Receive a notification when a study run finishes",
  },
  {
    key: "daily_digest",
    label: "Daily Ops Digest",
    description:
      "Receive a daily morning email with CI status, service health, data quality, and changelog",
  },
];

function extractErrorMessage(err: unknown, fallback: string): string {
  const maybe = err as { response?: { data?: { message?: string } }; message?: string };
  return maybe.response?.data?.message ?? maybe.message ?? fallback;
}

export function NotificationSettings() {
  const { data, isLoading, error, refetch, isFetching } = useNotificationPreferences();
  const updateMutation = useUpdateNotificationPreferences();

  const [form, setForm] = useState<NotificationPreferences>({
    notification_email: false,
    notification_sms: false,
    phone_number: null,
    notification_preferences: {
      analysis_completed: true,
      analysis_failed: true,
      case_reviewed: true,
      study_completed: true,
      daily_digest: true,
      daily_digest_mode: "always",
    },
  });

  const [saveFeedback, setSaveFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = (message: string, type: "success" | "error") => {
    const toastId = Date.now();
    setToasts((prev) => [...prev, { id: toastId, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== toastId));
    }, 4000);
  };

  useEffect(() => {
    if (data) {
      setForm({
        ...data,
        notification_email: Boolean(data.notification_email),
        notification_sms: Boolean(data.notification_sms),
      });
    }
  }, [data]);

  const handleToggle = (
    field: "notification_email" | "notification_sms",
  ) => {
    setSaveFeedback(null);
    setForm((prev) => ({ ...prev, [field]: !prev[field] }));
  };

  const handleGranularToggle = (
    key: keyof NotificationPreferences["notification_preferences"],
  ) => {
    const current = form.notification_preferences[key];
    if (typeof current !== "boolean") return;
    setSaveFeedback(null);
    setForm((prev) => ({
      ...prev,
      notification_preferences: {
        ...prev.notification_preferences,
        [key]: !current,
      },
    }));
  };

  const handlePhoneChange = (value: string) => {
    setSaveFeedback(null);
    setForm((prev) => ({ ...prev, phone_number: value || null }));
  };

  const handleSave = () => {
    setSaveFeedback(null);
    updateMutation.mutate(form, {
      onSuccess: () => {
        const msg = "Notification preferences saved successfully";
        setSaveFeedback({ type: "success", message: msg });
        showToast(msg, "success");
      },
      onError: (err) => {
        const msg = extractErrorMessage(
          err,
          "Failed to save notification preferences. Please try again.",
        );
        setSaveFeedback({ type: "error", message: msg });
        showToast(msg, "error");
      },
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 size={24} className="animate-spin text-[var(--text-muted)]" aria-label="Loading notification preferences" />
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="max-w-2xl rounded-lg border border-[#F0607A]/30 bg-[#F0607A]/10 p-6 space-y-3"
      >
        <div className="flex items-start gap-3">
          <AlertCircle size={20} className="text-[#F0607A] mt-0.5 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-[#F0607A]">
              Failed to load notification preferences
            </h2>
            <p className="text-xs text-[#B4BAC8]">
              {extractErrorMessage(
                error,
                "Could not retrieve saved preferences from the server.",
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#222256] bg-[#10102A] px-3 py-1.5 text-xs font-medium text-[#E8ECF4] hover:border-[#2A2A60] disabled:opacity-50"
        >
          <RotateCcw size={12} aria-hidden="true" />
          {isFetching ? "Retrying..." : "Retry"}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-8">
      {/* Beta delivery status notice */}
      <div
        role="note"
        className="flex items-start gap-3 rounded-lg border border-[#F0B040]/30 bg-[#F0B040]/10 px-4 py-3 text-sm text-[#F5C060]"
      >
        <Info size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-medium">Preferences saved only — external delivery disabled in beta</p>
          <p className="mt-0.5 text-xs text-[#B4BAC8]">
            Your email and SMS opt-in preferences are stored in your profile, but outbound email and SMS delivery are not provisioned in this beta environment. Both channels remain off by default.
          </p>
        </div>
      </div>

      {/* Email Notifications */}
      <section className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#2DD4BF]/10">
            <Mail size={18} className="text-[#2DD4BF]" aria-hidden="true" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 id="email-notifications-heading" className="text-sm font-semibold text-[#E8ECF4]">
                Email Notifications
              </h2>
              <span className="rounded-full border border-[#F0B040]/30 bg-[#F0B040]/10 px-2 py-0.5 text-xs text-[#F5C060]">
                Delivery disabled
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Opt-in preference saved for when email delivery is provisioned
            </p>
          </div>
          <ToggleSwitch
            ariaLabel="Email notifications"
            checked={form.notification_email}
            onChange={() => handleToggle("notification_email")}
          />
        </div>

        {form.notification_email && (
          <div className="ml-12 space-y-3 border-l-2 border-[#1C1C48] pl-4">
            {GRANULAR_LABELS.map((item) => (
              <div key={item.key} className="flex items-start gap-3">
                <ToggleSwitch
                  ariaLabel={`${item.label} (email)`}
                  checked={
                    typeof form.notification_preferences[item.key] === "boolean"
                      ? (form.notification_preferences[item.key] as boolean)
                      : false
                  }
                  onChange={() => handleGranularToggle(item.key)}
                  size="sm"
                />
                <div>
                  <span className="text-sm text-[#B4BAC8]">{item.label}</span>
                  <p className="text-xs text-[var(--text-muted)]">{item.description}</p>
                </div>
              </div>
            ))}

            {/* Daily digest mode selector */}
            {form.notification_preferences.daily_digest && (
              <fieldset className="mt-3 ml-1 space-y-2">
                <legend className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Digest Frequency
                </legend>
                {(
                  [
                    {
                      value: "always",
                      label: "Every morning",
                      desc: "Full summary at 9am daily",
                    },
                    {
                      value: "alerts_only",
                      label: "Alerts only",
                      desc: "Only when something needs attention",
                    },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.value}
                    className="flex items-start gap-3 cursor-pointer group"
                  >
                    <input
                      type="radio"
                      name="daily_digest_mode"
                      value={opt.value}
                      checked={
                        form.notification_preferences.daily_digest_mode ===
                        opt.value
                      }
                      onChange={() =>
                        setForm((prev) => ({
                          ...prev,
                          notification_preferences: {
                            ...prev.notification_preferences,
                            daily_digest_mode: opt.value,
                          },
                        }))
                      }
                      className="mt-0.5 accent-[#2DD4BF]"
                    />
                    <div>
                      <span className="text-sm text-[#B4BAC8] group-hover:text-[#E8ECF4] transition-colors">
                        {opt.label}
                      </span>
                      <p className="text-xs text-[var(--text-muted)]">{opt.desc}</p>
                    </div>
                  </label>
                ))}
              </fieldset>
            )}
          </div>
        )}
      </section>

      {/* SMS Notifications */}
      <section className="rounded-lg border border-[#1C1C48] bg-[#10102A] p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-[#A78BFA]/10">
            <Smartphone size={18} className="text-[#A78BFA]" aria-hidden="true" />
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 id="sms-notifications-heading" className="text-sm font-semibold text-[#E8ECF4]">
                SMS Notifications
              </h2>
              <span className="rounded-full border border-[#F0B040]/30 bg-[#F0B040]/10 px-2 py-0.5 text-xs text-[#F5C060]">
                Delivery disabled
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Opt-in preference saved for when SMS delivery is provisioned
            </p>
          </div>
          <ToggleSwitch
            ariaLabel="SMS notifications"
            checked={form.notification_sms}
            onChange={() => handleToggle("notification_sms")}
          />
        </div>

        {form.notification_sms && (
          <div className="ml-12 space-y-4 border-l-2 border-[#1C1C48] pl-4">
            {/* Phone number */}
            <div className="space-y-1.5">
              <label
                htmlFor="notification-phone-number"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]"
              >
                Phone Number
              </label>
              <input
                id="notification-phone-number"
                type="tel"
                value={form.phone_number ?? ""}
                onChange={(e) => handlePhoneChange(e.target.value)}
                placeholder="+1 (555) 000-0000"
                className={cn(
                  "w-full rounded-lg border border-[#1C1C48] bg-[#0A0A18] px-3 py-2 text-sm",
                  "text-[#E8ECF4] placeholder:text-[var(--text-ghost)]",
                  "focus:border-[#A78BFA] focus:outline-none focus:ring-1 focus:ring-[#A78BFA]/40",
                )}
              />
            </div>

            {/* Granular toggles */}
            <div className="space-y-3">
              {GRANULAR_LABELS.map((item) => {
                const checkedValue = form.notification_preferences[item.key];
                return (
                  <div key={item.key} className="flex items-start gap-3">
                    <ToggleSwitch
                      ariaLabel={`${item.label} (SMS)`}
                      checked={typeof checkedValue === "boolean" ? checkedValue : false}
                      onChange={() => handleGranularToggle(item.key)}
                      size="sm"
                    />
                    <div>
                      <span className="text-sm text-[#B4BAC8]">{item.label}</span>
                      <p className="text-xs text-[var(--text-muted)]">{item.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Inline save feedback */}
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
            <CheckCircle2 size={16} aria-hidden="true" className="shrink-0" />
          ) : (
            <AlertCircle size={16} aria-hidden="true" className="shrink-0" />
          )}
          <span>{saveFeedback.message}</span>
        </div>
      )}

      {/* Save */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={handleSave}
          disabled={updateMutation.isPending}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-medium transition-colors",
            "bg-[#2DD4BF] text-[#0A0A18] hover:bg-[#26B8A5] disabled:opacity-50",
          )}
        >
          {updateMutation.isPending ? (
            <Loader2 size={14} className="animate-spin" aria-hidden="true" />
          ) : (
            <Bell size={14} aria-hidden="true" />
          )}
          Save Preferences
        </button>
      </div>

      {/* Toast notifications */}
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

// ---------------------------------------------------------------------------
// Toggle Switch Component
// ---------------------------------------------------------------------------

function ToggleSwitch({
  ariaLabel,
  checked,
  onChange,
  size = "md",
}: {
  ariaLabel: string;
  checked: boolean;
  onChange: () => void;
  size?: "sm" | "md";
}) {
  const isSmall = size === "sm";
  return (
    <button
      type="button"
      role="switch"
      aria-label={ariaLabel}
      aria-checked={checked}
      onClick={onChange}
      className={cn(
        "relative inline-flex shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out",
        checked ? "bg-[#2DD4BF]" : "bg-[#1C1C48]",
        isSmall ? "h-5 w-9" : "h-6 w-11",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none inline-block transform rounded-full bg-white shadow transition duration-200 ease-in-out",
          isSmall
            ? checked
              ? "h-4 w-4 translate-x-4"
              : "h-4 w-4 translate-x-0"
            : checked
              ? "h-5 w-5 translate-x-5"
              : "h-5 w-5 translate-x-0",
        )}
      />
    </button>
  );
}
