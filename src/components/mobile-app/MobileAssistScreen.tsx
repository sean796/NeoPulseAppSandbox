import { useEffect } from "react";
import { Download, Trash2 } from "lucide-react";
import { PulseAssistChatPanel } from "@/components/pulse-assist/PulseAssistChatPanel";
import { PulseAssistHeaderActionsProvider } from "@/components/pulse-assist/pulse-assist-header-actions";
import { usePulseAssistHeaderActions } from "@/components/pulse-assist/pulse-assist-header-actions-context";
import { useAgentRunsContext } from "@/contexts/use-agent-runs-context";
import { MobileAssistInventoryWarm } from "./MobileAssistInventoryWarm";

function MobileAssistHeaderActions() {
  const actions = usePulseAssistHeaderActions();
  return (
    <div className="flex h-8 shrink-0 items-center gap-1.5">
      <button
        type="button"
        className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-900 text-zinc-300"
        aria-label="Download debug log"
        title="Download debug log"
        onClick={() => actions?.get().downloadDebug()}
      >
        <Download className="h-4 w-4" aria-hidden />
      </button>
      <button
        type="button"
        className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-900 text-zinc-300"
        aria-label="Clear chat history"
        title="Clear chat history"
        onClick={() => actions?.get().clearChat()}
      >
        <Trash2 className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

export function MobileAssistScreen({ headerActions = false }: { headerActions?: boolean }) {
  const { setSidebarPanel } = useAgentRunsContext();

  useEffect(() => {
    setSidebarPanel("assist");
  }, [setSidebarPanel]);

  return (
    <PulseAssistHeaderActionsProvider>
      <div className="mobile-screen mobile-screen--assist flex h-full min-h-0 flex-col overflow-hidden">
        {headerActions ? (
          <div className="flex h-11 shrink-0 items-center justify-end px-3">
            <MobileAssistHeaderActions />
          </div>
        ) : null}
        <MobileAssistInventoryWarm />
        <PulseAssistChatPanel sidebarOpen />
      </div>
    </PulseAssistHeaderActionsProvider>
  );
}
