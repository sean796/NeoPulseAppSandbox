import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LocateFixed, Search, X } from "lucide-react";
import type { WordPressSite } from "@/components/integrations/types";
import type { PositionCheckFormState } from "@/components/position-check/position-check-types";
import {
  BULK_HEADER_FIELD,
  BULK_HEADER_SELECT_TRIGGER,
} from "@/components/keyword-research/bulk/bulk-workspace-header-styles";
import {
  PROPERTY_CANDY_ICON_CLOSE,
  PROPERTY_CANDY_PILL_SHARE,
} from "@/components/integrations/wordpress/property-candy-icon-btn";
import {
  applyFavouritePlace,
  favouritePlaceMatchesForm,
  listFavouritePlaces,
} from "@/lib/position-check/favourite-places";
import { formatBrowserLocationCoordinate } from "@/lib/position-check/location-geo";
import {
  POSITION_CHECK_COUNTRIES,
  regionsForCountry,
} from "@/lib/position-check/location-options";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui";
import { cn } from "@/lib/utils";

const DRAWER_WIDTH_KEY = "neo-pulse-position-check-settings-width:v1";
const DEFAULT_WIDTH = 420;
const MIN_WIDTH = 340;
const MAX_WIDTH = 720;

function readWidth(): number {
  if (typeof window === "undefined") return DEFAULT_WIDTH;
  try {
    const raw = window.localStorage.getItem(DRAWER_WIDTH_KEY);
    if (!raw) return DEFAULT_WIDTH;
    const n = Number(raw);
    if (!Number.isFinite(n)) return DEFAULT_WIDTH;
    return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(n)));
  } catch {
    return DEFAULT_WIDTH;
  }
}

function Field({
  value,
  onChange,
  placeholder,
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  ariaLabel: string;
}) {
  return (
    <Input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={ariaLabel}
      className={cn(BULK_HEADER_FIELD, "h-8 w-full")}
    />
  );
}

export type PositionCheckSettingsDockProps = {
  open: boolean;
  onClose: () => void;
  form: PositionCheckFormState;
  onChange: (patch: Partial<PositionCheckFormState>) => void;
  onSearch: () => void;
  searchBusy?: boolean;
  /** Active Integrations site; locations become Favourite places chips. */
  site?: WordPressSite | null;
};

