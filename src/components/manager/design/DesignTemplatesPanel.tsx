import { useEffect, useState, type ReactNode } from "react";
import {
  applyLayoutPreset,
  cloneDesignFromTarget,
  fetchBrands,
  fetchDesignUsers,
  fetchLayoutPresets,
  type BrandRow,
  type DesignUserRow,
  type LayoutPresetSummary,
  type MyDesignData,
} from "@/lib/design-surface/design-surface-api";
import { useDesignSurface } from "@/contexts/DesignSurfaceContext";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui";
import { BULK_HEADER_SELECT_TRIGGER } from "@/components/keyword-research/bulk/bulk-workspace-header-styles";

type Props = {
  tabs: ReactNode;
  me: MyDesignData;
  onMeChange: (next: MyDesignData) => void;
};

/** Flat-well Template Gallery for curated multi-screen presets and Clone From Teammate. */
export function DesignTemplatesPanel({ tabs, me, onMeChange }: Props) {
  const { setDesignLocal } = useDesignSurface();
  const [presets, setPresets] = useState<LayoutPresetSummary[]>([]);
  const [brands, setBrands] = useState<BrandRow[]>([]);
  const [users, setUsers] = useState<DesignUserRow[]>([]);
  const [target, setTarget] = useState<string>("me");
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [appliedId, setAppliedId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  useEffect(() => {
    void fetchLayoutPresets().then((res) => {
      if (res.ok) setPresets(res.presets);
      else setErrorMsg(res.error);
    });
    if (me.canManageBrands) {
      void fetchBrands().then((res) => {
        if (res.ok) setBrands(res.brands);
      });
      void fetchDesignUsers().then((res) => {
        if (res.ok) setUsers(res.users);
      });
    }
  }, [me.canManageBrands]);

  async function handleApplyPreset(preset: LayoutPresetSummary) {
    setBusyId(preset.id);
    setErrorMsg("");
    setStatusMsg("");
    const res = await applyLayoutPreset(target, preset.id, false);
    setBusyId(null);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setAppliedId(preset.id);
    const affected = preset.resetAllSurfaces
      ? "all 18 screens"
      : preset.surfaces.join(", ");
    setStatusMsg(`Applied "${preset.name}" to ${target === "me" ? "My design" : target} (${affected}).`);
    if (target === "me") {
      onMeChange({ ...me, design: res.design });
      setDesignLocal(res.design);
    }
  }

  async function handleCloneTeammate() {
    if (!selectedUserId) return;
    setBusyId("clone");
    setErrorMsg("");
    setStatusMsg("");
    const res = await cloneDesignFromTarget(`user:${selectedUserId}`, target);
    setBusyId(null);
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    setStatusMsg(`Cloned teammate layout to ${target === "me" ? "My design" : target}.`);
    if (target === "me") {
      onMeChange({ ...me, design: res.design });
      setDesignLocal(res.design);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-black text-zinc-100">
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 bg-black px-4">
        <div className="flex min-w-0 items-center gap-3">
          {tabs}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {me.canManageBrands ? (
            <Select value={target} onValueChange={setTarget}>
              <SelectTrigger className={`${BULK_HEADER_SELECT_TRIGGER} w-[13rem]`}>
                <SelectValue placeholder="Apply target" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="me">My design</SelectItem>
                {brands.map((b) => (
                  <SelectItem key={b.slug} value={`brand:${b.slug}`}>
                    Brand: {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-8 pt-4">
        <div className="mb-4 flex min-h-6 items-center">
          {errorMsg ? (
            <p className="text-base text-red-400" role="alert">
              {errorMsg}
            </p>
          ) : statusMsg ? (
            <p className="text-base text-[#84BD00]" role="status">
              {statusMsg}
            </p>
          ) : (
            <p className="text-base text-zinc-400">
              One-click multi-screen layout presets. Every apply saves a revision snapshot for instant rollback.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {presets.map((preset) => {
            const isBusy = busyId === preset.id;
            const isApplied = appliedId === preset.id;
            return (
              <div
                key={preset.id}
                className="flex flex-col justify-between gap-4 bg-zinc-900 p-4"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-zinc-100">{preset.name}</h3>
                    <span className="shrink-0 bg-black px-2 py-0.5 text-base text-zinc-400">
                      {preset.role}
                    </span>
                  </div>

                  <div
                    className="flex flex-col gap-1.5 p-2.5"
                    style={{ backgroundColor: preset.swatches?.[0] ?? "#000000" }}
                    aria-hidden="true"
                  >
                    <div className="flex items-center justify-between pb-1">
                      <div className="flex items-center gap-1.5">
                        {(preset.swatches ?? []).map((hex, sIdx) => (
                          <span
                            key={sIdx}
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <span
                        className="h-2 w-10"
                        style={{ backgroundColor: preset.swatches?.[2] ?? "#84BD00" }}
                      />
                    </div>
                    {(preset.previewRows.length > 0 ? preset.previewRows : [[12]]).map((row, rIdx) => (
                      <div key={rIdx} className="grid grid-cols-12 gap-1.5">
                        {row.map((span, cIdx) => (
                          <div
                            key={cIdx}
                            style={{
                              gridColumn: `span ${Math.min(12, Math.max(1, span))} / span ${Math.min(12, Math.max(1, span))}`,
                              backgroundColor: preset.swatches?.[1] ?? "#27272a",
                            }}
                            className="h-5"
                          />
                        ))}
                      </div>
                    ))}
                  </div>

                  <p className="text-base text-zinc-400">{preset.description}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="truncate text-base text-zinc-400" title={preset.surfaces.join(", ")}>
                    {preset.resetAllSurfaces
                      ? "All 18 surfaces"
                      : preset.surfaces.join(", ")}
                  </span>
                  <Button
                    type="button"
                    variant={isApplied ? "secondary" : "run"}
                    disabled={busyId !== null}
                    onClick={() => void handleApplyPreset(preset)}
                    className="w-[10.5rem] shrink-0"
                  >
                    {isBusy ? "Applying..." : isApplied ? "Applied" : "Apply Preset"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>

        {me.canManageBrands ? (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 bg-zinc-900 p-4">
            <div className="flex flex-col gap-0.5">
              <h3 className="text-base font-semibold text-zinc-100">Clone From Teammate</h3>
              <p className="text-base text-zinc-400">
                Copy another team member&apos;s full layout and visual tokens into {target === "me" ? "My design" : target}.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                <SelectTrigger className={`${BULK_HEADER_SELECT_TRIGGER} w-[16rem]`}>
                  <SelectValue placeholder="Choose teammate" />
                </SelectTrigger>
                <SelectContent>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={String(u.id)}>
                      {u.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="run"
                disabled={!selectedUserId || busyId !== null}
                onClick={() => void handleCloneTeammate()}
                className="w-[10.5rem] shrink-0"
              >
                {busyId === "clone" ? "Cloning..." : "Clone Layout"}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
