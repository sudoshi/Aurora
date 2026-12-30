import type { ReactNode } from "react";
import { Moon, Sun } from "lucide-react";
import { ResearchUseOnlyNotice } from "@/components/ui/ResearchUseOnlyNotice";
import { SyntheticBetaNotice } from "@/components/ui/SyntheticBetaNotice";
import { useUiStore } from "@/stores/uiStore";
import { AuroraMark } from "./AuroraMark";
import "../styles/auth.css";

export default function AuthLayout({ children }: { children: ReactNode }) {
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);

  return (
    <main className="auth">
      <div className="auth-side">
        <div className="auth-topbar">
          <div className="auth-brand">
            <AuroraMark />
            <div className="auth-brand-text">
              <p className="auth-name">Aurora</p>
              <p className="auth-brand-sub">Clinical Case Intelligence</p>
            </div>
          </div>

          <button
            type="button"
            className="auth-theme-toggle"
            onClick={toggleTheme}
            aria-label={
              theme === "night"
                ? "Switch to Day theme"
                : "Switch to Night theme"
            }
          >
            {theme === "night" ? (
              <>
                <Sun size={14} aria-hidden="true" />
                <span>Day</span>
              </>
            ) : (
              <>
                <Moon size={14} aria-hidden="true" />
                <span>Night</span>
              </>
            )}
          </button>
        </div>

        <div className="auth-form">
          <div className="auth-card">
            <SyntheticBetaNotice variant="auth" />
            {children}
          </div>
        </div>

        <ResearchUseOnlyNotice className="auth-notice" />
      </div>

      <figure className="auth-photo">
        <img src="/images/sign-in.jpg" alt="" />
        <figcaption>
          <p className="auth-photo-caption-text">
            Case review for tumor boards, rare disease and complex care.
          </p>
          <div className="auth-photo-pills" aria-hidden="true">
            <span className="auth-photo-pill">
              <span className="auth-beacon auth-beacon-genomics" />
              Genomics &amp; ACMG
            </span>
            <span className="auth-photo-pill">
              <span className="auth-beacon auth-beacon-imaging" />
              Imaging &amp; RECIST
            </span>
            <span className="auth-photo-pill">
              <span className="auth-beacon auth-beacon-rare" />
              Rare Disease &amp; Boards
            </span>
          </div>
        </figcaption>
      </figure>
    </main>
  );
}
