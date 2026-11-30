import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DateRange } from "react-day-picker";
import { DayPicker } from "react-day-picker";
import { Calendar as CalendarIcon, ChevronDown } from "lucide-react";
import {
  ga4CalendarMonthIndex,
  ga4CalendarMonthKey,
  ga4CalendarSpan,
} from "@/lib/reporting/ga4-calendar-month-span";
import { Popover, PopoverContent, PopoverTrigger } from "@/ui";
import { cn } from "@/lib/utils";

const WEEKDAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"] as const;

type PresetId =
  | "custom"
  | "yesterday"
  | "last_7_days"
  | "last_14_days"
  | "last_week_sun_sat"
  | "last_28_days"
  | "last_30_days"
  | "last_60_days"
  | "last_90_days"
  | "this_month"
  | "last_month"
  | "last_12_months";

const PRESET_OPTIONS: ReadonlyArray<{ id: PresetId; label: string }> = [
  { id: "custom", label: "Custom" },
  { id: "yesterday", label: "Yesterday" },
  { id: "last_7_days", label: "Last 7 days" },
  { id: "last_14_days", label: "Last 14 days" },
  { id: "last_week_sun_sat", label: "Last week (Sun - Sat)" },
  { id: "last_28_days", label: "Last 28 days" },
  { id: "last_30_days", label: "Last 30 days" },
  { id: "last_60_days", label: "Last 60 days" },
  { id: "last_90_days", label: "Last 90 days" },
  { id: "this_month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "last_12_months", label: "Last 12 months" },
];

function ymdToLocalDate(ymd: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return undefined;
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function localDateToYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysYmd(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function daysInclusive(start: string, end: string): number {
  const a = Date.parse(`${start}T00:00:00Z`);
  const b = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return 0;
  return Math.round((b - a) / 86_400_000) + 1;
}

function rangeForPreset(
  preset: PresetId,
  maxEndDate: string,
): { startDate: string; endDate: string } | null {
  switch (preset) {
    case "yesterday":
      return { startDate: maxEndDate, endDate: maxEndDate };
    case "last_7_days":
      return { startDate: addDaysYmd(maxEndDate, -6), endDate: maxEndDate };
    case "last_14_days":
      return { startDate: addDaysYmd(maxEndDate, -13), endDate: maxEndDate };
    case "last_28_days":
      return { startDate: addDaysYmd(maxEndDate, -27), endDate: maxEndDate };
    case "last_30_days":
      return { startDate: addDaysYmd(maxEndDate, -29), endDate: maxEndDate };
    case "last_60_days":
      return { startDate: addDaysYmd(maxEndDate, -59), endDate: maxEndDate };
    case "last_90_days":
      return { startDate: addDaysYmd(maxEndDate, -89), endDate: maxEndDate };
    case "last_week_sun_sat": {
      const end = new Date(`${maxEndDate}T00:00:00Z`);
      const dow = end.getUTCDay(); // 0=Sun..6=Sat
      const daysBackToSat = dow === 6 ? 7 : dow + 1;
      const sat = addDaysYmd(maxEndDate, -daysBackToSat);
      return { startDate: addDaysYmd(sat, -6), endDate: sat };
    }
    case "this_month": {
      const [y, m] = maxEndDate.split("-");
      return { startDate: `${y}-${m}-01`, endDate: maxEndDate };
    }
    case "last_month": {
      const [y, m] = maxEndDate.split("-").map(Number);
      const firstPrev = new Date(Date.UTC(y, m - 2, 1));
      const lastPrev = new Date(Date.UTC(y, m - 1, 0));
      return {
        startDate: firstPrev.toISOString().slice(0, 10),
        endDate: lastPrev.toISOString().slice(0, 10),
      };
    }
    case "last_12_months": {
      const d = new Date(`${maxEndDate}T00:00:00Z`);
      d.setUTCFullYear(d.getUTCFullYear() - 1);
      d.setUTCDate(d.getUTCDate() + 1);
      return { startDate: d.toISOString().slice(0, 10), endDate: maxEndDate };
    }
    default:
      return null;
  }
}

function detectPreset(startDate: string, endDate: string, maxEndDate: string): PresetId {
  for (const opt of PRESET_OPTIONS) {
    if (opt.id === "custom") continue;
    const r = rangeForPreset(opt.id, maxEndDate);
    if (r && r.startDate === startDate && r.endDate === endDate) return opt.id;
  }
  return "custom";
}

function formatShortDate(ymd: string, includeYear: boolean): string {
  const d = ymdToLocalDate(ymd);
  if (!d) return ymd;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(includeYear ? { year: "numeric" } : {}),
  });
}

function formatTriggerLabel(startDate: string, endDate: string, maxEndDate: string): string {
  const sameYear = startDate.slice(0, 4) === endDate.slice(0, 4);
  const rangeStr =
    startDate === endDate
      ? formatShortDate(endDate, true)
      : `${formatShortDate(startDate, !sameYear)} - ${formatShortDate(endDate, true)}`;
  const preset = detectPreset(startDate, endDate, maxEndDate);
  const matched = PRESET_OPTIONS.find((p) => p.id === preset && p.id !== "custom");
  if (matched) return `${matched.label} (${rangeStr})`;
  return rangeStr;
}

export type WhiteLabelDateRangePopoverProps = {
  startDate: string;
  endDate: string;
  maxEndDate: string;
  disabled?: boolean;
  onApply: (next: { startDate: string; endDate: string }) => void;
};

function WhiteLabelScrollableCalendar({
  selected,
  onSelect,
  maxDate,
  scrollTargetDate,
  scrollKey,
}: {
  selected: DateRange | undefined;
  onSelect: (range: DateRange | undefined) => void;
  maxDate: Date;
  scrollTargetDate: Date;
  scrollKey: number;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { startMonth, monthCount } = useMemo(() => ga4CalendarSpan(maxDate), [maxDate]);

  useLayoutEffect(() => {
    const key = ga4CalendarMonthKey(scrollTargetDate);
    const monthIndex = ga4CalendarMonthIndex(startMonth, scrollTargetDate);
    let cancelled = false;
    let attempts = 0;

    const scrollToMonth = () => {
      if (cancelled) return;
      const root = scrollRef.current;
      if (root) {
        const marked = root.querySelector(`[data-wl-month="${key}"]`);
        if (marked) {
          marked.scrollIntoView({ block: "start" });
          return;
        }
        const blocks = root.querySelectorAll("[data-wl-month-block]");
        if (blocks[monthIndex]) {
          blocks[monthIndex].scrollIntoView({ block: "start" });
          return;
        }
      }
      if (attempts < 24) {
        attempts += 1;
        requestAnimationFrame(scrollToMonth);
      }
    };

    scrollToMonth();
    return () => {
      cancelled = true;
    };
  }, [scrollKey, scrollTargetDate, startMonth, monthCount]);

  return (
    <div
      ref={scrollRef}
      className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-white [scrollbar-color:#84bd00_#f4f4f5] [scrollbar-width:thin]"
    >
      <div className="sticky top-0 z-10 grid grid-cols-7 border-b border-zinc-200 bg-white px-3 pb-2 pt-2">
        {WEEKDAY_LABELS.map((label, i) => (
          <span
            key={`${label}-${i}`}
            className="text-center text-base font-medium text-zinc-500"
          >
            {label}
          </span>
        ))}
      </div>
      <DayPicker
        mode="range"
        disableNavigation
        month={startMonth}
        numberOfMonths={monthCount}
        showOutsideDays
        selected={selected}
        disabled={{ after: maxDate }}
        onSelect={onSelect}
        className="mx-auto w-full max-w-none px-2 pb-4 text-zinc-900"
        classNames={{
          months: "flex flex-col gap-6",
          month: "w-full space-y-2",
          caption: "relative flex items-center justify-center pb-1",
          caption_label: "text-base font-semibold uppercase tracking-wide text-zinc-600",
          nav: "hidden",
          table: "w-full border-collapse",
          head_row: "hidden",
          head_cell: "hidden",
          row: "mt-1 flex w-full",
          cell: "relative flex-1 p-0 text-center [&:has([aria-selected])]:bg-[#84bd00]/20 first:[&:has([aria-selected])]:rounded-l-full last:[&:has([aria-selected])]:rounded-r-full",
          day: "mx-auto flex h-9 w-9 items-center justify-center rounded-full p-0 text-base font-normal text-zinc-900 hover:bg-zinc-100 aria-selected:opacity-100",
          day_selected:
            "bg-[#84bd00] font-semibold text-black hover:bg-[#84bd00] hover:text-black focus:bg-[#84bd00]",
          day_range_start: "bg-[#84bd00] font-semibold text-black rounded-full",
          day_range_end: "bg-[#84bd00] font-semibold text-black rounded-full",
          day_range_middle:
            "!rounded-none !bg-transparent !font-normal !text-zinc-900 aria-selected:!bg-transparent aria-selected:!text-zinc-900 hover:!bg-[#84bd00]/30",
          day_outside: "text-zinc-400 opacity-50 aria-selected:!bg-[#84bd00]/10",
          day_today: "font-semibold text-zinc-900 underline decoration-[#84bd00]",
          day_disabled: "cursor-not-allowed text-zinc-300 opacity-50 hover:bg-transparent",
        }}
        components={{
          Caption: ({ id, displayMonth }) => {
            const monthKey = ga4CalendarMonthKey(displayMonth);
            const label = displayMonth.toLocaleString("en-US", {
              month: "long",
              year: "numeric",
            });
            return (
              <div
                className="relative flex items-center justify-center pb-1 pt-2"
                data-wl-month={monthKey}
                data-wl-month-block=""
              >
                <div
                  id={id}
                  role="presentation"
                  className="text-base font-semibold uppercase tracking-wide text-zinc-600"
                >
                  {label}
                </div>
              </div>
            );
          },
        }}
      />
    </div>
  );
}

export function WhiteLabelDateRangePopover({
  startDate,
  endDate,
  maxEndDate,
  disabled = false,
  onApply,
}: WhiteLabelDateRangePopoverProps) {
  const [open, setOpen] = useState(false);
  const [draftStart, setDraftStart] = useState(startDate);
  const [draftEnd, setDraftEnd] = useState(endDate);
  const [scrollKey, setScrollKey] = useState(0);

  const clamp = (ymd: string): string => (ymd > maxEndDate ? maxEndDate : ymd);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setDraftStart(startDate);
      setDraftEnd(endDate);
      setScrollKey((k) => k + 1);
    }
    setOpen(nextOpen);
  };

  const activePreset = useMemo(
    () => detectPreset(draftStart, draftEnd, maxEndDate),
    [draftStart, draftEnd, maxEndDate],
  );

  const maxDate = useMemo(() => ymdToLocalDate(maxEndDate) ?? new Date(), [maxEndDate]);

  const calendarRange: DateRange | undefined = useMemo(() => {
    const from = ymdToLocalDate(draftStart);
    const to = ymdToLocalDate(draftEnd);
    if (!from) return undefined;
    if (!to) return { from, to: from };
    return to >= from ? { from, to } : { from: to, to: from };
  }, [draftStart, draftEnd]);

  const scrollTargetDate = useMemo(() => {
    const d = ymdToLocalDate(draftEnd) ?? maxDate;
    return new Date(d.getFullYear(), d.getMonth(), 1);
  }, [draftEnd, maxDate]);

  const handleSelectPreset = (id: PresetId) => {
    const next = rangeForPreset(id, maxEndDate);
    if (!next) return;
    setDraftStart(next.startDate);
    setDraftEnd(next.endDate);
    setScrollKey((k) => k + 1);
  };

  const handleCalendarSelect = (range: DateRange | undefined) => {
    if (!range?.from) return;
    const s = clamp(localDateToYmd(range.from));
    const e = clamp(localDateToYmd(range.to ?? range.from));
    if (s <= e) {
      setDraftStart(s);
      setDraftEnd(e);
    } else {
      setDraftStart(e);
      setDraftEnd(s);
    }
  };

  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(draftStart) &&
    /^\d{4}-\d{2}-\d{2}$/.test(draftEnd) &&
    draftStart <= draftEnd &&
    draftEnd <= maxEndDate;

  const dayCount = valid ? daysInclusive(draftStart, draftEnd) : 0;

  const handleApply = () => {
    if (!valid) return;
    onApply({ startDate: draftStart, endDate: draftEnd });
    setOpen(false);
  };

  const triggerText = useMemo(
    () => formatTriggerLabel(startDate, endDate, maxEndDate),
    [startDate, endDate, maxEndDate],
  );

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label="Select report date range"
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-[var(--wl-radius)] bg-zinc-100 px-3 text-base font-medium text-[var(--wl-ink)] transition-colors hover:bg-zinc-200/80 disabled:opacity-50",
            "tabular-nums",
          )}
        >
          <CalendarIcon className="h-4 w-4 shrink-0 text-[var(--wl-accent-secondary)]" aria-hidden />
          <span className="whitespace-nowrap">{triggerText}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-[var(--wl-muted)]" aria-hidden />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={6}
        className="z-50 w-[min(calc(100vw-1.5rem),44rem)] rounded-[2px] border border-zinc-200 bg-white p-0 text-base text-zinc-900 shadow-xl"
        style={{ colorScheme: "light" }}
      >
        <div className="flex h-[min(32rem,calc(100vh-7rem))] min-h-[22rem]">
          {/* Left preset sidebar */}
          <div className="flex w-[14rem] shrink-0 flex-col overflow-y-auto border-r border-zinc-200 bg-zinc-50 py-1.5">
            {PRESET_OPTIONS.map((opt) => {
              const active = activePreset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectPreset(opt.id)}
                  className={cn(
                    "w-full px-3.5 py-2 text-left text-base transition-colors",
                    active
                      ? "bg-[#84bd00]/20 font-semibold text-zinc-950"
                      : "text-zinc-700 hover:bg-zinc-200/70",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Right inputs + scrollable calendar + footer */}
          <div className="flex min-w-0 flex-1 flex-col bg-white text-zinc-900">
            <div className="flex shrink-0 items-center gap-2 border-b border-zinc-200 px-4 py-3">
              <input
                type="date"
                aria-label="Start date"
                value={draftStart}
                max={maxEndDate}
                onChange={(e) => {
                  const v = clamp(e.target.value);
                  setDraftStart(v);
                  if (v && draftEnd && v > draftEnd) setDraftEnd(v);
                }}
                className="h-9 min-w-0 flex-1 rounded-[2px] bg-zinc-100 px-2.5 text-base text-zinc-900 tabular-nums [color-scheme:light] focus:outline-none focus:ring-2 focus:ring-[#84bd00]"
              />
              <span className="shrink-0 text-zinc-500" aria-hidden>
                -
              </span>
              <input
                type="date"
                aria-label="End date"
                value={draftEnd}
                max={maxEndDate}
                onChange={(e) => {
                  const v = clamp(e.target.value);
                  setDraftEnd(v);
                  if (v && draftStart && v < draftStart) setDraftStart(v);
                }}
                className="h-9 min-w-0 flex-1 rounded-[2px] bg-zinc-100 px-2.5 text-base text-zinc-900 tabular-nums [color-scheme:light] focus:outline-none focus:ring-2 focus:ring-[#84bd00]"
              />
            </div>

            {/* Scrollable multi-month calendar */}
            <WhiteLabelScrollableCalendar
              selected={calendarRange}
              onSelect={handleCalendarSelect}
              maxDate={maxDate}
              scrollTargetDate={scrollTargetDate}
              scrollKey={scrollKey}
            />

            {/* Footer */}
            <div className="flex shrink-0 items-center justify-between gap-3 border-t border-zinc-200 bg-white px-4 py-2.5">
              <span className="text-base text-zinc-600 tabular-nums">
                {valid ? `${dayCount} ${dayCount === 1 ? "day" : "days"}` : "Select a valid range"}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="h-9 rounded-[2px] px-3 text-base font-medium text-zinc-700 hover:bg-zinc-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!valid}
                  onClick={handleApply}
                  className="h-9 rounded-[2px] bg-[#84bd00] px-4 text-base font-semibold text-black hover:bg-[#76aa00] disabled:opacity-40"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
