import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { EMBEDDED_PULSE_THEME } from "@/components/white-label-report/white-label-report-theme";
import type { DesignDocument } from "@/lib/design-surface/design-surface-catalog";
import {
  fetchDesignUser,
  fetchDesignUsers,
  type DesignUserRow,
} from "@/lib/design-surface/design-surface-api";
import { DesignEditor } from "@/components/manager/design/DesignEditor";
import { DesignPreviewCard } from "@/components/manager/design/DesignPreviewCard";

/** Owner and admin debug view. Shows any user's design read-only. */
export function DesignUsersPanel() {
  const [users, setUsers] = useState<DesignUserRow[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [design, setDesign] = useState<DesignDocument | null>(null);
  const [viewing, setViewing] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchDesignUsers().then((res) => {
      if (res.ok === true) setUsers(res.users);
      else setError(res.error);
    });
  }, []);

  const view = async (id: number) => {
    setSelectedId(id);
    setError(null);
    const res = await fetchDesignUser(id);
    if (res.ok === false) {
      setDesign(null);
      setError(res.error);
      return;
    }
    setDesign(res.design);
    setViewing(res.user.email);
  };

  if (users === null && error === null) {
    return (
      <p className="text-base text-muted-foreground" role="status">
        Loading users…
      </p>
    );
  }

  return (
    <div className="grid min-h-0 gap-6 xl:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_minmax(0,22rem)]">
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="text-base font-semibold text-foreground">Users</h3>
        {error && users === null ? (
          <p className="text-base text-red-400" role="alert">
            {error}
          </p>
        ) : null}
        {(users ?? []).map((u) => (
          <button
            key={u.id}
            type="button"
            aria-pressed={u.id === selectedId}
            onClick={() => void view(u.id)}
            className={cn(
              "flex min-w-0 flex-col items-start rounded-md px-2.5 py-1.5 text-left text-base transition-colors",
              u.id === selectedId
                ? "bg-zinc-800 text-zinc-100 ring-1 ring-white/15"
                : "bg-zinc-900/70 text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200",
            )}
          >
            <span className="w-full truncate">{u.email}</span>
            {u.display_name ? <span className="w-full truncate text-base opacity-80">{u.display_name}</span> : null}
          </button>
        ))}
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        {error && users !== null ? (
          <p className="text-base text-red-400" role="alert">
            {error}
          </p>
        ) : null}
        {design ? (
          <>
            <p className="text-base text-muted-foreground" role="status">
              Viewing {viewing} (read only)
            </p>
            <DesignEditor value={design} onChange={() => undefined} disabled />
          </>
        ) : (
          <p className="text-base text-muted-foreground">Select a user to view their design.</p>
        )}
      </div>

      <aside className="flex min-w-0 flex-col gap-2">
        <h3 className="text-base font-semibold text-foreground">Preview</h3>
        {design ? <DesignPreviewCard design={design} base={EMBEDDED_PULSE_THEME} /> : null}
      </aside>
    </div>
  );
}
