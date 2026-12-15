import { createContext, useContext, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";

export type PropertiesToolbarBridge = {
  siteSearchQuery: string;
  onSearchChange: (query: string) => void;
  editorialPackageFilter: "all" | "standard" | "lite" | "unassigned";
  setEditorialPackageFilter: Dispatch<SetStateAction<"all" | "standard" | "lite" | "unassigned">>;
  editorialMonthOptions: Array<{ key: string; label: string }>;
  editorialSelectedMonthKey: string;
  setEditorialSelectedMonthKey: Dispatch<SetStateAction<string>>;
};

const PropertiesToolbarBridgeContext = createContext<PropertiesToolbarBridge | null>(null);
const PublishPropertiesToolbarContext = createContext<(next: PropertiesToolbarBridge | null) => void>(() => {});

export function PropertiesToolbarBridgeProvider({ children }: { children: ReactNode }) {
  const [bridge, setBridge] = useState<PropertiesToolbarBridge | null>(null);
  const publish = useMemo(() => (next: PropertiesToolbarBridge | null) => setBridge(next), []);
  return (
    <PublishPropertiesToolbarContext.Provider value={publish}>
      <PropertiesToolbarBridgeContext.Provider value={bridge}>{children}</PropertiesToolbarBridgeContext.Provider>
    </PublishPropertiesToolbarContext.Provider>
  );
}

export function usePropertiesToolbarBridge(): PropertiesToolbarBridge | null {
  return useContext(PropertiesToolbarBridgeContext);
}

export function usePublishPropertiesToolbar(): (next: PropertiesToolbarBridge | null) => void {
  return useContext(PublishPropertiesToolbarContext);
}
