import { useRef, useState } from "react";
import { Camera, Trash2, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useUploadAvatar, useDeleteAvatar } from "../hooks/useProfile";
import { useAuthStore } from "@/stores/authStore";

const MAX_SIZE = 5 * 1024 * 1024; // 5MB
const ACCEPTED = ".jpeg,.jpg,.png,.webp";

export function AvatarUpload() {
  const user = useAuthStore((s) => s.user);
  const updateUser = useAuthStore((s) => s.updateUser);
  const uploadMutation = useUploadAvatar();
  const deleteMutation = useDeleteAvatar();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const avatarUrl = user?.avatar ? `/storage/${user.avatar}` : null;

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_SIZE) {
      setError("File must be under 5MB");
      return;
    }

    uploadMutation.mutate(file, {
      onSuccess: (response) => {
        if (user) {
          updateUser({ ...user, avatar: response.avatar });
        }
      },
      onError: () => setError("Upload failed. Please try again."),
    });

    // Reset input so same file can be re-selected
    e.target.value = "";
  };

  const handleDelete = () => {
    setError(null);
    deleteMutation.mutate(undefined, {
      onSuccess: () => {
        if (user) {
          updateUser({ ...user, avatar: null });
        }
      },
      onError: () => setError("Failed to remove avatar."),
    });
  };

  const isLoading = uploadMutation.isPending || deleteMutation.isPending;

  return (
    <div className="flex items-center gap-6">
      {/* Avatar preview */}
      <div className="relative">
        <div
          className={cn(
            "w-[120px] h-[120px] rounded-full border-2 border-[#1C1C48] overflow-hidden",
            "flex items-center justify-center bg-[#16163A] text-[var(--text-muted)]",
          )}
        >
          {isLoading ? (
            <Loader2 size={24} className="animate-spin" />
          ) : avatarUrl ? (
            <img
              src={avatarUrl}
              alt={user?.name ?? "Avatar"}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="text-3xl font-bold">
              {user?.name?.charAt(0).toUpperCase() ?? "?"}
            </span>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="space-y-2">
        <input
          ref={fileInputRef}
          type="file"
          aria-label="Upload profile photo"
          accept={ACCEPTED}
          onChange={handleFileSelect}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isLoading}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors",
            "border border-[#1C1C48] bg-[#10102A] text-[#B4BAC8] hover:bg-[#16163A] disabled:opacity-50",
          )}
        >
          <Camera size={14} />
          Upload Photo
        </button>
        {avatarUrl && (
          <button
            type="button"
            onClick={handleDelete}
            disabled={isLoading}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors",
              "text-[#F0607A] hover:bg-[#F0607A]/10 disabled:opacity-50",
            )}
          >
            <Trash2 size={14} />
            Remove
          </button>
        )}
        {error && <p role="alert" className="text-xs text-[#F0607A]">{error}</p>}
        <p className="text-xs text-[var(--text-muted)]">JPEG, PNG, or WebP. Max 5MB.</p>
      </div>
    </div>
  );
}
