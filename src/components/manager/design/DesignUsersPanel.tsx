import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { EMBEDDED_PULSE_THEME } from "@/components/white-label-report/white-label-report-theme";
import type { DesignDocument } from "@/lib/design-surface/design-surface-catalog";
import {
  fetchDesignUser,
  fetchDesignUsers,
  type DesignUserRow,
} from "@/lib/design-surface/design-surface-api";
import {
  emptyUserLiveViewOwner,
  resolveUserLiveViewSummary,
  type UserLiveViewSummary,
} from "@/lib/design-surface/user-live-view";
import { DesignEditor } from "@/components/manager/design/DesignEditor";
import { DesignPreviewCard } from "@/components/manager/design/DesignPreviewCard";
import { DesignWorkspace } from "@/components/manager/design/DesignWorkspace";

const LIVE_VIEW_WELL =
  "flex h-[5.5rem] shrink-0 flex-col justify-center gap-1 bg-zinc-900 px-3 py-2";

/** Owner and admin debug view. Shows any user's Live View read-only. */
export function DesignUsersPanel({ tabs }: { tabs: ReactNode }) {
  const [users, setUsers] = useState<DesignUserRow[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [design, setDesign] = useState<DesignDocument | null>(null);
  const [liveView, setLiveView] = useState<UserLiveViewSummary | null>(null);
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
      setLiveView(null);
      setError(res.error);
      return;
    }
    setDesign(res.design);
    setLiveView(
      resolveUserLiveViewSummary(
        res.liveView,
        emptyUserLiveViewOwner({
          userId: res.user.id,
          email: res.user.email,
          displayName: res.user.displayName,
        }),
        res.design,
        "user",
      ),
    );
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
      {design && liveView ? (
        <>
          <section className={LIVE_VIEW_WELL} aria-label="User Live View summary" role="status">
            <p className="truncate text-base font-semibold text-zinc-100">
              User Live View · {viewing}
            </p>
            <p className="truncate text-base text-zinc-400 tabular-nums">
              Scope user · {liveView.customizedSurfaceCount} customized surfaces ·{" "}
              {liveView.customWidgetCount} custom widgets
            </p>
            <p className="truncate text-base text-amber-300/90">
              Read only. Writes require that user&apos;s own dsn_ token and target &quot;me&quot;.
            </p>
          </section>
          <DesignEditor value={design} onChange={() => undefined} disabled />
        </>
      ) : (
        <p className="text-base text-zinc-400">
          {users !== null && users.length === 0
            ? "No users on your teams."
            : "Select a user to view their Live View."}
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
