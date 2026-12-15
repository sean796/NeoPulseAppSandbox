import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { fetchMyDesign, type MyDesignData } from "@/lib/design-surface/design-surface-api";
import { DesignMyPanel } from "@/components/manager/design/DesignMyPanel";
import { DesignBrandsPanel } from "@/components/manager/design/DesignBrandsPanel";
import { DesignUsersPanel } from "@/components/manager/design/DesignUsersPanel";
import { DesignTemplatesPanel } from "@/components/manager/design/DesignTemplatesPanel";

type DesignSection = "mine" | "templates" | "brands" | "users";

const SECTION_LABELS: Record<DesignSection, string> = {
  mine: "My Live View",
  templates: "Templates",
  brands: "Brand designs",
  users: "User Live Views",
};

/** Design settings pane: the signed-in user's design, brand designs, and owner or admin user view. */
export function DesignSettingsContent() {
  const [me, setMe] = useState<MyDesignData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [section, setSection] = useState<DesignSection>("mine");

  useEffect(() => {
    void fetchMyDesign().then((res) => {
      if (res.ok === true) setMe(res);
      else setLoadError(res.error);
    });
  }, []);

  if (loadError) {
    return (
      <div className="p-4">
        <p className="text-base text-red-400" role="alert">
          {loadError}
        </p>
      </div>
    );
  }
  if (!me) {
    return (
      <div className="p-4">
        <p className="text-base text-zinc-400" role="status">
          Loading design…
        </p>
      </div>
    );
  }

  const sections: DesignSection[] = me.canManageBrands
    ? ["mine", "templates", "brands", "users"]
    : ["mine", "templates", "brands"];

  const tabs = (
    <nav className="inline-flex items-center gap-1" aria-label="Design sections">
      {sections.map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={section === id}
          onClick={() => setSection(id)}
          className={cn(
            "inline-flex h-8 items-center px-3 text-base font-medium transition-colors",
            section === id ? "bg-zinc-800 text-zinc-100" : "bg-black text-zinc-400 hover:text-zinc-100",
          )}
        >
          {SECTION_LABELS[id]}
        </button>
      ))}
    </nav>
  );

  if (section === "mine") {
    return <DesignMyPanel tabs={tabs} me={me} onMeChange={setMe} />;
  }
  if (section === "templates") {
    return <DesignTemplatesPanel tabs={tabs} me={me} onMeChange={setMe} />;
  }
  if (section === "brands") {
    return <DesignBrandsPanel tabs={tabs} canEdit={me.canManageBrands} />;
  }
  return <DesignUsersPanel tabs={tabs} />;
}
