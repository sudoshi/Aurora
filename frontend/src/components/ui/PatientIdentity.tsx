import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { formatDate } from "@/lib/dates";
import { patientIdentifier, patientName, type PatientReference } from "@/lib/patientLabel";

interface IdentityProps {
  patient: PatientReference & { date_of_birth?: string | null };
  id?: string;
  variant: "profile" | "case" | "confirmation";
  children?: ReactNode;
}

/** Keep the chart identifiers in view, including when reading a case. Never
 * truncate the name or allow a tall banner to obstruct a zoomed workspace. */
export function PatientIdentity({ id, patient, variant, children }: IdentityProps) {
  const ref = useRef<HTMLDivElement>(null);
  const name = patientName(patient);

  useLayoutEffect(() => {
    const bar = ref.current;
    const main = bar?.closest("main");
    if (variant === "confirmation" || !bar || !main || typeof ResizeObserver === "undefined") return;
    function measure() {
      if (!bar || !main) return;
      const height = bar.offsetHeight;
      const pinned = height > 0 && height < main.clientHeight * 0.25;
      bar.toggleAttribute("data-pinned", pinned);
      main.style.setProperty("--identity-offset", pinned ? `${height + 6}px` : "0px");
    }
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    observer.observe(main);
    measure();
    return () => {
      observer.disconnect();
      main.style.removeProperty("--identity-offset");
    };
  }, [variant]);

  return (
    <div id={id} className={`patient-banner ${variant === "confirmation" ? "neo-well" : "neo-surface"}`} ref={ref}>
      {variant === "profile" && <h1 className="page-title">{name}</h1>}
      {variant === "case" && <Link className="link" to={`/profiles/${patient.id}`}>{name}</Link>}
      {variant === "confirmation" && <strong>{name}</strong>}
      <span className="patient-mrn mono">{!patient.mrn?.trim() && "MRN unavailable · "}{patientIdentifier(patient)}</span>
      {patient.date_of_birth !== undefined && (
        <span className="num">DOB {patient.date_of_birth ? formatDate(patient.date_of_birth) : "unavailable"}</span>
      )}
      {children}
    </div>
  );
}
