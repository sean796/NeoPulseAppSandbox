import { useCallback, useEffect, useState, type ReactNode } from "react";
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
import { DesignWorkspace } from "@/components/manager/design/DesignWorkspace";

const INPUT_CLASS =
  "h-8 min-w-0 rounded-none border-0 bg-zinc-900 px-2 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

type ClientOption = { slug: string; name: string };

/** Brand designs (share links) plus the client-to-brand assignments. Editing needs owner or admin. */
export function DesignBrandsPanel({ tabs, canEdit }: { tabs: ReactNode; canEdit: boolean }) {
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
    const brandPromise = fetchBrands();
    const assignPromise = fetchAssignments();
    const overviewPromise = fetchWhiteLabelAccountsOverview({});
    const brandRes = await brandPromise;
    if (brandRes.ok === false) {
      setError(brandRes.error);
      return;
    }
    setBrands(brandRes.brands);
    const first = brandRes.brands.find((b) => b.isDefault) ?? brandRes.brands[0];
    if (first) {
      setSelectedSlug(first.slug);
      setDraft(first.design);
    }
    const [assignRes, overview] = await Promise.all([assignPromise, overviewPromise]);
    if (assignRes.ok === true) setAssignments(assignRes.assignments);
    else setError(assignRes.error);
    if (overview.ok === true) {
      setClients(overview.accounts.map((a) => ({ slug: a.site.slug, name: a.site.name })));
    } else {
      setError(overview.error);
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
    return (
      <DesignWorkspace
        tabs={tabs}
        dock={<p className="text-base text-zinc-400">Brands</p>}
        editor={
          error ? (
            <p className="text-base text-red-400" role="alert">
              {error}
            </p>
          ) : (
            <p className="text-base text-zinc-400" role="status">
              Loading brand designs…
            </p>
          )
        }
      />
    );
  }

  const actions =
    canEdit && selected && draft ? (
      <>
        <span className="inline-flex w-24 shrink-0 [&>button]:w-full">
          <Button variant="quiet" onClick={() => setDraft(selected.design)} disabled={!dirty || busy}>
            Discard
          </Button>
        </span>
        <span className="inline-flex w-28 shrink-0 [&>button]:w-full">
          <Button variant="tool" onClick={saveBrand} disabled={!dirty || !draftValid || busy}>
            Save brand
          </Button>
        </span>
      </>
    ) : null;

  const dock = (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {brands.map((b) => (
          <button
            key={b.slug}
            type="button"
            onClick={() => selectBrand(b)}
            aria-pressed={b.slug === selectedSlug}
            className={cn(
              "flex h-9 w-full shrink-0 items-center justify-between gap-2 px-2.5 text-left text-base transition-colors",
              b.slug === selectedSlug ? "bg-zinc-800 text-zinc-100" : "bg-black text-zinc-400 hover:text-zinc-100",
            )}
          >
            <span className="min-w-0 truncate">{b.name}</span>
            {b.isDefault ? <span className="shrink-0 text-base text-zinc-500">Default</span> : null}
          </button>
        ))}
      </div>
      {canEdit ? (
        <div className="flex shrink-0 flex-col gap-2 pt-2">
          <input
            type="text"
            aria-label="New brand name"
            placeholder="New brand name"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className={cn(INPUT_CLASS, "w-full")}
          />
          <span className="inline-flex w-full [&>button]:w-full">
            <Button variant="tool" onClick={addBrand} disabled={busy || !newName.trim()}>
              Add brand
            </Button>
          </span>
        </div>
      ) : null}
    </>
  );

  const editor = (
    <div className="flex min-w-0 flex-col gap-4">
      {selected && draft ? (
        <>
          {error ? (
            <p className="text-base text-red-400" role="alert">
              {error}
            </p>
          ) : null}
          <DesignEditor value={draft} onChange={setDraft} disabled={!canEdit || busy} />
          {canEdit ? (
            <div className="flex h-11 items-center gap-3 bg-zinc-900 px-3">
              <span className="min-w-0 flex-1 truncate text-base text-zinc-400">
                Reset replaces this brand with the factory Agency look.
              </span>
              <div className="flex w-[17.5rem] shrink-0 items-center justify-end gap-2">
                {confirmReset ? (
                  <>
                    <span className="inline-flex w-44 [&>button]:w-full">
                      <Button variant="danger" onClick={resetSelected} disabled={busy}>
                        Confirm reset
                      </Button>
                    </span>
                    <span className="inline-flex w-20 [&>button]:w-full">
                      <Button variant="quiet" onClick={() => setConfirmReset(false)} disabled={busy}>
                        Cancel
                      </Button>
                    </span>
                  </>
                ) : (
                  <span className="inline-flex w-44 [&>button]:w-full">
                    <Button variant="danger" onClick={() => setConfirmReset(true)} disabled={busy}>
                      Reset brand
                    </Button>
                  </span>
                )}
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      <section className="flex flex-col gap-1 bg-zinc-900 p-3">
        <h3 className="text-base font-semibold text-zinc-100">Client share links</h3>
        {clients === null ? (
          <p className="flex h-11 items-center text-base text-zinc-400" role="status">
            Loading clients…
          </p>
        ) : clients.length === 0 ? (
          <p className="flex h-11 items-center text-base text-zinc-400">No clients found.</p>
        ) : (
          clients.map((client) => {
            const assigned = assignments.find((a) => a.client_slug === client.slug);
            const value = assigned?.brand_slug ?? defaultBrand?.slug ?? "";
            return (
              <div key={client.slug} className="grid h-11 grid-cols-[minmax(0,1fr)_14rem] items-center gap-3 bg-black px-3">
                <span className="min-w-0 truncate text-base text-zinc-100">{client.name}</span>
                <select
                  aria-label={`Brand for ${client.name}`}
                  value={value}
                  disabled={!canEdit || busy || brands.length === 0}
                  onChange={(e) => changeAssignment(client.slug, e.target.value)}
                  className={cn(INPUT_CLASS, "disabled:opacity-60")}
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
  );

  return (
    <DesignWorkspace
      tabs={tabs}
      actions={actions}
      dock={dock}
      editor={editor}
      preview={draft ? <DesignPreviewCard design={draft} base={DEFAULT_WHITE_LABEL_THEME} /> : null}
    />
  );
}
