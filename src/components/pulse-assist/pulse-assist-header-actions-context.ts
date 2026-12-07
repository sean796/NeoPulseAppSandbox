import { createContext, useContext } from "react";

export type PulseAssistHeaderActions = {
  downloadDebug: () => void;
  clearChat: () => void;
};

export type PulseAssistHeaderActionsApi = {
  get: () => PulseAssistHeaderActions;
  set: (actions: PulseAssistHeaderActions) => void;
};

export const PulseAssistHeaderActionsContext = createContext<PulseAssistHeaderActionsApi | null>(null);

/** Null when the chat panel is not inside the sidebar shell (mobile assist keeps its own icons). */
export function usePulseAssistHeaderActions(): PulseAssistHeaderActionsApi | null {
  return useContext(PulseAssistHeaderActionsContext);
}