/** Hidden left Parameters docker (Task Summary pattern). Opens from header gear only. */
export function PositionCheckSettingsDock({
  open,
  onClose,
  form,
  onChange,
  onSearch,
  searchBusy = false,
  site = null,
}: PositionCheckSettingsDockProps) {
  const [drawerWidth, setDrawerWidth] = useState(readWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationStatus, setLocationStatus] = useState("");
  const dragStartRef = useRef<{ x: number; startWidth: number } | null>(null);
  const widthRef = useRef(drawerWidth);
  widthRef.current = drawerWidth;

  const favouritePlaces = useMemo(() => listFavouritePlaces(site), [site]);

  const fillMyLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationStatus("Location is not available in this browser.");
      return;
    }
    setLocating(true);
    setLocationStatus("Reading PC location…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const locationCoordinate = formatBrowserLocationCoordinate(
          pos.coords.latitude,
          pos.coords.longitude,
        );
        onChange({ locationCoordinate, includeMaps: true });
        setLocationStatus(
          `Filled ${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`,
        );
        setLocating(false);
      },
      (err) => {
        const message =
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied."
            : err.code === err.POSITION_UNAVAILABLE
              ? "PC location unavailable."
              : "Timed out reading PC location.";
        setLocationStatus(message);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!isResizing) return;
    const onMouseMove = (e: MouseEvent) => {
      const start = dragStartRef.current;
      if (!start) return;
      const maxAllowed = Math.min(MAX_WIDTH, Math.floor(window.innerWidth * 0.92));
      const next = Math.min(maxAllowed, Math.max(MIN_WIDTH, start.startWidth + (e.clientX - start.x)));
      setDrawerWidth(next);
    };
    const onMouseUp = () => {
      setIsResizing(false);
      dragStartRef.current = null;
      try {
        window.localStorage.setItem(DRAWER_WIDTH_KEY, String(widthRef.current));
      } catch {
        /* ignore */
      }
    };
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [isResizing]);

  const regionOptions = useMemo(
    () => regionsForCountry(form.locationCountry),
    [form.locationCountry],
  );

  if (typeof document === "undefined") return null;

  return createPortal(
    <aside
      role="dialog"
      aria-label="Search parameters"
      aria-hidden={!open}
      style={{ width: `${drawerWidth}px` }}
      className={cn(
        "fixed bottom-12 left-0 top-[var(--neo-pulse-manager-sticky-nav-height,4.25rem)] z-[80] flex max-w-[92vw] flex-col overflow-hidden border-r border-white/10 bg-[hsl(0_0%_6%)] text-base text-foreground shadow-[8px_0_32px_rgba(0,0,0,0.55)]",
        !isResizing && "transition-[transform,opacity] duration-200 ease-out",
        open ? "translate-x-0 opacity-100" : "pointer-events-none invisible -translate-x-full opacity-0",
      )}
    >
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-black px-3">
        <span className="truncate text-base font-semibold text-white">Parameters</span>
        <Button
          type="button"
          size="icon"
          variant="tool"
          icon={X}
          aria-label="Close parameters"
          className={PROPERTY_CANDY_ICON_CLOSE}
          onClick={onClose}
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden bg-black p-3">
        <Field
          value={form.keyword}
          onChange={(keyword) => onChange({ keyword })}
          placeholder="Keyword"
          ariaLabel="Keyword"
        />
        <div className="grid grid-cols-2 gap-2">
          <Select
            value={form.locationCountry || undefined}
            onValueChange={(locationCountry) => {
              const regions = regionsForCountry(locationCountry);
              const keepRegion = regions.some((r) => r === form.locationRegion);
              onChange({
                locationCountry,
                locationRegion: keepRegion ? form.locationRegion : (regions[0] ?? ""),
              });
            }}
          >
            <SelectTrigger className={cn(BULK_HEADER_SELECT_TRIGGER, "h-8 w-full")} aria-label="Country">
              <SelectValue placeholder="Country" />
            </SelectTrigger>
            <SelectContent>
              {POSITION_CHECK_COUNTRIES.map((country) => (
                <SelectItem key={country} value={country}>
                  {country}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={
              form.locationRegion && regionOptions.some((r) => r === form.locationRegion)
                ? form.locationRegion
                : undefined
            }
            onValueChange={(locationRegion) => onChange({ locationRegion })}
          >
            <SelectTrigger
              className={cn(BULK_HEADER_SELECT_TRIGGER, "h-8 w-full")}
              aria-label={form.locationCountry === "Canada" ? "Province" : "State"}
            >
              <SelectValue
                placeholder={form.locationCountry === "Canada" ? "Province" : "State"}
              />
            </SelectTrigger>
            <SelectContent>
              {regionOptions.map((region) => (
                <SelectItem key={region} value={region}>
                  {region}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Field
          value={form.locationCity}
          onChange={(locationCity) => onChange({ locationCity })}
          placeholder="City"
          ariaLabel="City"
        />
        <div
          className="flex min-h-8 flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Favourite places"
        >
          {favouritePlaces.length === 0 ? (
            <span className="text-base text-zinc-500">No favourite places on this profile</span>
          ) : (
            favouritePlaces.map((place) => {
              const active = favouritePlaceMatchesForm(place, form);
              return (
                <Button
                  key={place.id}
                  type="button"
                  variant="tool"
                  className={cn(
                    "h-8 shrink-0 rounded-none px-2.5 text-base",
                    active && "bg-ui-field text-primary",
                  )}
                  aria-pressed={active}
                  aria-label={`Favourite place ${place.label}`}
                  onClick={() => onChange(applyFavouritePlace(form, place))}
                >
                  {place.label}
                </Button>
              );
            })
          )}
        </div>
        <Field
          value={form.highlightDomain}
          onChange={(highlightDomain) => onChange({ highlightDomain })}
          placeholder="Highlight domain"
          ariaLabel="Highlight domain"
        />
        <Field
          value={form.locationCode}
          onChange={(locationCode) => onChange({ locationCode })}
          placeholder="Location code (optional)"
          ariaLabel="Location code"
        />
        <div className="flex flex-col gap-2">
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              <Field
                value={form.locationCoordinate}
                onChange={(locationCoordinate) => onChange({ locationCoordinate })}
                placeholder="Lat,lng,radius (Maps)"
                ariaLabel="Location coordinate"
              />
            </div>
            <Button
              type="button"
              variant="tool"
              className={cn(
                "h-8 shrink-0 gap-1.5 px-2.5",
                locating && "animate-meta-opt-breathe",
              )}
              disabled={locating}
              aria-label="My Location"
              onClick={fillMyLocation}
            >
              <LocateFixed className="h-4 w-4 shrink-0" aria-hidden />
              My Location
            </Button>
          </div>
          <div
            className="flex h-5 items-center px-0.5 text-base text-zinc-400 tabular-nums"
            role="status"
            aria-live="polite"
          >
            <span className="truncate">{locationStatus || "\u00a0"}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field
            value={form.languageCode}
            onChange={(languageCode) => onChange({ languageCode })}
            placeholder="Language"
            ariaLabel="Language code"
          />
          <Field
            value={String(form.depth)}
            onChange={(v) => onChange({ depth: Math.max(50, Number(v) || 50) })}
            placeholder="Depth (min 50)"
            ariaLabel="Depth"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select
            value={form.device}
            onValueChange={(device) =>
              onChange({
                device: device as PositionCheckFormState["device"],
                os: device === "mobile" ? "android" : "windows",
              })
            }
          >
            <SelectTrigger className={cn(BULK_HEADER_SELECT_TRIGGER, "h-8 w-full")} aria-label="Device">
              <SelectValue placeholder="Device" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="desktop">Desktop</SelectItem>
              <SelectItem value="mobile">Mobile</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={form.os}
            onValueChange={(os) => onChange({ os: os as PositionCheckFormState["os"] })}
          >
            <SelectTrigger className={cn(BULK_HEADER_SELECT_TRIGGER, "h-8 w-full")} aria-label="OS">
              <SelectValue placeholder="OS" />
            </SelectTrigger>
            <SelectContent>
              {form.device === "mobile" ? (
                <>
                  <SelectItem value="android">Android</SelectItem>
                  <SelectItem value="ios">iOS</SelectItem>
                </>
              ) : (
                <>
                  <SelectItem value="windows">Windows</SelectItem>
                  <SelectItem value="macos">macOS</SelectItem>
                </>
              )}
            </SelectContent>
          </Select>
        </div>
        <Field
          value={form.seDomain}
          onChange={(seDomain) => onChange({ seDomain })}
          placeholder="Google domain (optional)"
          ariaLabel="Google domain"
        />
        <Field
          value={form.searchParam}
          onChange={(searchParam) => onChange({ searchParam })}
          placeholder="Search params (optional)"
          ariaLabel="Search params"
        />
        <Field
          value={String(form.peopleAlsoAskClickDepth)}
          onChange={(v) =>
            onChange({ peopleAlsoAskClickDepth: Math.max(0, Math.min(4, Number(v) || 0)) })
          }
          placeholder="PAA click depth"
          ariaLabel="People Also Ask click depth"
        />
        <label className="flex h-8 items-center gap-2 bg-ui-field px-2.5 text-base text-zinc-300">
          <input
            type="checkbox"
            checked={form.loadAsyncAiOverview}
            onChange={(e) => onChange({ loadAsyncAiOverview: e.target.checked })}
            className="h-4 w-4 accent-[#84bd00]"
          />
          AI Overview async
        </label>
        <label className="flex h-8 items-center gap-2 bg-ui-field px-2.5 text-base text-zinc-300">
          <input
            type="checkbox"
            checked={form.includeMaps}
            onChange={(e) => onChange({ includeMaps: e.target.checked })}
            className="h-4 w-4 accent-[#84bd00]"
          />
          Include Maps pack
        </label>
        <label className="flex h-8 items-center gap-2 bg-ui-field px-2.5 text-base text-zinc-300">
          <input
            type="checkbox"
            checked={form.groupOrganicResults}
            onChange={(e) => onChange({ groupOrganicResults: e.target.checked })}
            className="h-4 w-4 accent-[#84bd00]"
          />
          Group organic related
        </label>
      </div>

      <div className="flex h-11 shrink-0 items-center gap-2 border-t border-white/10 bg-black px-3">
        <Button
          type="button"
          variant="tool"
          className={cn(
            PROPERTY_CANDY_PILL_SHARE,
            "h-8 w-full min-w-0 justify-center",
            searchBusy && "animate-meta-opt-breathe",
          )}
          disabled={searchBusy || !form.keyword.trim()}
          aria-label="Search"
          onClick={onSearch}
        >
          <Search className="h-4 w-4 shrink-0" aria-hidden />
          Search
        </Button>
      </div>

      {open ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize parameters sidebar"
          title="Drag to resize"
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            dragStartRef.current = { x: e.clientX, startWidth: drawerWidth };
            setIsResizing(true);
          }}
          className={cn(
            "absolute inset-y-0 -right-1 z-50 w-2 cursor-ew-resize touch-none transition-colors hover:bg-primary/40",
            isResizing && "bg-primary/60",
          )}
        />
      ) : null}
    </aside>,
    document.body,
  );
}
