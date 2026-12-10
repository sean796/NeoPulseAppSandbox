import { useContext, useEffect, useMemo, useState } from "react";
import { AuthContext } from "@/contexts/AuthContext";
import {
  DEFAULT_WHITE_LABEL_THEME,
  EMBEDDED_PULSE_THEME,
  type WhiteLabelThemeConfig,
} from "@/components/white-label-report/white-label-report-theme";
import {
  factoryAgencyBrandDesign,
  factoryUserDesign,
  type DesignDocument,
} from "@/lib/design-surface/design-surface-catalog";
import { designToWhiteLabelTheme } from "@/lib/design-surface/design-surface-theme";
import { fetchMyDesign, fetchShareBrandDesign } from "@/lib/design-surface/design-surface-api";

export type ReportDesign = {
  design: DesignDocument;
  theme: WhiteLabelThemeConfig;
  /** Set when the saved design could not be loaded. The factory design is shown instead, and the error is visible here. */
  loadError: string | null;
};

/**
 * Logged-in Pulse report: the signed-in user's design.
 * Share link: the saved design of the login that issued the share, or the client's brand when that login has not saved one.
 * Until the design loads, the factory design for that surface is shown.
 */
export function useReportDesign(args: { embedded: boolean; clientSlug: string }): ReportDesign {
  const { embedded, clientSlug } = args;
  const auth = useContext(AuthContext);
  const userEmail = (auth?.user?.email || "").trim().toLowerCase();
  const base = embedded ? EMBEDDED_PULSE_THEME : DEFAULT_WHITE_LABEL_THEME;
  const factory = useMemo(
    () => (embedded ? factoryUserDesign() : factoryAgencyBrandDesign()),
    [embedded],
  );

  const [loaded, setLoaded] = useState<{ key: string; design: DesignDocument | null; error: string | null }>({
    key: "",
    design: null,
    error: null,
  });
  const key = embedded ? `me:${userEmail}` : `share:${clientSlug}`;

  useEffect(() => {
    let cancelled = false;
    const request = embedded
      ? fetchMyDesign().then((res) => (res.ok === true ? { design: res.design, error: null } : { design: null, error: res.error }))
      : fetchShareBrandDesign(clientSlug).then((res) =>
          res.ok === true ? { design: res.design, error: null } : { design: null, error: res.error },
        );
    void request.then((result) => {
      if (!cancelled) setLoaded({ key, ...result });
    });
    return () => {
      cancelled = true;
    };
  }, [embedded, clientSlug, key]);

  const current = loaded.key === key ? loaded : null;
  const design = current?.design ?? factory;
  const theme = useMemo(() => designToWhiteLabelTheme(design, base), [design, base]);
  return { design, theme, loadError: current?.error ?? null };
}
