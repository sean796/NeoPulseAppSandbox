import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { fetchMyDesign, type MyDesignData } from "@/lib/design-surface/design-surface-api";
import { DesignMyPanel } from "@/components/manager/design/DesignMyPanel";
import { DesignBrandsPanel } from "@/components/manager/design/DesignBrandsPanel";
import { DesignUsersPanel } from "@/components/manager/design/DesignUsersPanel";

type DesignSection = "mine" | "brands" | "users";

const SECTION_LABELS: Record<DesignSection, string> = {
  mine: "My design",
  brands: "Brand designs",
  users: "Users",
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
      <p className="text-base text-red-400" role="alert">
        {loadError}
      </p>
    );
  }
  if (!me) {
    return (
      <p className="text-base text-muted-foreground" role="status">
        Loading design…
      </p>
    );
  }

  const sections: DesignSection[] = me.canManageBrands ? ["mine", "brands", "users"] : ["mine", "brands"];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <nav className="inline-flex w-fit gap-1 rounded-lg bg-zinc-950 p-1" aria-label="Design sections">
        {sections.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={section === id}
            onClick={() => setSection(id)}
            className={cn(
              "inline-flex h-8 items-center rounded-md px-3.5 text-base font-medium transition-colors",
              section === id ? "bg-zinc-800 text-zinc-100" : "bg-black text-zinc-400 hover:text-zinc-100",
            )}
          >
            {SECTION_LABELS[id]}
          </button>
        ))}
      </nav>

      {section === "mine" ? (
        <DesignMyPanel me={me} onMeChange={setMe} />
      ) : section === "brands" ? (
        <DesignBrandsPanel canEdit={me.canManageBrands} />
      ) : (
        <DesignUsersPanel />
      )}
    </div>
  );
}
