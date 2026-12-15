import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/ui";
import { useDesignSurface } from "@/contexts/DesignSurfaceContext";
import { applyAppDesignTokens } from "@/lib/design-surface/design-surface-theme";
import {
  DESIGN_COLOR_CONTROLS,
  DESIGN_RADIUS_MAX,
  DESIGN_RADIUS_MIN,
  isDesignColor,
  type DesignDocument,
} from "@/lib/design-surface/design-surface-catalog";
import {
  issueDesignToken,
  patchMyDesign,
  resetMyDesign,
  revokeDesignToken,
  type MyDesignData,
} from "@/lib/design-surface/design-surface-api";
import {
  emptyUserLiveViewOwner,
  resolveUserLiveViewSummary,
} from "@/lib/design-surface/user-live-view";
import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { EMBEDDED_PULSE_THEME } from "@/components/white-label-report/white-label-report-theme";
import { DesignEditor } from "@/components/manager/design/DesignEditor";
import { DesignPreviewCard } from "@/components/manager/design/DesignPreviewCard";
import { DesignWorkspace } from "@/components/manager/design/DesignWorkspace";

type Busy = "save" | "reset" | "token" | null;

const CARD = "flex flex-col gap-3 bg-zinc-900 p-3";
const LIVE_VIEW_WELL =
  "flex h-[4.5rem] shrink-0 flex-col justify-center gap-1 bg-zinc-900 px-3 py-2";

