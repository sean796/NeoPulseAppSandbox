import { useEffect } from "react";
import { useDesignSurface } from "@/contexts/DesignSurfaceContext";
import { applyAppDesignTokens } from "@/lib/design-surface/design-surface-theme";

/** Applies the shared DesignSurfaceProvider tokens to `:root` without issuing a duplicate `/me` fetch. */
export function useAppDesignTokens(): void {
  const { design } = useDesignSurface();

  useEffect(() => {
    applyAppDesignTokens(design);
  }, [design]);
}
