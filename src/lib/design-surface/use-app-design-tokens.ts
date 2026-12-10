import { useContext, useEffect } from "react";
import { AuthContext } from "@/contexts/AuthContext";
import { logger } from "@/lib/logger";
import { fetchMyDesign } from "@/lib/design-surface/design-surface-api";
import { applyAppDesignTokens } from "@/lib/design-surface/design-surface-theme";

/** Applies the signed-in user's saved app-screen tokens to `:root` so every main screen uses them. */
export function useAppDesignTokens(): void {
  const auth = useContext(AuthContext);
  const signedIn = Boolean(auth?.user);

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    void fetchMyDesign().then((res) => {
      if (cancelled) return;
      if (res.ok === true) {
        applyAppDesignTokens(res.design);
      } else {
        logger.error("[design-surface] saved app tokens could not load", res.error);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
}
