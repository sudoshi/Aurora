import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { apiErrorMessage } from "@/lib/api-error";
import { formatDateTime } from "@/lib/dates";
import { useAuthStore } from "@/stores/authStore";
import { useAppSettings, useUpdateAppSettings } from "../hooks/useAppSettings";

export function ApplicationSettings() {
  const { data, isLoading, isError, refetch } = useAppSettings();
  const update = useUpdateAppSettings();
  const canEdit = useAuthStore((state) => state.isSuperAdmin());

  return (
    <section className="panel">
      <h2 className="section-title">Application settings</h2>
      {isLoading && <div className="skeleton skeleton-text" />}
      {isError && <QueryErrorState compact message="The settings did not load." onRetry={() => void refetch()} />}
      {data && (
        <div style={{ marginTop: 12 }}>
          <label className="form-label" htmlFor="sql-dialect">Default SQL dialect</label>
          <select id="sql-dialect" className="form-input form-select" disabled={!canEdit || update.isPending} value={data.default_sql_dialect} onChange={(event) => update.mutate({ default_sql_dialect: event.target.value })}>
            {data.available_dialects.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
          <p className="form-helper">
            {canEdit ? "Saved as soon as you choose." : "Only a super-admin can change this."}{data.updated_at && ` Last changed ${formatDateTime(data.updated_at)}.`}
          </p>
          {update.isError && <p role="alert" className="form-error">{apiErrorMessage(update.error, "The setting was not saved. Try again.")}</p>}
        </div>
      )}
    </section>
  );
}
