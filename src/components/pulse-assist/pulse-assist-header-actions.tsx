import { useMemo, useRef, type ReactNode } from "react";
import {
  PulseAssistHeaderActionsContext,
  type PulseAssistHeaderActions,
  type PulseAssistHeaderActionsApi,
} from "./pulse-assist-header-actions-context";

const noop = () => {};

const EMPTY_ACTIONS: PulseAssistHeaderActions = {
  downloadDebug: noop,
  clearChat: noop,
};

/** Shell owns the icon buttons. The chat panel registers what they do. */
export function PulseAssistHeaderActionsProvider({ children }: { children: ReactNode }) {
  const ref = useRef<PulseAssistHeaderActions>(EMPTY_ACTIONS);
  const api = useMemo<PulseAssistHeaderActionsApi>(
    () => ({
      get: () => ref.current,
      set: (actions) => {
        ref.current = actions;
      },
    }),
    [],
  );
  return (
    <PulseAssistHeaderActionsContext.Provider value={api}>
      {children}
    </PulseAssistHeaderActionsContext.Provider>
  );
}
