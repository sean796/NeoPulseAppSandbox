import { useEffect, useMemo, useState } from "react";
import { useDesignSurface } from "@/contexts/DesignSurfaceContext";
import {
  DEFAULT_WHITE_LABEL_THEME,
  EMBEDDED_PULSE_THEME,
  type WhiteLabelThemeConfig,
} from "@/components/white-label-report/white-label-report-theme";
import {
  factoryAgencyBrandDesign,
  type DesignDocument,
} from "@/lib/design-surface/design-surface-catalog";
import { designToWhiteLabelTheme } from "@/lib/design-surface/design-surface-theme";
import { fetchShareBrandDesign } from "@/lib/design-surface/design-surface-api";

export type ReportDesign = {
  design: DesignDocument;
  theme: WhiteLabelThemeConfig;
  /** Set when the saved design could not be loaded. The factory design is shown instead, and the error is visible here. */
  loadError: string | null;
};

/**
 * Logged-in Pulse report: the signed-in user's live design from DesignSurfaceContext.
 * Share link: the saved design of the login that issued the share, or the client's brand when that login has not saved one.
 * Until the design loads, the factory design for that surface is shown.
 */
export function useReportDesign(args: { embedded: boolean; clientSlug: string }): ReportDesign {
  const { embedded, clientSlug } = args;
  const signedInSurface = useDesignSurface();
  const base = embedded ? EMBEDDED_PULSE_THEME : DEFAULT_WHITE_LABEL_THEME;
  const shareFactory = useMemo(() => factoryAgencyBrandDesign(), []);

  const [shareLoaded, setShareLoaded] = useState<{
    key: string;
    design: DesignDocument | null;
    error: string | null;
  }>({
    key: "",
    design: null,
    error: null,
  });
  const shareKey = embedded ? "" : `share:${clientSlug}`;

  useEffect(() => {
    if (embedded) return;
    let cancelled = false;
    void fetchShareBrandDesign(clientSlug).then((res) => {
      if (cancelled) return;
      setShareLoaded(
        res.ok === true
          ? { key: shareKey, design: res.design, error: null }
          : { key: shareKey, design: null, error: res.error },
      );
    });
    return () => {
      cancelled = true;
    };
  }, [embedded, clientSlug, shareKey]);

  const currentShare = !embedded && shareLoaded.key === shareKey ? shareLoaded : null;
  const design = embedded ? signedInSurface.design : (currentShare?.design ?? shareFactory);
  const loadError = embedded ? signedInSurface.loadError : (currentShare?.error ?? null);
  const theme = useMemo(() => designToWhiteLabelTheme(design, base), [design, base]);
  return { design, theme, loadError };
}
