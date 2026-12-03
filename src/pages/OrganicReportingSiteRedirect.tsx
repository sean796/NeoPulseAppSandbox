import { useEffect } from "react";
import { Navigate, useLocation, useParams } from "react-router-dom";
import { useActiveWordPressSite } from "@/contexts/active-wordpress-site-context";

/** Legacy `/sites/:siteId/organic` deep link → set active site and open Reporting Hub. */
export default function OrganicReportingSiteRedirect() {
  const { siteId } = useParams<{ siteId: string }>();
  const location = useLocation();
  const { setActiveWordPressSiteId } = useActiveWordPressSite();
  const id = (siteId || "").trim();

  useEffect(() => {
    if (id) setActiveWordPressSiteId(id);
  }, [id, setActiveWordPressSiteId]);

  return <Navigate to={`/organic-reporting${location.search || ""}`} replace />;
}
