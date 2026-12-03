import React, { useRef, useState } from "react";
import { ExternalLink, Link2, Plus, X } from "lucide-react";
import type { TaskLink } from "@/lib/tasks-types";
import { cn } from "@/lib/utils";
import { Field, Popover, PopoverContent, PopoverTrigger } from "@/ui";

const MAX_LINKS_PER_TASK = 50;

export function normalizeTaskLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code <= 32) return null;
  }

  const lower = trimmed.toLowerCase();
  let candidate: string;
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    candidate = trimmed;
  } else if (trimmed.includes(":")) {
    // Reject non-http(s) schemes (javascript:, data:, mailto:, ftp:, etc.) unless it's host:port
    const colonIdx = trimmed.indexOf(":");
    const slashIdx = trimmed.indexOf("/");
    const beforeColon = trimmed.slice(0, colonIdx);
    const looksLikeHostPort = beforeColon.includes(".") && (slashIdx === -1 || colonIdx < slashIdx);
    if (!looksLikeHostPort) return null;
    candidate = `https://${trimmed}`;
  } else {
    candidate = `https://${trimmed}`;
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    const host = parsed.hostname;
    if (!host.includes(".") || host.startsWith(".") || host.endsWith(".")) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

export function formatTaskLinkDisplay(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.startsWith("www.")
      ? parsed.hostname.slice(4)
      : parsed.hostname;
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    const combined = `${host}${path}`;
    return combined.length > 42 ? `${combined.slice(0, 39)}...` : combined;
  } catch {
    return url;
  }
}

export type TaskItemLinksButtonProps = {
  links: TaskLink[];
  onChange: (nextLinks: TaskLink[]) => void;
  disabled?: boolean;
  itemLabel: string;
};

export function TaskItemLinksButton({
  links,
  onChange,
  disabled = false,
  itemLabel,
}: TaskItemLinksButtonProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);

  const count = links.length;

  const handleAdd = () => {
    const normalized = normalizeTaskLinkUrl(urlInput);
    if (!normalized) {
      setError("Enter a valid http or https link");
      return;
    }
    const cleanLabel = labelInput.trim().slice(0, 160);
    const existingIdx = links.findIndex((entry) => entry.url === normalized);
    if (existingIdx >= 0) {
      if (cleanLabel && cleanLabel !== (links[existingIdx]?.label ?? "")) {
        const next = links.slice();
        next[existingIdx] = { url: normalized, label: cleanLabel };
        onChange(next);
        setUrlInput("");
        setLabelInput("");
        setError(null);
        urlInputRef.current?.focus();
        return;
      }
      setError("Link already attached");
      return;
    }
    if (links.length >= MAX_LINKS_PER_TASK) {
      setError(`Maximum ${MAX_LINKS_PER_TASK} links per task`);
      return;
    }
    const entry: TaskLink = cleanLabel
      ? { url: normalized, label: cleanLabel }
      : { url: normalized };
    onChange([...links, entry]);
    setUrlInput("");
    setLabelInput("");
    setError(null);
    urlInputRef.current?.focus();
  };

  const handleRemove = (index: number) => {
    setError(null);
    onChange(links.filter((_, i) => i !== index));
  };

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setError(null);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={
            count > 0
              ? `Links for ${itemLabel} (${count})`
              : `Attach link to ${itemLabel}`
          }
          title={
            count > 0
              ? `${count} ${count === 1 ? "link" : "links"} attached`
              : "Attach link"
          }
          className={cn(
            "inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-none px-1.5 text-base font-bold transition-colors disabled:opacity-40",
            count > 0
              ? "text-primary hover:bg-black/60"
              : "text-zinc-400 hover:bg-black/60 hover:text-white",
          )}
        >
          <Link2 className="h-4 w-4 shrink-0" aria-hidden />
          {count > 0 ? <span className="tabular-nums">{count}</span> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={6}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          urlInputRef.current?.focus();
        }}
        className="w-[26rem] max-w-[calc(100vw-2rem)] rounded-none border-0 bg-zinc-900 p-3 text-white shadow-2xl"
      >
        <div className="flex flex-col gap-2.5">
          {count > 0 ? (
            <ul
              className="flex max-h-48 flex-col gap-1.5 overflow-y-auto"
              aria-label={`Attached links for ${itemLabel}`}
            >
              {links.map((entry, idx) => (
                <li
                  key={entry.url}
                  className="flex items-center gap-2 bg-black px-2.5 py-1.5"
                >
                  <a
                    href={entry.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={entry.url}
                    className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-base font-semibold text-zinc-100 transition-colors hover:text-primary"
                  >
                    <ExternalLink
                      className="h-3.5 w-3.5 shrink-0 text-primary"
                      aria-hidden
                    />
                    <span className="truncate">
                      {entry.label?.trim() || formatTaskLinkDisplay(entry.url)}
                    </span>
                  </a>
                  <button
                    type="button"
                    onClick={() => handleRemove(idx)}
                    aria-label={`Remove ${entry.label?.trim() || entry.url}`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center text-zinc-400 transition-colors hover:text-white"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <div
            className={cn(
              "flex flex-col gap-2",
              "[&_input]:bg-zinc-800/90 [&_input]:font-semibold [&_input]:text-white",
              "[&_input]:placeholder:font-semibold [&_input]:placeholder:text-zinc-400",
            )}
          >
            <Field
              ref={urlInputRef}
              type="url"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  e.stopPropagation();
                  handleAdd();
                }
              }}
              placeholder="Paste link (https://...)"
              aria-label="Link URL"
              autoComplete="off"
            />
            <div className="flex items-center gap-2">
              <Field
                type="text"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                    handleAdd();
                  }
                }}
                placeholder="Label (optional)"
                aria-label="Link label"
                autoComplete="off"
                className="min-w-0 flex-1"
              />
              <button
                type="button"
                onClick={handleAdd}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-none bg-primary px-3 text-base font-bold text-black transition-colors hover:bg-primary/90"
              >
                <Plus className="h-4 w-4" aria-hidden />
                <span>Add</span>
              </button>
            </div>
            {error ? (
              <p role="alert" className="text-base font-semibold text-primary">
                {error}
              </p>
            ) : null}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
