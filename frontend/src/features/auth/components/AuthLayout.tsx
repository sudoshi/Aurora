import type { ReactNode } from "react";
import { ResearchUseOnlyNotice } from "@/components/ui/ResearchUseOnlyNotice";
import { SyntheticBetaNotice } from "@/components/ui/SyntheticBetaNotice";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth">
      <div className="auth-side">
        <p className="auth-name">Aurora</p>
        <div className="auth-form">
          <SyntheticBetaNotice variant="auth" />
          {children}
        </div>
        <ResearchUseOnlyNotice className="auth-notice" />
      </div>
      <figure className="auth-photo">
        <img src="/images/sign-in.jpg" alt="" />
        <figcaption>Case review for tumor boards, rare disease and complex care.</figcaption>
      </figure>
    </main>
  );
}
