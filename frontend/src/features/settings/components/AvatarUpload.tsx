import { useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/Button";
import { apiErrorMessage } from "@/lib/api-error";
import { useAuthStore } from "@/stores/authStore";
import { useDeleteAvatar, useUploadAvatar } from "../hooks/useProfile";

const MAX_BYTES = 5 * 1024 * 1024;

export function AvatarUpload() {
  const user = useAuthStore((state) => state.user);
  const updateUser = useAuthStore((state) => state.updateUser);
  const upload = useUploadAvatar();
  const remove = useDeleteAvatar();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = upload.isPending || remove.isPending;

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    setError(null);
    if (!file) return;
    if (file.size > MAX_BYTES) return setError("The photo must be under 5 MB.");
    upload.mutate(file, {
      onSuccess: ({ avatar }) => user && updateUser({ ...user, avatar }),
      onError: (cause) => setError(apiErrorMessage(cause, "The photo was not uploaded. Try again.")),
    });
  }

  function clear() {
    setError(null);
    remove.mutate(undefined, {
      onSuccess: () => user && updateUser({ ...user, avatar: null }),
      onError: () => setError("The photo was not removed. Try again."),
    });
  }

  return (
    <div className="avatar-row">
      <span className="avatar-photo">
        {user?.avatar ? <img src={`/storage/${user.avatar}`} alt={`Photo of ${user.name}`} /> : <span aria-hidden="true">{user?.name?.charAt(0).toUpperCase() ?? "?"}</span>}
      </span>
      <div>
        <input ref={input} type="file" hidden aria-label="Upload profile photo" accept=".jpeg,.jpg,.png,.webp" onChange={choose} />
        <div className="toolbar">
          <Button size="sm" disabled={pending} onClick={() => input.current?.click()}>{upload.isPending ? "Uploading" : "Upload photo"}</Button>
          {user?.avatar && <Button size="sm" variant="ghost" disabled={pending} onClick={clear}>Remove</Button>}
        </div>
        <p className="form-helper">JPEG, PNG or WebP, up to 5 MB.</p>
        {error && <p role="alert" className="form-error">{error}</p>}
      </div>
    </div>
  );
}
