/**
 * OhifViewer — Embeds the OHIF Viewer via iframe, pointed at a specific study.
 *
 * Before mounting OHIF or opening a new window, establishes an authenticated
 * viewer session via POST /api/imaging/viewer-session (204 = ready, renewed
 * every 10 minutes while open; 404 = viewer not connected).
 *
 * Measurement Bridge: OHIF posts measurement events via postMessage (injected
 * via ohif-bridge.js). Only messages matching the exact same-origin active
 * iframe (`event.origin === window.location.origin` and
 * `event.source === iframeRef.current.contentWindow`) are accepted.
 */

import { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import {
  Loader2,
  ExternalLink,
  AlertCircle,
  Save,
  CheckCircle2,
  MonitorOff,
  RefreshCw,
} from "lucide-react";
import { imagingApi } from "../api/imagingApi";
import {
  validateOhifMeasurement,
  type OhifMeasurementPayload,
  type ValidatedOhifMeasurement,
} from "./ohifMeasurement";

const VIEWER_SESSION_RENEW_MS = 10 * 60 * 1000;
const DEFAULT_IFRAME_LOAD_TIMEOUT_MS = 15_000;

interface PendingMeasurement {
  uid: string;
  validated: ValidatedOhifMeasurement;
}

interface OhifViewerProps {
  studyInstanceUid: string;
  studyId?: number;
  personId?: number | null;
  viewerUrl?: string;
  className?: string;
  loadTimeoutMs?: number;
  onMeasurementSaved?: () => void;
}

type SessionState = "checking" | "connected" | "not_connected" | "error";

export default function OhifViewer({
  studyInstanceUid,
  studyId,
  viewerUrl = "/ohif/viewer",
  className = "",
  loadTimeoutMs = DEFAULT_IFRAME_LOAD_TIMEOUT_MS,
  onMeasurementSaved,
}: OhifViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(600);
  const [sessionState, setSessionState] = useState<SessionState>("checking");
  const [loading, setLoading] = useState(true);
  const [iframeError, setIframeError] = useState(false);
  const [iframeTimedOut, setIframeTimedOut] = useState(false);
  const [iframeKey, setIframeKey] = useState(0);
  const [bridgeReady, setBridgeReady] = useState(false);
  const [pending, setPending] = useState<PendingMeasurement[]>([]);
  const [savedCount, setSavedCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [rejectedNotice, setRejectedNotice] = useState<string | null>(null);
  const [openingTab, setOpeningTab] = useState(false);

  // Establish viewer session before mounting OHIF and renew every 10 minutes
  useEffect(() => {
    let active = true;
    let renewTimer: ReturnType<typeof setInterval> | null = null;

    const initSession = async () => {
      setSessionState("checking");
      const result = await imagingApi.createViewerSession();
      if (!active) return;
      setSessionState(result);

      if (result === "connected") {
        setLoading(true);
        setIframeError(false);
        setIframeTimedOut(false);
        renewTimer = setInterval(() => {
          void imagingApi.createViewerSession().then((status) => {
            if (active && status === "not_connected") {
              setSessionState("not_connected");
            }
          });
        }, VIEWER_SESSION_RENEW_MS);
      }
    };

    void initSession();

    return () => {
      active = false;
      if (renewTimer) clearInterval(renewTimer);
    };
  }, [studyInstanceUid]);

  // Bounded iframe load timeout to surface unreachable viewer cleanly
  useEffect(() => {
    if (sessionState !== "connected" || !loading || iframeError || iframeTimedOut) {
      return;
    }
    const timer = setTimeout(() => {
      setLoading(false);
      setIframeTimedOut(true);
    }, loadTimeoutMs);
    return () => clearTimeout(timer);
  }, [sessionState, loading, iframeError, iframeTimedOut, iframeKey, loadTimeoutMs]);

  // Fill available vertical space — recalc on mount, resize, and after iframe loads
  const recalcHeight = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const available = window.innerHeight - rect.top - 24;
    setHeight(Math.max(600, available));
  }, []);

  useLayoutEffect(() => {
    recalcHeight();
    window.addEventListener("resize", recalcHeight);
    return () => window.removeEventListener("resize", recalcHeight);
  }, [recalcHeight]);

  // Listen for measurement events strictly from the active same-origin OHIF iframe
  useEffect(() => {
    if (!studyId || sessionState !== "connected") return;

    function handleMessage(event: MessageEvent) {
      if (event.origin !== window.location.origin) return;
      const activeWindow = iframeRef.current?.contentWindow;
      if (!activeWindow || event.source !== activeWindow) return;

      const data = event.data as
        | { type?: string; payload?: OhifMeasurementPayload & { measurementId?: string } }
        | null
        | undefined;
      if (!data || typeof data.type !== "string" || !data.type.startsWith("ohif:")) return;

      if (data.type === "ohif:bridge:ready") {
        setBridgeReady(true);
        setLoading(false);
        setIframeTimedOut(false);
        return;
      }

      if (data.type === "ohif:measurement:added" || data.type === "ohif:measurement:updated") {
        const p = data.payload;
        if (!p || typeof p.uid !== "string" || !p.uid.trim()) return;

        const checked = validateOhifMeasurement(p);
        if (!checked.ok) {
          setRejectedNotice(checked.reason);
          setPending((prev) => prev.filter((m) => m.uid !== p.uid));
          return;
        }

        setRejectedNotice(null);
        setSaveError(null);
        setPending((prev) => {
          const idx = prev.findIndex((m) => m.uid === p.uid);
          if (idx >= 0) {
            const updated = [...prev];
            updated[idx] = { uid: p.uid, validated: checked.data };
            return updated;
          }
          return [...prev, { uid: p.uid, validated: checked.data }];
        });
      }

      if (data.type === "ohif:measurement:removed") {
        const uid = data.payload?.measurementId;
        if (uid) setPending((prev) => prev.filter((m) => m.uid !== uid));
      }
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [studyId, sessionState, iframeKey]);

  // Save pending measurements; retain failed saves for retry without duplicating successes
  const saveAllPending = useCallback(async () => {
    if (!studyId || pending.length === 0 || saving) return;
    setSaving(true);
    setSaveError(null);

    const snapshot = [...pending];
    const succeededUids = new Set<string>();
    let failedCount = 0;

    for (const item of snapshot) {
      try {
        await imagingApi.createMeasurement(studyId, {
          measurement_type: item.validated.measurement_type,
          measurement_name: item.validated.measurement_name,
          value_as_number: item.validated.value_as_number,
          unit: item.validated.unit,
          algorithm_name: "ohif-viewer",
          confidence: 1.0,
        });
        succeededUids.add(item.uid);
      } catch {
        failedCount += 1;
      }
    }

    if (succeededUids.size > 0) {
      setPending((prev) => prev.filter((m) => !succeededUids.has(m.uid)));
      setSavedCount((c) => c + succeededUids.size);
      onMeasurementSaved?.();
    }

    if (failedCount > 0) {
      setSaveError(
        `Failed to save ${failedCount} measurement${failedCount > 1 ? "s" : ""}. Click Save to retry only the remaining failed item${failedCount > 1 ? "s" : ""}.`,
      );
    }

    setSaving(false);
  }, [studyId, pending, saving, onMeasurementSaved]);

  const ohifUrl = `${viewerUrl}?StudyInstanceUIDs=${encodeURIComponent(studyInstanceUid)}`;

  const handleRetryViewer = () => {
    setBridgeReady(false);
    setIframeError(false);
    setIframeTimedOut(false);
    setLoading(true);
    setIframeKey((k) => k + 1);
  };

  const handleOpenNewWindow = async () => {
    setOpeningTab(true);
    try {
      const status = await imagingApi.createViewerSession();
      if (status === "connected") {
        window.open(ohifUrl, "_blank", "noopener,noreferrer");
      } else {
        setSessionState(status);
      }
    } finally {
      setOpeningTab(false);
    }
  };

  if (sessionState === "checking") {
    return (
      <div
        ref={containerRef}
        className={`flex items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-base)] py-24 ${className}`}
      >
        <div className="flex flex-col items-center gap-3 text-[var(--text-muted)]">
          <Loader2 size={28} className="animate-spin text-[var(--primary)]" aria-hidden="true" />
          <p className="text-sm">Connecting to imaging viewer...</p>
        </div>
      </div>
    );
  }

  if (sessionState === "not_connected") {
    return (
      <div
        ref={containerRef}
        role="status"
        className={`flex flex-col items-center justify-center gap-2 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-6 py-16 text-center ${className}`}
      >
        <MonitorOff size={28} className="text-[var(--warning-light)]" aria-hidden="true" />
        <p className="text-sm font-semibold text-[var(--warning-light)]">
          Imaging viewer is not connected
        </p>
        <p className="max-w-md text-xs text-[var(--text-secondary)]">
          Study metadata, measurements, and longitudinal timelines remain available in the other tabs.
        </p>
      </div>
    );
  }

  if (sessionState === "error") {
    return (
      <div
        ref={containerRef}
        role="alert"
        className={`flex flex-col items-center justify-center gap-3 rounded-lg border border-[var(--critical-border)] bg-[var(--critical-bg)] px-6 py-16 text-center ${className}`}
      >
        <AlertCircle size={28} className="text-[var(--critical-light)]" aria-hidden="true" />
        <p className="text-sm font-semibold text-[var(--critical-light)]">
          Unable to authorize imaging viewer session
        </p>
        <button
          type="button"
          onClick={() => {
            setSessionState("checking");
            void imagingApi.createViewerSession().then(setSessionState);
          }}
          className="btn btn-secondary btn-sm"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  const unreachable = iframeError || iframeTimedOut;

  return (
    <div ref={containerRef} className={`relative rounded-lg border border-[#16163A] overflow-hidden ${className}`}>
      {loading && !unreachable && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0A0A18]">
          <div className="flex flex-col items-center gap-3 text-[var(--text-muted)]">
            <Loader2 size={28} className="animate-spin text-[#2DD4BF]" aria-hidden="true" />
            <p className="text-sm">Loading OHIF Viewer...</p>
          </div>
        </div>
      )}

      {unreachable && (
        <div
          role="alert"
          className="absolute inset-0 z-10 flex items-center justify-center bg-[#0A0A18] px-6 text-center"
        >
          <div className="flex flex-col items-center gap-3 text-[#F0607A] max-w-md">
            <AlertCircle size={28} aria-hidden="true" />
            <p className="text-sm font-medium">
              {iframeTimedOut
                ? "OHIF Viewer is unreachable or timed out while loading."
                : "Failed to load OHIF Viewer."}
            </p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={handleRetryViewer}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#2A2A60] bg-[#10102A] px-3 py-1.5 text-xs font-medium text-[#E8ECF4] hover:border-[#2DD4BF]"
              >
                <RefreshCw size={12} aria-hidden="true" />
                Retry Viewer
              </button>
              <button
                type="button"
                onClick={() => void handleOpenNewWindow()}
                disabled={openingTab}
                className="inline-flex items-center gap-1.5 text-xs text-[#2DD4BF] hover:underline disabled:opacity-50"
              >
                Open in new tab <ExternalLink size={12} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      <iframe
        key={iframeKey}
        ref={iframeRef}
        src={ohifUrl}
        title="OHIF DICOM Viewer"
        style={{ width: "100%", height, border: "none" }}
        onLoad={() => {
          setLoading(false);
          setIframeTimedOut(false);
          recalcHeight();
          const iframe = iframeRef.current;
          if (iframe?.contentWindow) {
            const triggerResize = () => {
              try {
                iframe.contentWindow?.dispatchEvent(new Event("resize"));
              } catch {
                /* cross-origin */
              }
            };
            setTimeout(triggerResize, 500);
            setTimeout(triggerResize, 1500);
            setTimeout(triggerResize, 3000);
          }
        }}
        onError={() => {
          setLoading(false);
          setIframeError(true);
        }}
        allow="fullscreen"
      />

      {/* Measurement status banners */}
      {(saveError || rejectedNotice) && (
        <div className="absolute bottom-2 left-2 right-2 z-10 flex flex-col gap-1.5">
          {saveError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-md border border-[#F0607A]/40 bg-[#0A0A18]/95 px-3 py-2 text-xs text-[#F0607A] backdrop-blur-sm"
            >
              <AlertCircle size={13} className="shrink-0" aria-hidden="true" />
              <span>{saveError}</span>
            </div>
          )}
          {rejectedNotice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-[#0A0A18]/95 px-3 py-2 text-xs text-amber-200 backdrop-blur-sm"
            >
              <AlertCircle size={13} className="shrink-0 text-amber-400" aria-hidden="true" />
              <span>{rejectedNotice}</span>
            </div>
          )}
        </div>
      )}

      {/* Top-right controls */}
      <div className="absolute top-2 right-2 z-10 flex items-center gap-2">
        {pending.length > 0 && studyId && (
          <button
            type="button"
            onClick={() => void saveAllPending()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2DD4BF] px-3 py-1.5 text-xs font-semibold text-[#0A0A18] hover:bg-[#26B8A5] disabled:opacity-50 transition-colors shadow-lg"
          >
            {saving ? (
              <Loader2 size={11} className="animate-spin" aria-hidden="true" />
            ) : (
              <Save size={11} aria-hidden="true" />
            )}
            {saveError ? "Retry Save" : "Save"} {pending.length} measurement
            {pending.length > 1 ? "s" : ""}
          </button>
        )}

        {savedCount > 0 && pending.length === 0 && (
          <div className="inline-flex items-center gap-1 rounded-md bg-[#0A0A18]/80 px-2 py-1 text-xs text-[#2DD4BF] backdrop-blur-sm">
            <CheckCircle2 size={10} aria-hidden="true" />
            {savedCount} saved
          </div>
        )}

        {bridgeReady && !loading && !unreachable && (
          <div className="inline-flex items-center gap-1 rounded-md bg-[#0A0A18]/80 px-2 py-1 text-xs text-[#2DD4BF]/80 backdrop-blur-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-[#2DD4BF]" />
            Bridge
          </div>
        )}

        {!loading && !unreachable && (
          <button
            type="button"
            onClick={() => void handleOpenNewWindow()}
            disabled={openingTab}
            className="inline-flex items-center gap-1 rounded-md bg-[#0A0A18]/80 px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors backdrop-blur-sm disabled:opacity-50"
            title="Open OHIF in new tab"
          >
            <ExternalLink size={12} aria-hidden="true" />
            Expand
          </button>
        )}
      </div>
    </div>
  );
}
