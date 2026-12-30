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

import { useState, useRef, useEffect, useLayoutEffect, useCallback, useId } from "react";
import { AlertCircle, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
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
  studyLabel?: string;
  patientLabel?: string;
  isExampleScan?: boolean;
  viewerUrl?: string;
  className?: string;
  loadTimeoutMs?: number;
  onMeasurementSaved?: () => void;
}

type SessionState = "checking" | "connected" | "not_connected" | "error";

export default function OhifViewer(props: OhifViewerProps) {
  // Never carry a pending measurement across a study change or patient relink.
  const context = `${props.studyId}-${props.studyInstanceUid}-${props.personId}`;
  return <ViewerSession key={context} {...props} />;
}

function ViewerSession({
  studyInstanceUid,
  studyId,
  studyLabel,
  patientLabel,
  isExampleScan = false,
  viewerUrl = "/ohif/viewer",
  className = "",
  loadTimeoutMs = DEFAULT_IFRAME_LOAD_TIMEOUT_MS,
  onMeasurementSaved,
}: OhifViewerProps) {
  const contextId = useId();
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

  // Subscribe in the frame's mount commit. A ready or measurement event can
  // otherwise arrive before the passive effects run.
  useLayoutEffect(() => {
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
        // Some tools omit the study UID. An explicit conflicting UID must
        // never be saved against the study shown in the viewer header.
        if (p.StudyInstanceUID && p.StudyInstanceUID !== studyInstanceUid) {
          setRejectedNotice("Measurement refused. Its study does not match this viewer.");
          setPending((prev) => prev.filter((m) => m.uid !== p.uid));
          return;
        }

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
  }, [studyId, studyInstanceUid, sessionState, iframeKey]);

  // Save pending measurements; retain failed saves for retry without duplicating successes
  const saveAllPending = useCallback(async () => {
    if (!studyId || pending.length === 0 || saving) return;
    setSaving(true);
    setSaveError(null);

    const snapshot = [...pending];
    const saved = new Map<string, ValidatedOhifMeasurement>();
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
        saved.set(item.uid, item.validated);
      } catch {
        failedCount += 1;
      }
    }

    if (saved.size > 0) {
      // A measurement can change in the viewer while its save is in flight.
      // Clear the submitted value only, leaving a newer edit ready for review.
      setPending((prev) => prev.filter(({ uid, validated }) => {
        const sent = saved.get(uid);
        return !sent || sent.measurement_type !== validated.measurement_type ||
          sent.measurement_name !== validated.measurement_name ||
          sent.value_as_number !== validated.value_as_number || sent.unit !== validated.unit;
      }));
      setSavedCount((c) => c + saved.size);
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
      <div ref={containerRef} className={cn("viewer-frame", className)}>
        <p className="panel-empty" style={{ padding: 24 }} role="status">Connecting to the imaging viewer</p>
      </div>
    );
  }

  if (sessionState === "not_connected") {
    return (
      <div ref={containerRef} role="status" className={cn("empty-state viewer-empty", className)}>
        <p className="empty-title">Imaging viewer is not connected</p>
        <p className="empty-message">The study details, measurements and patient history remain available.</p>
      </div>
    );
  }

  if (sessionState === "error") {
    return (
      <div ref={containerRef} role="alert" className={cn("empty-state viewer-empty", className)}>
        <p className="empty-title">Unable to open an imaging viewer session</p>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => {
            setSessionState("checking");
            void imagingApi.createViewerSession().then(setSessionState);
          }}
        >
          Retry connection
        </button>
      </div>
    );
  }

  const unreachable = iframeError || iframeTimedOut;

  return (
    <div ref={containerRef} className={cn("viewer-frame", className)}>
      <div className="viewer-bar">
        <div className="viewer-bar-id" id={contextId}>
          {isExampleScan && <span className="badge badge-warning">Example scan · Different person</span>}
          {!isExampleScan && patientLabel && <span className="viewer-bar-title">{patientLabel}</span>}
          {studyLabel && <span>{studyLabel}</span>}
          <span className="viewer-bar-uid" title={studyInstanceUid}>{studyInstanceUid}</span>
        </div>

        <div className="viewer-tools">
          {pending.length > 0 && studyId && (
            <button type="button" className="btn btn-primary btn-sm" aria-describedby={contextId} onClick={() => void saveAllPending()} disabled={saving}>
              {saving ? "Saving…" : `${saveError ? "Retry Save" : "Save"} ${pending.length} measurement${pending.length > 1 ? "s" : ""}`}
            </button>
          )}
          {savedCount > 0 && pending.length === 0 && <span className="badge badge-success">{savedCount} saved</span>}
          {bridgeReady && !loading && !unreachable && <span className="badge badge-primary" title="Measurements drawn in the viewer can be saved to this study.">Measurements linked</span>}
          {!loading && !unreachable && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void handleOpenNewWindow()} disabled={openingTab}>
              <ExternalLink size={14} aria-hidden="true" />Open in a new tab
            </button>
          )}
        </div>
      </div>

      {(saveError || rejectedNotice) && (
        <div className="viewer-messages">
          {saveError && <p role="alert" className="notice notice-critical"><AlertCircle size={16} aria-hidden="true" /><span>{saveError}</span></p>}
          {rejectedNotice && <p role="status" className="notice notice-warning"><AlertCircle size={16} aria-hidden="true" /><span>{rejectedNotice}</span></p>}
        </div>
      )}

      <div className="viewer-stage">
        {loading && !unreachable && <div className="viewer-cover"><p className="section-note">Loading OHIF viewer</p></div>}

        {unreachable && (
          <div role="alert" className="viewer-cover">
            <div className="empty-state viewer-empty">
              <p className="empty-title">{iframeTimedOut ? "The OHIF viewer is unreachable or timed out while loading." : "The OHIF viewer failed to load."}</p>
              <div className="toolbar">
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleRetryViewer}>Retry viewer</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={openingTab} onClick={() => void handleOpenNewWindow()}>Open in a new tab</button>
              </div>
            </div>
          </div>
        )}

        <iframe
          key={iframeKey}
          ref={iframeRef}
          src={ohifUrl}
          title="OHIF DICOM Viewer"
          style={{ height }}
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
      </div>
    </div>
  );
}
