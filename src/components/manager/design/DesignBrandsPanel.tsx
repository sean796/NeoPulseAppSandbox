import { useCallback, useEffect, useState } from "react";
import { Button } from "@/ui";
import { cn } from "@/lib/utils";
import { DEFAULT_WHITE_LABEL_THEME } from "@/components/white-label-report/white-label-report-theme";
import {
  DESIGN_COLOR_CONTROLS,
  DESIGN_RADIUS_MAX,
  DESIGN_RADIUS_MIN,
  isDesignColor,
  type DesignDocument,
} from "@/lib/design-surface/design-surface-catalog";
import {
  assignBrand,
  createBrand,
  fetchAssignments,
  fetchBrands,
  patchBrand,
  resetBrand,
  type BrandRow,
  type DesignAssignment,
} from "@/lib/design-surface/design-surface-api";
import { fetchWhiteLabelAccountsOverview } from "@/lib/white-label-report/white-label-report-api";
import { DesignEditor } from "@/components/manager/design/DesignEditor";
import { DesignPreviewCard } from "@/components/manager/design/DesignPreviewCard";

const INPUT_CLASS =
  "h-8 min-w-0 rounded-none border-0 bg-zinc-900 px-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

type ClientOption = { slug: string; name: string };

/** Brand designs (share links) plus the client-to-brand assignments. Editing needs owner or admin. */
export function DesignBrandsPanel({ canEdit }: { canEdit: boolean }) {
  const [brands, setBrands] = useState<BrandRow[] | null>(null);
  const [assignments, setAssignments] = useState<DesignAssignment[]>([]);
  const [clients, setClients] = useState<ClientOption[] | null>(null);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [draft, setDraft] = useState<DesignDocument | null>(null);
  const [newName, setNewName] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectBrand = (brand: BrandRow) => {
    setSelectedSlug(brand.slug);
    setDraft(brand.design);
    setConfirmReset(false);
  };

  const load = useCallback(async () => {
    const [brandRes, assignRes, overview] = await Promise.all([
      fetchBrands(),
      fetchAssignments(),
      fetchWhiteLabelAccountsOverview({}),
    ]);
    if (brandRes.ok === false) {
      setError(brandRes.error);
      return;
    }
    setBrands(brandRes.brands);
    if (assignRes.ok === true) setAssignments(assignRes.assignments);
    else setError(assignRes.error);
    if (overview.ok === true) {
      setClients(overview.accounts.map((a) => ({ slug: a.site.slug, name: a.site.name })));
    } else {
      setError(overview.error);
    }
    const first = brandRes.brands.find((b) => b.isDefault) ?? brandRes.brands[0];
    if (first) {
      setSelectedSlug(first.slug);
      setDraft(first.design);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = brands?.find((b) => b.slug === selectedSlug) ?? null;
  const defaultBrand = brands?.find((b) => b.isDefault) ?? null;
  const draftValid =
    draft !== null &&
    DESIGN_COLOR_CONTROLS.every(({ key }) => isDesignColor(draft.color[key])) &&
    Number.isInteger(draft.shape.radius) &&
    draft.shape.radius >= DESIGN_RADIUS_MIN &&
    draft.shape.radius <= DESIGN_RADIUS_MAX;
  const dirty = selected !== null && draft !== null && JSON.stringify(draft) !== JSON.stringify(selected.design);

  const saveBrand = async () => {
    if (!selected || !draft) return;
    setBusy(true);
    setError(null);
    const res = await patchBrand(selected.slug, draft);
    setBusy(false);
    if (res.ok === false) {
      setError(res.error);
      return;
    }
    setBrands((prev) => prev?.map((b) => (b.slug === res.brand.slug ? res.brand : b)) ?? null);
    setDraft(res.brand.design);
  };

  const resetSelected = async () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    const res = await resetBrand(selected.slug);
    setBusy(false);
    setConfirmReset(false);
    if (res.ok === false) {
      setError(res.error);
      return;
    }
    setBrands((prev) => prev?.map((b) => (b.slug === res.brand.slug ? res.brand : b)) ?? null);
    setDraft(res.brand.design);
  };

  const addBrand = async () => {
    const name = newName.trim();
    if (!name) return;
    setBusy(true);
    setError(null);
    const res = await createBrand(name);
    setBusy(false);
    if (res.ok === false) {
      setError(res.error);
      return;
    }
    setNewName("");
    setBrands((prev) => [...(prev ?? []), res.brand]);
    selectBrand(res.brand);
  };

  const changeAssignment = async (clientSlug: string, brandSlug: string) => {
    setBusy(true);
    setError(null);
    const res = await assignBrand(clientSlug, brandSlug);
    setBusy(false);
    if (res.ok === false) {
      setError(res.error);
      return;
    }
    const refreshed = await fetchAssignments();
    if (refreshed.ok === true) setAssignments(refreshed.assignments);
    else setError(refreshed.error);
  };

  if (brands === null) {
    return error ? (
      <p className="text-base text-red-400" role="alert">
        {error}
      </p>
    ) : (
      <p className="text-base text-muted-foreground" role="status">
        Loading brand designs…
      </p>
    );
  }

  return (
    <div className="grid min-h-0 gap-6 xl:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_minmax(0,22rem)]">
      <div className="flex min-w-0 flex-col gap-2">
        <h3 className="text-base font-semibold text-foreground">Brands</h3>
        {brands.map((b) => (
          <button
            key={b.slug}
            type="button"
            onClick={() => selectBrand(b)}
            aria-pressed={b.slug === selectedSlug}
            className={cn(
              "flex h-8 items-center justify-between gap-2 rounded-md px-2.5 text-left text-base transition-colors",
              b.slug === selectedSlug
                ? "bg-zinc-800 text-zinc-100 ring-1 ring-white/15"
                : "bg-zinc-900/70 text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200",
            )}
          >
            <span className="min-w-0 truncate">{b.name}</span>
            {b.isDefault ? <span className="shrink-0 text-base">Default</span> : null}
          </button>
        ))}
        {canEdit ? (
          <div className="mt-2 flex items-center gap-2">
            <input
              type="text"
              aria-label="New brand name"
              placeholder="New brand name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className={cn(INPUT_CLASS, "min-w-0 flex-1")}
            />
            <Button variant="tool" onClick={addBrand} disabled={busy || !newName.trim()}>
              Add
            </Button>
          </div>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-col gap-6">
        {selected && draft ? (
          <>
            <div className="flex h-11 items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-base text-muted-foreground" role="status">
                {canEdit ? (dirty ? "Unsaved changes" : "Saved") : "Read only"}
              </span>
              {canEdit ? (
                <>
                  <Button variant="quiet" onClick={() => setDraft(selected.design)} disabled={!dirty || busy}>
                    Discard
                  </Button>
                  <Button variant="tool" onClick={saveBrand} disabled={!dirty || !draftValid || busy}>
                    Save brand
                  </Button>
                </>
              ) : null}
            </div>
            {error ? (
              <p className="text-base text-red-400" role="alert">
                {error}
              </p>
            ) : null}
            <DesignEditor value={draft} onChange={setDraft} disabled={!canEdit || busy} />
            {canEdit ? (
              <section className="flex flex-col gap-2">
                <h3 className="text-base font-semibold text-foreground">Reset brand</h3>
                <p className="text-base text-muted-foreground">
                  Replaces this brand with the factory Agency look. Other brands and user designs are not changed.
                </p>
                <div className="flex items-center gap-2">
                  {confirmReset ? (
                    <>
                      <Button variant="danger" onClick={resetSelected} disabled={busy}>
                        Confirm reset brand
                      </Button>
                      <Button variant="quiet" onClick={() => setConfirmReset(false)} disabled={busy}>
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <Button variant="danger" onClick={() => setConfirmReset(true)} disabled={busy}>
                      Reset brand to factory
                    </Button>
                  )}
                </div>
              </section>
            ) : null}
          </>
        ) : null}

        <section className="flex flex-col gap-2">
          <h3 className="text-base font-semibold text-foreground">Client share links</h3>
          {clients === null ? (
            <p className="text-base text-muted-foreground" role="status">
              Loading clients…
            </p>
          ) : clients.length === 0 ? (
            <p className="text-base text-muted-foreground">No clients found.</p>
          ) : (
            clients.map((client) => {
              const assigned = assignments.find((a) => a.client_slug === client.slug);
              const value = assigned?.brand_slug ?? defaultBrand?.slug ?? "";
              return (
                <div key={client.slug} className="grid grid-cols-[minmax(0,1fr)_minmax(0,14rem)] items-center gap-2">
                  <span className="min-w-0 truncate text-base text-foreground">{client.name}</span>
                  <select
                    aria-label={`Brand for ${client.name}`}
                    value={value}
                    disabled={!canEdit || busy || brands.length === 0}
                    onChange={(e) => changeAssignment(client.slug, e.target.value)}
                    className={cn(INPUT_CLASS, "h-8 disabled:opacity-60")}
                  >
                    {brands.map((b) => (
                      <option key={b.slug} value={b.slug}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })
          )}
        </section>
      </div>

      <aside className="flex min-w-0 flex-col gap-2">
        <h3 className="text-base font-semibold text-foreground">Preview</h3>
        {draft ? <DesignPreviewCard design={draft} base={DEFAULT_WHITE_LABEL_THEME} /> : null}
      </aside>
    </div>
  );
}
