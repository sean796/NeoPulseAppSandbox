import { useEffect, useState, type ReactNode } from "react";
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
import { DesignWorkspace } from "@/components/manager/design/DesignWorkspace";

/** Owner and admin debug view. Shows any user's design read-only. */
export function DesignUsersPanel({ tabs }: { tabs: ReactNode }) {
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

  const dock =
    users === null && error === null ? (
      <p className="text-base text-zinc-400" role="status">
        Loading users…
      </p>
    ) : error && users === null ? (
      <p className="text-base text-red-400" role="alert">
        {error}
      </p>
    ) : (users ?? []).length === 0 ? (
      <p className="text-base text-zinc-400">No users on your teams.</p>
    ) : (
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {(users ?? []).map((u) => (
          <button
            key={u.id}
            type="button"
            aria-pressed={u.id === selectedId}
            onClick={() => void view(u.id)}
            className={cn(
              "flex h-9 w-full shrink-0 items-center px-2.5 text-left text-base transition-colors",
              u.id === selectedId ? "bg-zinc-800 text-zinc-100" : "bg-black text-zinc-400 hover:text-zinc-100",
            )}
          >
            <span className="min-w-0 truncate">{u.email}</span>
          </button>
        ))}
      </div>
    );

  const editor = (
    <div className="flex min-w-0 flex-col gap-4">
      {error && users !== null ? (
        <p className="text-base text-red-400" role="alert">
          {error}
        </p>
      ) : null}
      {design ? (
        <>
          <p className="text-base text-zinc-400" role="status">
            Viewing {viewing}. Read only.
          </p>
          <DesignEditor value={design} onChange={() => undefined} disabled />
        </>
      ) : (
        <p className="text-base text-zinc-400">
          {users !== null && users.length === 0 ? "No users on your teams." : "Select a user to view their design."}
        </p>
      )}
    </div>
  );

  return (
    <DesignWorkspace
      tabs={tabs}
      dock={dock}
      editor={editor}
      preview={design ? <DesignPreviewCard design={design} base={EMBEDDED_PULSE_THEME} /> : null}
    />
  );
}
