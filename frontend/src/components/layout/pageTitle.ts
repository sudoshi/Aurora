import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { findNavItem } from "@/config/navigation";

// Names and identifiers belong in the identity strip. Keep the breadcrumb
// stable while loading, and keep clinical data and filenames out of tab titles.
const detailNames: Record<string, string> = {
  "/profiles": "Record",
  "/cases": "Review",
  "/sessions": "Meeting",
  "/imaging": "Study",
  "/genomics": "Upload",
  "/rare-disease": "Odyssey",
  "/commons": "Channel",
  "/handbook": "Article",
};

const publicNames: Record<string, string> = {
  "/login": "Sign in",
  "/auth/callback": "Complete sign-in",
  "/register": "Registration",
};

export function pageContext(pathname: string) {
  const path = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  const item = findNavItem(path);
  const detail = item && item.path !== path ? detailNames[item.path] : undefined;
  const title = item?.label ?? publicNames[path] ?? "Page not found";
  return { item, detail, title };
}

export function DocumentTitle() {
  const { detail, title } = pageContext(useLocation().pathname);
  useEffect(() => {
    document.title = [title, detail, "Aurora"].filter(Boolean).join(" · ");
  }, [detail, title]);
  return null;
}
