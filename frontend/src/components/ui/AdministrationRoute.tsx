import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useWorkspaceNavigation } from "@/config/useWorkspaceNavigation";

/** Do not mount a settings page that this role cannot use. */
export default function AdministrationRoute() {
  const { pathname } = useLocation();
  const { canOpen } = useWorkspaceNavigation();
  return canOpen(pathname) ? <Outlet /> : <Navigate to="/" replace />;
}
