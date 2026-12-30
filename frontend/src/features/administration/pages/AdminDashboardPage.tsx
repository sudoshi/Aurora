import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { useAuthStore } from "@/stores/authStore";
import { ApplicationSettings } from "../components/ApplicationSettings";
import { DiscoverySettings } from "../components/DiscoverySettings";
import { useRoles } from "../hooks/useAdminRoles";
import { useUsers } from "../hooks/useAdminUsers";
import { useAiProviders, useSystemHealth } from "../hooks/useAiProviders";
import { needsAttention } from "../serviceHealth";

const AREAS = [
  { href: "/admin/users", title: "Users", text: "Create accounts, assign roles and see what each person has done" },
  { href: "/admin/roles", title: "Roles and permissions", text: "Decide what each role can open and change", superAdminOnly: true },
  { href: "/admin/user-audit", title: "Audit log", text: "Sign-ins and every request that touched a patient record" },
  { href: "/admin/auth-providers", title: "Sign-in providers", text: "Single sign-on through LDAP, OAuth, SAML or OpenID Connect", superAdminOnly: true },
  { href: "/admin/ai-providers", title: "AI providers", text: "The model behind Abby, its key and its connection test", superAdminOnly: true },
  { href: "/admin/system-health", title: "System health", text: "The database, queue, imaging server and data feeds" },
];

export default function AdminDashboardPage() {
  const superAdmin = useAuthStore((state) => state.isSuperAdmin());
  const { data: users } = useUsers({ per_page: 1 });
  const { data: roles } = useRoles(superAdmin);
  const { data: aiProviders } = useAiProviders(superAdmin);
  const { data: health } = useSystemHealth();
  const activeAi = aiProviders?.find(({ is_active }) => is_active);
  const attentionCount = health?.services.filter(needsAttention).length;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1 className="page-title">Administration</h1>
          <p className="page-subtitle">Accounts, access and the services behind Aurora.</p>
        </div>
      </header>
      <div className="figures admin-figures">
        <Link className="figure" to="/admin/users"><span className="figure-value">{users?.total ?? "–"}</span><span className="figure-label">Accounts</span></Link>
        {superAdmin && <Link className="figure" to="/admin/roles"><span className="figure-value">{roles?.length ?? "–"}</span><span className="figure-label">Roles</span></Link>}
        <Link className={attentionCount ? "figure is-attention" : "figure"} to="/admin/system-health"><span className="figure-value">{attentionCount ?? "–"}</span><span className="figure-label">Services needing attention</span></Link>
        {superAdmin && <Link className="figure" to="/admin/ai-providers"><span className="figure-value">{aiProviders ? (activeAi?.display_name ?? "None") : "–"}</span><span className="figure-label">Active AI provider</span></Link>}
      </div>
      <div className="split" style={{ marginTop: 20 }}>
        <ul className="panel panel-flush rows admin-nav-list" style={{ alignSelf: "start" }}>
          {AREAS.filter((area) => superAdmin || !area.superAdminOnly).map(({ href, title, text }) => (
            <li key={href}>
              <Link to={href} className="row">
                <span className="row-main"><h2 className="row-title">{title}</h2><span className="row-meta">{text}</span></span>
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
        <div className="stack"><ApplicationSettings /><DiscoverySettings /></div>
      </div>
    </div>
  );
}
