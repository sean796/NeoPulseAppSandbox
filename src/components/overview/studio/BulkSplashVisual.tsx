import type { ReactNode } from "react";
import { Check, Link2, Search, Sparkles, Upload } from "lucide-react";
import type { BulkSplashVisualKind } from "@/lib/bulk/bulk-splash-status-agent";
import { cn } from "@/lib/utils";

function Bar({ className }: { className?: string }) {
  return <div className={cn("h-2.5 rounded-sm bg-zinc-700 animate-pulse", className)} />;
}

function SlotRow() {
  return (
    <div className="flex items-start gap-3">
      <div className="h-10 w-10 shrink-0 rounded-sm bg-zinc-700 animate-pulse" />
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
          <div className="h-3 w-16 rounded-sm bg-zinc-600 animate-pulse" />
        </div>
        <Bar className="w-full" />
        <Bar className="w-2/3" />
      </div>
    </div>
  );
}

function IdeasVisual() {
  return (
    <div className="flex w-full flex-col gap-4">
      <SlotRow />
      <SlotRow />
    </div>
  );
}

function ResearchVisual() {
  return (
    <div className="flex w-full flex-col gap-3">
      <div className="flex h-8 items-center gap-2 rounded-full bg-zinc-800 px-3">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <Bar className="w-32" />
      </div>
      {[1, 2, 3].map((rank) => (
        <div key={rank} className="flex items-start gap-3">
          <span className="w-5 shrink-0 text-base font-semibold text-primary">{rank}</span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Bar className="w-3/4 bg-zinc-600" />
            <Bar className="w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function AuditVisual() {
  const dots = ["bg-primary", "bg-sky-400", "bg-violet-400"];
  return (
    <div className="flex w-full flex-col gap-3.5">
      {dots.map((dot, i) => (
        <div key={dot} className="flex items-center gap-3">
          <span className={cn("h-3 w-3 shrink-0 rounded-full animate-pulse", dot)} />
          <Bar className={i === 1 ? "w-1/2" : "w-2/3"} />
          {i === 2 ? (
            <span className="ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/20">
              <Check className="h-4 w-4 text-primary" aria-hidden />
            </span>
          ) : null}
        </div>
      ))}
      <Bar className="ml-6 w-2/3" />
    </div>
  );
}

/** NAP card + place pin for the dedicated Fact checking step. */
function FactCheckVisual() {
  return (
    <svg
      viewBox="0 0 288 128"
      className="h-full w-full"
      role="presentation"
      aria-hidden="true"
    >
      <rect x="16" y="18" width="168" height="92" rx="6" fill="#27272a" />
      <rect x="28" y="32" width="88" height="8" rx="2" className="animate-pulse" fill="#84bd00" />
      <rect x="28" y="50" width="132" height="6" rx="2" className="animate-pulse" fill="#52525b" />
      <rect x="28" y="64" width="110" height="6" rx="2" className="animate-pulse" fill="#3f3f46" />
      <rect x="28" y="78" width="72" height="6" rx="2" className="animate-pulse" fill="#52525b" />
      <circle cx="156" cy="88" r="11" fill="rgba(132, 189, 0, 0.25)" />
      <path
        d="M151 88.5l3.2 3.2 6.8-7"
        fill="none"
        stroke="#84bd00"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M232 28c-14 0-25 11-25 25 0 18 25 47 25 47s25-29 25-47c0-14-11-25-25-25z"
        fill="#3f3f46"
        className="animate-pulse"
      />
      <circle cx="232" cy="52" r="8" fill="#84bd00" />
    </svg>
  );
}

/** Address card + phone + pin for the dedicated NAP audit step. */
function NapAuditVisual() {
  return (
    <svg
      viewBox="0 0 288 128"
      className="h-full w-full"
      role="presentation"
      aria-hidden="true"
    >
      <rect x="14" y="20" width="156" height="88" rx="6" fill="#27272a" />
      <rect x="26" y="34" width="96" height="7" rx="2" className="animate-pulse" fill="#84bd00" />
      <rect x="26" y="50" width="120" height="6" rx="2" className="animate-pulse" fill="#52525b" />
      <rect x="26" y="64" width="108" height="6" rx="2" className="animate-pulse" fill="#3f3f46" />
      <rect x="26" y="82" width="64" height="8" rx="2" fill="#84bd00" className="animate-pulse" />
      <path
        d="M96 86h16"
        fill="none"
        stroke="#84bd00"
        strokeWidth="2.2"
        strokeLinecap="round"
        className="animate-pulse"
      />
      <path
        d="M220 26c-16 0-28 12-28 28 0 20 28 52 28 52s28-32 28-52c0-16-12-28-28-28z"
        fill="#3f3f46"
        className="animate-pulse"
      />
      <circle cx="220" cy="52" r="9" fill="#84bd00" />
      <rect x="196" y="8" width="72" height="18" rx="9" fill="#84bd00" />
      <text
        x="232"
        y="21"
        textAnchor="middle"
        fill="#18181b"
        fontSize="11"
        fontFamily="Lato, sans-serif"
        fontWeight="700"
      >
        NAP
      </text>
    </svg>
  );
}

/**
 * One Fact Checker splash: left = reviewing content (quote extract),
 * right = facts, originality, and authority (online validate).
 */
function FactCheckerVisual() {
  return (
    <svg
      viewBox="0 0 288 128"
      className="h-full w-full"
      role="presentation"
      aria-hidden="true"
    >
      {/* Left panel: reviewing content */}
      <rect x="8" y="14" width="128" height="100" rx="8" fill="#27272a" />
      <rect x="18" y="26" width="72" height="6" rx="2" fill="#3f3f46" />
      <rect x="18" y="40" width="100" height="5" rx="2" className="animate-pulse" fill="#52525b" />
      <rect x="18" y="52" width="88" height="5" rx="2" className="animate-pulse" fill="#3f3f46" />
      <rect x="18" y="64" width="96" height="14" rx="3" fill="rgba(132, 189, 0, 0.22)" />
      <rect x="22" y="68" width="78" height="6" rx="2" fill="#84bd00" className="animate-pulse" />
      <rect x="18" y="86" width="70" height="5" rx="2" fill="#52525b" className="animate-pulse" />
      <circle cx="112" cy="78" r="16" fill="#3f3f46" className="animate-pulse" />
      <circle
        cx="112"
        cy="78"
        r="9"
        fill="none"
        stroke="#84bd00"
        strokeWidth="2.4"
      />
      <path
        d="M119 85l8 8"
        fill="none"
        stroke="#84bd00"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <text
        x="72"
        y="118"
        textAnchor="middle"
        fill="#a1a1aa"
        fontSize="10"
        fontFamily="Lato, sans-serif"
        fontWeight="700"
      >
        Reviewing content
      </text>

      {/* Divider */}
      <path
        d="M148 28v72"
        fill="none"
        stroke="#3f3f46"
        strokeWidth="2"
        strokeDasharray="4 5"
      />
      <path
        d="M140 64h16"
        fill="none"
        stroke="#84bd00"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M150 58l6 6-6 6"
        fill="none"
        stroke="#84bd00"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Right panel: facts, originality, authority */}
      <rect x="160" y="14" width="120" height="100" rx="8" fill="#27272a" />
      {/* Facts */}
      <circle cx="180" cy="36" r="11" fill="rgba(132, 189, 0, 0.22)" className="animate-pulse" />
      <path
        d="M175 36.5l2.8 2.8 5.8-6"
        fill="none"
        stroke="#84bd00"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="198" y="31" width="64" height="5" rx="2" fill="#84bd00" />
      <rect x="198" y="40" width="44" height="4" rx="2" fill="#52525b" />
      {/* Originality */}
      <path
        d="M180 68l2.6 5.4 5.8 0.8-4.2 4.2 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.2 5.8-0.8z"
        fill="#84bd00"
        className="animate-pulse"
      />
      <rect x="198" y="62" width="64" height="5" rx="2" fill="#a1a1aa" />
      <rect x="198" y="71" width="50" height="4" rx="2" fill="#52525b" />
      {/* Authority */}
      <path
        d="M169 88c0-7 8-10 11-12 3 2 11 5 11 12v8h-22z"
        fill="#3f3f46"
      />
      <path
        d="M174 94l3.5 3.5 7-7"
        fill="none"
        stroke="#84bd00"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect x="198" y="90" width="64" height="5" rx="2" fill="#84bd00" className="animate-pulse" />
      <rect x="198" y="99" width="38" height="4" rx="2" fill="#52525b" />
      <text
        x="220"
        y="118"
        textAnchor="middle"
        fill="#a1a1aa"
        fontSize="9"
        fontFamily="Lato, sans-serif"
        fontWeight="700"
      >
        Facts · Originality · Authority
      </text>
    </svg>
  );
}

function MetaVisual() {
  return (
    <div className="flex w-full flex-col gap-2.5">
      <div className="flex items-start justify-between gap-3">
        <Bar className="w-24 bg-primary/60" />
        <span className="shrink-0 bg-primary px-1.5 text-base font-bold leading-6 text-black">
          #1
        </span>
      </div>
      <div className="h-3.5 w-52 max-w-full rounded-sm bg-sky-400/70 animate-pulse" />
      <Bar className="w-full" />
      <Bar className="w-5/6" />
      <Bar className="w-2/3" />
    </div>
  );
}

function WritingVisual({ generic = false }: { generic?: boolean }) {
  return (
    <div className="flex w-full flex-col gap-2.5">
      <div className="h-4 w-2/3 rounded-sm bg-zinc-500 animate-pulse" />
      <Bar className="w-full" />
      <Bar className="w-11/12" />
      <Bar className="w-4/5" />
      {generic ? null : <div className="mt-1 h-3.5 w-1/3 rounded-sm bg-zinc-500 animate-pulse" />}
      <Bar className="w-full" />
      <Bar className="w-3/5" />
    </div>
  );
}

function ImageVisual() {
  return (
    <svg
      viewBox="0 0 288 128"
      className="h-full w-full animate-pulse"
      role="presentation"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="288" height="128" rx="6" fill="#27272a" />
      <circle cx="216" cy="38" r="14" fill="#a1a1aa" />
      <polygon points="0,128 92,52 150,128" fill="#52525b" />
      <polygon points="96,128 196,36 288,128" fill="#3f3f46" />
    </svg>
  );
}

function FaqVisual() {
  return (
    <div className="flex w-full flex-col gap-4">
      {[0, 1].map((row) => (
        <div key={row} className="flex items-start gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center bg-primary/20 text-base font-bold text-primary">
            ?
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Bar className="w-3/4 bg-zinc-600" />
            <Bar className="w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function LinksVisual() {
  return (
    <div className="flex w-full flex-col gap-4">
      <div className="flex items-center">
        {[0, 1, 2].map((node) => (
          <div key={node} className="flex items-center last:flex-none flex-1">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-700 animate-pulse">
              <Link2 className="h-4 w-4 text-primary" aria-hidden />
            </span>
            {node < 2 ? <span className="h-px min-w-6 flex-1 bg-zinc-600" /> : null}
          </div>
        ))}
      </div>
      <Bar className="w-full" />
      <Bar className="w-2/3" />
    </div>
  );
}

function PublishVisual() {
  return (
    <div className="flex w-full flex-col items-center gap-3">
      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-800 animate-pulse">
        <Upload className="h-5 w-5 text-primary" aria-hidden />
      </span>
      <Bar className="w-40" />
      <div className="flex items-center gap-2">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/20">
          <Check className="h-4 w-4 text-primary" aria-hidden />
        </span>
        <Bar className="w-24 bg-zinc-600" />
      </div>
    </div>
  );
}

const VISUALS: Record<BulkSplashVisualKind, ReactNode> = {
  ideas: <IdeasVisual />,
  research: <ResearchVisual />,
  audit: <AuditVisual />,
  factcheck: <FactCheckVisual />,
  factchecker: <FactCheckerVisual />,
  napaudit: <NapAuditVisual />,
  meta: <MetaVisual />,
  writing: <WritingVisual />,
  image: <ImageVisual />,
  faq: <FaqVisual />,
  links: <LinksVisual />,
  publish: <PublishVisual />,
  generic: <WritingVisual generic />,
};

/**
 * Breathing placeholder graphic paired with the AI splash status line.
 * Every kind renders inside the same fixed-size card so swapping kinds
 * never moves the logo or the status text.
 */
export function BulkSplashVisual({ kind }: { kind: BulkSplashVisualKind }) {
  return (
    <div
      className="flex h-44 w-80 max-w-[calc(100vw-3rem)] items-center justify-center rounded-lg bg-zinc-900/70 p-4"
      aria-hidden="true"
    >
      <style>{`
        @keyframes bulkSplashVisualBreathe {
          0%, 100% { transform: scale(0.99); opacity: 0.88; }
          50% { transform: scale(1.01); opacity: 1; }
        }
      `}</style>
      <div
        className="flex h-full w-full items-center justify-center"
        style={{ animation: "bulkSplashVisualBreathe 2.2s ease-in-out infinite" }}
      >
        {VISUALS[kind]}
      </div>
    </div>
  );
}
