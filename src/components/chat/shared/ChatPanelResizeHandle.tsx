import React from "react";
import { ResizableHandle } from "@/ui";

import { cn } from "@/lib/utils";

export function ChatPanelResizeHandle(): React.ReactElement {
  return (
    <ResizableHandle
      aria-label="Resize panel"
      className={cn(
        "w-px bg-[hsl(var(--chat-border))] after:w-2",
        "transition-colors hover:bg-[hsl(var(--chat-accent)/0.6)]",
      )}
    />
  );
}
