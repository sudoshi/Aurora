import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { QueryErrorState } from "@/components/ui/QueryErrorState";
import { formatDateTime, humanize } from "@/lib/dates";
import type { SystemHealthService } from "../api/adminApi";
import { needsAttention, serviceMessage, statusLabel } from "../serviceHealth";
import { useServiceDetail, useSystemHealth } from "../hooks/useAiProviders";

const DOTS: Record<SystemHealthService["status"], string> = { healthy: "healthy", degraded: "degraded", down: "critical", unknown: "" };

export default function SystemHealthPage() {
  const { data, isLoading, isError, isFetching, refetch } = useSystemHealth();
  const [selected, setSelected] = useState<SystemHealthService | null>(null);
  const services = data?.services ?? [];
  const attention = services.filter(needsAttention).length;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">System health</h1>
          <p className="page-subtitle">
            {data ? `${attention === 0 ? "Every service is running" : `${attention} of ${services.length} services need attention`}. Checked ${formatDateTime(data.checked_at)}, and again every 30 seconds.` : "The services Aurora depends on"}
          </p>
        </div>
        <div className="page-actions"><Button disabled={isFetching} onClick={() => void refetch()}><RefreshCw size={15} aria-hidden="true" />{isFetching ? "Checking" : "Check now"}</Button></div>
      </header>
      {isError && <QueryErrorState message="The service status did not load." onRetry={() => void refetch()} isRetrying={isFetching} />}
      {isLoading && <div className="skeleton skeleton-card" />}
      {services.length > 0 && (
        <ul className="panel panel-flush rows health-list">
          {services.map((service) => (
            <li key={service.key}>
              <button type="button" className="row" onClick={() => setSelected(service)}>
                <span className={`status-dot ${DOTS[service.status]}`} aria-hidden="true" />
                <span className="row-main"><span className="row-title">{service.name}</span><span className="row-meta">{serviceMessage(service)}</span></span>
                <span className={`health-status is-${service.status}`}>{statusLabel(service)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && <ServiceDrawer service={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function ServiceDrawer({ service, onClose }: { service: SystemHealthService; onClose: () => void }) {
  const { data, isLoading, isError, refetch } = useServiceDetail(service.key);
  const metrics = Object.entries(data?.metrics ?? {}).filter(([, value]) => value !== null && value !== undefined && value !== "");
  return (
    <Drawer open onClose={onClose} title={service.name}>
      <p style={{ marginBottom: 16 }}>{serviceMessage(data?.service ?? service)}</p>
      {isLoading && <div className="skeleton skeleton-card" />}
      {isError && <QueryErrorState compact message="The details did not load." onRetry={() => void refetch()} />}
      {data && metrics.length === 0 && <p className="section-note">This service reports no measurements.</p>}
      {metrics.length > 0 && <div className="admin-well"><Metrics entries={metrics} /></div>}
    </Drawer>
  );
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;

function metricText(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
  if (Array.isArray(value)) return value.map(metricText).join(", ") || "None";
  const text = String(value ?? "") || "Not set";
  return ISO_TIME.test(text) ? formatDateTime(text) : text;
}

function Metrics({ entries }: { entries: [string, unknown][] }) {
  return (
    <dl className="definition">
      {entries.map(([key, value]) => (
        <div key={key} style={{ display: "contents" }}>
          <dt>{humanize(key)}</dt>
          <dd>{value !== null && typeof value === "object" && !Array.isArray(value) ? <Metrics entries={Object.entries(value)} /> : metricText(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
