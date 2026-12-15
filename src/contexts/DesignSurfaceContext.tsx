import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { AuthContext } from "@/contexts/AuthContext";
import { logger } from "@/lib/logger";
import { fetchMyDesign } from "@/lib/design-surface/design-surface-api";
import { factoryUserDesign, type DesignDocument } from "@/lib/design-surface/design-surface-catalog";
import { applyAppDesignTokens } from "@/lib/design-surface/design-surface-theme";
import {
  resolveSurfaceLayout,
  type SurfaceId,
  type WidgetSurfaceLayout,
} from "@/lib/design-surface/design-surface-widgets";
import {
  emptyUserLiveViewOwner,
  resolveUserLiveViewSummary,
  type UserLiveViewSummary,
} from "@/lib/design-surface/user-live-view";

export type DesignSurfaceContextValue = {
  design: DesignDocument;
  liveView: UserLiveViewSummary;
  loaded: boolean;
  loadError: string | null;
  refresh: () => void;
  setDesignLocal: (next: DesignDocument) => void;
};

const DesignSurfaceContext = createContext<DesignSurfaceContextValue | null>(null);

export function DesignSurfaceProvider({ children }: { children: ReactNode }) {
  const auth = useContext(AuthContext);
  const userKey = (auth?.user?.email || "").trim().toLowerCase();
  const signedIn = Boolean(auth?.user);
  const factory = useMemo(() => factoryUserDesign(), []);
  const owner = useMemo(
    () =>
      emptyUserLiveViewOwner({
        userId: typeof auth?.user?.id === "number" ? auth.user.id : 0,
        email: auth?.user?.email ?? "",
        displayName: auth?.user?.displayName ?? "",
      }),
    [auth?.user?.displayName, auth?.user?.email, auth?.user?.id],
  );

  const [state, setState] = useState<{
    key: string;
    design: DesignDocument | null;
    liveView: UserLiveViewSummary | null;
    error: string | null;
  }>({ key: "", design: null, liveView: null, error: null });
  const [nonce, setNonce] = useState(0);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  const setDesignLocal = useCallback(
    (next: DesignDocument) => {
      applyAppDesignTokens(next);
      setState({
        key: userKey,
        design: next,
        liveView: resolveUserLiveViewSummary(null, owner, next, "user"),
        error: null,
      });
    },
    [owner, userKey],
  );

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    void fetchMyDesign().then((res) => {
      if (cancelled) return;
      if (res.ok === true) {
        applyAppDesignTokens(res.design);
        setState({
          key: userKey,
          design: res.design,
          liveView: resolveUserLiveViewSummary(res.liveView, owner, res.design, "user"),
          error: null,
        });
      } else {
        logger.error("[design-surface] saved design could not load", res.error);
        setState({ key: userKey, design: null, liveView: null, error: res.error });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [owner, signedIn, userKey, nonce]);

  const current = state.key === userKey ? state : null;
  const value = useMemo<DesignSurfaceContextValue>(() => {
    const design = current?.design ?? factory;
    return {
      design,
      liveView: resolveUserLiveViewSummary(current?.liveView, owner, design, "user"),
      loaded: Boolean(current?.design),
      loadError: current?.error ?? null,
      refresh,
      setDesignLocal,
    };
  }, [current, factory, owner, refresh, setDesignLocal]);

  return <DesignSurfaceContext.Provider value={value}>{children}</DesignSurfaceContext.Provider>;
}

export function useDesignSurface(): DesignSurfaceContextValue {
  const ctx = useContext(DesignSurfaceContext);
  const fallback = useMemo<DesignSurfaceContextValue>(() => {
    const design = factoryUserDesign();
    return {
      design,
      liveView: resolveUserLiveViewSummary(null, emptyUserLiveViewOwner(), design, "user"),
      loaded: false,
      loadError: null,
      refresh: () => {},
      setDesignLocal: () => {},
    };
  }, []);
  return ctx ?? fallback;
}

export function useSurfaceLayout(
  surfaceId: SurfaceId,
  overrideDesign?: DesignDocument | null,
): WidgetSurfaceLayout {
  const { design } = useDesignSurface();
  const active = overrideDesign ?? design;
  return useMemo(() => resolveSurfaceLayout(active, surfaceId), [active, surfaceId]);
}