export function DesignMyPanel({
  tabs,
  me,
  onMeChange,
}: {
  tabs: ReactNode;
  me: MyDesignData;
  onMeChange: (next: MyDesignData) => void;
}) {
  const { setDesignLocal } = useDesignSurface();
  const [draft, setDraft] = useState<DesignDocument>(me.design);
  const savedRef = useRef(me.design);
  savedRef.current = me.design;
  useEffect(() => {
    applyAppDesignTokens(draft);
  }, [draft]);
  useEffect(() => () => applyAppDesignTokens(savedRef.current), []);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [tokenLabel, setTokenLabel] = useState("");
  const [newToken, setNewToken] = useState<string | null>(null);
  const tokens = me.tokens ?? [];

  const dirty = JSON.stringify(draft) !== JSON.stringify(me.design);
  const colorsValid = DESIGN_COLOR_CONTROLS.every(({ key }) => isDesignColor(draft.color[key]));
  const radiusValid =
    Number.isInteger(draft.shape.radius) &&
    draft.shape.radius >= DESIGN_RADIUS_MIN &&
    draft.shape.radius <= DESIGN_RADIUS_MAX;
  const canSave = dirty && colorsValid && radiusValid && busy === null;
  const mcpUrl = new URL(backendApiUrl("/design-surface/mcp"), window.location.origin).toString();

  const save = async () => {
    setBusy("save");
    setError(null);
    const res = await patchMyDesign(draft);
    setBusy(null);
    if (res.ok === false) {
      setError(res.error);
      return;
    }
    onMeChange({ ...me, design: res.design, liveView: res.liveView ?? me.liveView });
    setDesignLocal(res.design);
    setDraft(res.design);
  };

  const resetToFactory = async () => {
    setBusy("reset");
    setError(null);
    const res = await resetMyDesign();
    setBusy(null);
    setConfirmReset(false);
    if (res.ok === false) {
      setError(res.error);
      return;
    }
    onMeChange({ ...me, design: res.design, liveView: res.liveView ?? me.liveView });
    setDesignLocal(res.design);
    setDraft(res.design);
  };

  const issueToken = async () => {
    setBusy("token");
    setError(null);
    const res = await issueDesignToken(tokenLabel.trim() || undefined);
    setBusy(null);
    if (res.ok === false) {
      setError(res.error);
      return;
    }
    setTokenLabel("");
    setNewToken(res.token);
    const nextTokens = res.tokens ?? (res.tokenRow ? [res.tokenRow, ...tokens] : tokens);
    onMeChange({ ...me, hasToken: true, tokens: nextTokens });
  };

  const revokeToken = async (tokenId?: number) => {
    setBusy("token");
    setError(null);
    const res = await revokeDesignToken(tokenId);
    setBusy(null);
    if (res.ok === false) {
      setError(res.error);
      return;
    }
    const nextTokens =
      res.tokens ?? (typeof tokenId === "number" ? tokens.filter((t) => t.id !== tokenId) : []);
    if (nextTokens.length === 0) setNewToken(null);
    onMeChange({ ...me, hasToken: res.hasToken, tokens: nextTokens });
  };

  const actions = (
    <>
      <span className="inline-flex w-24 shrink-0 [&>button]:w-full">
        <Button variant="quiet" onClick={() => setDraft(me.design)} disabled={!dirty || busy !== null}>
          Discard
        </Button>
      </span>
      <span className="inline-flex w-28 shrink-0 [&>button]:w-full">
        <Button variant="tool" onClick={save} disabled={!canSave}>
          Save design
        </Button>
      </span>
    </>
  );

  const liveView = resolveUserLiveViewSummary(
    me.liveView,
    emptyUserLiveViewOwner(me.liveView?.owner),
    me.design,
    "user",
  );
  const ownerLabel = liveView.owner.email || liveView.owner.displayName || "Your account";

  const editor = (
    <div className="flex min-w-0 flex-col gap-4">
      <section className={LIVE_VIEW_WELL} aria-label="My Live View summary" role="status">
        <p className="truncate text-base font-semibold text-zinc-100">My Live View · {ownerLabel}</p>
        <p className="truncate text-base text-zinc-400 tabular-nums">
          Scope user · {liveView.customizedSurfaceCount} customized surfaces ·{" "}
          {liveView.customWidgetCount} custom widgets
          {liveView.hasCustomizations ? "" : " · matches factory until you change it"}
        </p>
      </section>
      {!colorsValid || !radiusValid ? (
        <p className="text-base text-red-400" role="alert">
          Fix the highlighted values before saving.
        </p>
      ) : null}
      {error ? (
        <p className="text-base text-red-400" role="alert">
          {error}
        </p>
      ) : null}

      <DesignEditor value={draft} onChange={setDraft} disabled={busy !== null} />

      <div className="grid gap-4 md:grid-cols-2">
        <section className={CARD}>
          <h3 className="text-base font-semibold text-zinc-100">Emergency reset</h3>
          <p className="text-base text-zinc-400">
            Replaces your design with the factory Pulse look. Brand designs and other users are not changed.
          </p>
          <div className="mt-auto flex flex-wrap items-center gap-2">
            {confirmReset ? (
              <>
                <Button variant="danger" onClick={resetToFactory} disabled={busy !== null}>
                  Confirm reset to factory
                </Button>
                <Button variant="quiet" onClick={() => setConfirmReset(false)} disabled={busy !== null}>
                  Cancel
                </Button>
              </>
            ) : (
              <Button variant="danger" onClick={() => setConfirmReset(true)} disabled={busy !== null}>
                Reset to factory
              </Button>
            )}
          </div>
        </section>

        <section className={CARD}>
          <h3 className="text-base font-semibold text-zinc-100">Agent access</h3>
          <p className="break-all text-base text-zinc-400">{mcpUrl}</p>
          <div className="flex h-8 items-center gap-2">
            <input
              type="text"
              value={tokenLabel}
              onChange={(e) => setTokenLabel(e.target.value)}
              placeholder="Token label (e.g. Cursor)"
              aria-label="Token label"
              maxLength={120}
              disabled={busy !== null}
              className="h-8 min-w-0 flex-1 rounded-none border-0 bg-black px-2.5 text-base text-zinc-100 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2"
            />
            <span className="inline-flex w-32 shrink-0 [&>button]:w-full">
              <Button variant="tool" onClick={() => void issueToken()} disabled={busy !== null}>
                Create token
              </Button>
            </span>
          </div>
          <div className="flex h-8 min-w-0 items-center gap-2">
            {newToken ? (
              <>
                <input
                  readOnly
                  aria-label="New agent token"
                  value={newToken}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-8 min-w-0 flex-1 rounded-none border-0 bg-black px-2.5 text-base text-zinc-100"
                />
                <span className="inline-flex w-20 shrink-0 [&>button]:w-full">
                  <Button variant="quiet" onClick={() => void navigator.clipboard.writeText(newToken)}>
                    Copy
                  </Button>
                </span>
              </>
            ) : (
              <p className="truncate text-base text-zinc-500">
                Existing tokens stay active when you create another.
              </p>
            )}
          </div>
          {tokens.length > 0 ? (
            <ul className="flex flex-col gap-1.5" aria-label="Active tokens">
              {tokens.map((tok) => (
                <li
                  key={tok.id}
                  className="flex h-9 items-center justify-between gap-2 bg-black px-2.5 text-base"
                >
                  <span className="min-w-0 truncate text-zinc-100" title={tok.label}>
                    {tok.label}
                    {Array.isArray(tok.allowedWriteTargets)
                      ? ` · ${tok.allowedWriteTargets.length > 0 ? tok.allowedWriteTargets.join(", ") : "no write targets"}`
                      : ""}
                  </span>
                  <span className="shrink-0 tabular-nums text-zinc-500">
                    {tok.lastUsedAt ? `Used ${tok.lastUsedAt.slice(0, 10)}` : `Created ${tok.createdAt.slice(0, 10)}`}
                  </span>
                  <span className="inline-flex w-24 shrink-0 [&>button]:w-full">
                    <Button
                      variant="danger"
                      onClick={() => void revokeToken(tok.id)}
                      disabled={busy !== null}
                    >
                      Revoke
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-base text-zinc-500">No active tokens yet.</p>
          )}
        </section>
      </div>
    </div>
  );

  return (
    <DesignWorkspace
      tabs={tabs}
      actions={actions}
      editor={editor}
      preview={<DesignPreviewCard design={draft} base={EMBEDDED_PULSE_THEME} />}
    />
  );
}
