import { useState } from "react";
import { Button } from "@/ui";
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
import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { EMBEDDED_PULSE_THEME } from "@/components/white-label-report/white-label-report-theme";
import { DesignEditor } from "@/components/manager/design/DesignEditor";
import { DesignPreviewCard } from "@/components/manager/design/DesignPreviewCard";

type Busy = "save" | "reset" | "token" | null;

const CARD = "flex flex-col gap-3 rounded-xl bg-zinc-900/50 p-5";

export function DesignMyPanel({
  me,
  onMeChange,
}: {
  me: MyDesignData;
  onMeChange: (next: MyDesignData) => void;
}) {
  const [draft, setDraft] = useState<DesignDocument>(me.design);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);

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
    onMeChange({ ...me, design: res.design });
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
    onMeChange({ ...me, design: res.design });
    setDraft(res.design);
  };

  const issueToken = async () => {
    setBusy("token");
    setError(null);
    const res = await issueDesignToken();
    setBusy(null);
    if (res.ok === false) {
      setError(res.error);
      return;
    }
    setNewToken(res.token);
    onMeChange({ ...me, hasToken: true });
  };

  const revokeToken = async () => {
    setBusy("token");
    setError(null);
    const res = await revokeDesignToken();
    setBusy(null);
    if (res.ok === false) {
      setError(res.error);
      return;
    }
    setNewToken(null);
    onMeChange({ ...me, hasToken: res.hasToken });
  };

  return (
    <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-full bg-zinc-900 px-3 py-1 text-base text-zinc-300" role="status">
            <span className={dirty ? "size-2 rounded-full bg-amber-400" : "size-2 rounded-full bg-zinc-500"} />
            {dirty ? "Unsaved changes" : "All changes saved"}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="quiet" onClick={() => setDraft(me.design)} disabled={!dirty || busy !== null}>
              Discard
            </Button>
            <Button variant="tool" onClick={save} disabled={!canSave}>
              Save design
            </Button>
          </div>
        </div>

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

        <div className="grid gap-6 md:grid-cols-2">
          <section className={CARD}>
            <h3 className="text-xl font-semibold tracking-tight text-zinc-100">Emergency reset</h3>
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
            <h3 className="text-xl font-semibold tracking-tight text-zinc-100">Agent access</h3>
            <p className="break-all text-base text-zinc-400">{mcpUrl}</p>
            {newToken ? (
              <div className="flex min-w-0 items-center gap-2">
                <input
                  readOnly
                  aria-label="New agent token"
                  value={newToken}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-8 min-w-0 flex-1 rounded-md bg-zinc-950 px-2.5 text-base text-zinc-100"
                />
                <Button variant="quiet" onClick={() => void navigator.clipboard.writeText(newToken)}>
                  Copy
                </Button>
              </div>
            ) : (
              <p className="text-base text-zinc-500">
                {me.hasToken ? "Token active. A new one replaces it." : "No token yet."}
              </p>
            )}
            <div className="mt-auto flex flex-wrap items-center gap-2">
              <Button variant="tool" onClick={issueToken} disabled={busy !== null}>
                {me.hasToken ? "Generate new token" : "Generate token"}
              </Button>
              {me.hasToken ? (
                <Button variant="danger" onClick={revokeToken} disabled={busy !== null}>
                  Revoke token
                </Button>
              ) : null}
            </div>
          </section>
        </div>
      </div>

      <aside className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-4">
        <h3 className="text-xl font-semibold tracking-tight text-zinc-100">Live preview</h3>
        <DesignPreviewCard design={draft} base={EMBEDDED_PULSE_THEME} />
      </aside>
    </div>
  );
}
