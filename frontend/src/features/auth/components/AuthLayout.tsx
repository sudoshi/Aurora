import { useEffect, useState, type ReactNode } from "react";
import { ResearchUseOnlyNotice } from "@/components/ui/ResearchUseOnlyNotice";
import { SyntheticBetaNotice } from "@/components/ui/SyntheticBetaNotice";
import "./auth-layout.css";

const IMAGES = [
  "/images/jonatan-pie-FOcMXBbe5rU-unsplash.jpg",
  "/images/jonatan-pie-r42PtGYCF7U-unsplash.jpg",
  "/images/ken-cheung-MsQDkYw-PTk-unsplash.jpg",
  "/images/matt-houghton-q_X-lyHxcdk-unsplash.jpg",
  "/images/serey-kim-vUePu7hAYAQ-unsplash.jpg",
  "/images/thomas-lipke-oIuDXlOJSiE-unsplash.jpg",
];

const FADE_INTERVAL = 8000;

const FEATURES = [
  { label: "Live Tumor Board Sessions", desc: "Multidisciplinary agenda tracking, case review, and decision capture" },
  { label: "Abby AI Clinical Copilot", desc: "Evidence-grounded advisory drafts, patient summaries, and trial screening" },
  { label: "Patients Like This", desc: "Genomics- and volumetrics-weighted similarity analysis" },
  { label: "DICOM Imaging Suite", desc: "OHIF viewer with longitudinal measurements and response tracking" },
  { label: "Decision Intelligence", desc: "Tracked recommendations, guideline concordance, and follow-up actions" },
  { label: "Rare-Disease & Genomics", desc: "HPO phenotyping, Phenopackets v2, ACMG scoring, and ClinVar reanalysis" },
];

const DETAILS = [
  {
    label: "Architecture",
    items: ["OMOP CDM", "FHIR R4", "pgvector", "Laravel Reverb", "Sanctum Auth", "Federation"],
  },
  {
    label: "Specialties",
    items: ["Oncology", "Rare Disease", "Surgical Planning", "Genomic Review", "Molecular Board", "Complex Medical"],
  },
  {
    label: "Security & Compliance",
    items: ["OIDC / SSO", "RBAC (8 Roles)", "PHI De-Identification", "Audit Logging", "mTLS Federation", "Research Use Only"],
  },
];

interface AuthLayoutProps {
  children: ReactNode;
}

export default function AuthLayout({ children }: AuthLayoutProps) {
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % IMAGES.length);
    }, FADE_INTERVAL);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="auth-layout">
      {/* Background slideshow — load only active and preloaded next slide */}
      <div className="auth-bg">
        {IMAGES.map((src, i) => {
          const nextIndex = (currentIndex + 1) % IMAGES.length;
          const shouldLoad = i === currentIndex || i === nextIndex;
          return (
            <div
              key={src}
              className={`auth-bg__slide ${i === currentIndex ? "auth-bg__slide--active" : ""}`}
              style={shouldLoad ? { backgroundImage: `url(${src})` } : undefined}
            />
          );
        })}
        <div className="auth-bg__overlay" />
      </div>

      <div className="auth-content">
        {/* One panel, two sides: what Aurora is, and the form */}
        <div className="auth-panel">
          <div className="auth-panel__shimmer" />

          <div className="auth-hero">
            <div className="auth-hero__header">
              <h1 className="auth-hero__title">Aurora</h1>
              <span className="auth-hero__version">v2.0</span>
            </div>
            <p className="auth-hero__subtitle">
              Clinical Case Intelligence Platform
            </p>
            <div className="auth-hero__body">
              <p className="auth-hero__description">
                Federated, AI-powered tumor board and multidisciplinary case review
                platform. Built for oncology, rare disease, surgical planning, and
                complex medical decision-making across institutions.
              </p>

              <ul className="auth-hero__features">
                {FEATURES.map((f) => (
                  <li key={f.label}>
                    <span className="auth-hero__feature-label">{f.label}</span>
                    <span className="auth-hero__feature-desc">{f.desc}</span>
                  </li>
                ))}
              </ul>

              <dl className="auth-hero__details">
                {DETAILS.map((d) => (
                  <div key={d.label} className="auth-hero__detail">
                    <dt>{d.label}</dt>
                    <dd>{d.items.map((item) => item.replaceAll(" ", "\u00a0")).join(" \u00b7 ")}</dd>
                  </div>
                ))}
              </dl>

              <p className="auth-hero__footer">
                Powered by Abby AI &middot; Acumenus Data Sciences
              </p>
            </div>
          </div>

          <div className="auth-form-panel__inner">
            <SyntheticBetaNotice variant="auth" />
            {children}
          </div>
        </div>

        <ResearchUseOnlyNotice variant="chip" className="auth-ruo" />
      </div>
    </div>
  );
}
