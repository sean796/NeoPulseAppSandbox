import type { ReactNode } from "react";
import type { OptWandSplashKind } from "@/components/overview/studio/opt-wand-splash-kinds";

type DefsProps = {
  silverBarId: string;
  panelFillId: string;
  accentSoftId: string;
  sheenClipId: string;
};

function SplashDefs({ silverBarId, panelFillId, accentSoftId, sheenClipId }: DefsProps) {
  return (
    <defs>
      <linearGradient id={silverBarId} x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#3f3f46" />
        <stop offset="35%" stopColor="#a1a1aa" />
        <stop offset="55%" stopColor="#f4f4f5" />
        <stop offset="75%" stopColor="#71717a" />
        <stop offset="100%" stopColor="#3f3f46" />
      </linearGradient>
      <linearGradient id={panelFillId} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#27272a" />
        <stop offset="100%" stopColor="#18181b" />
      </linearGradient>
      <linearGradient id={accentSoftId} x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="rgba(132, 189, 0, 0.22)" />
        <stop offset="100%" stopColor="rgba(132, 189, 0, 0.04)" />
      </linearGradient>
      <clipPath id={sheenClipId}>
        <rect x="18" y="18" width="284" height="112" rx="6" />
      </clipPath>
    </defs>
  );
}

function SheenSweep({
  silverBarId,
  sheenClipId,
}: {
  silverBarId: string;
  sheenClipId: string;
}) {
  return (
    <g clipPath={`url(#${sheenClipId})`}>
      <rect
        className="opt-wand-splash-motion"
        x="18"
        y="18"
        width="48"
        height="112"
        fill={`url(#${silverBarId})`}
        opacity="0.18"
        style={{ animation: "optWandSplashSheen 2.8s ease-in-out infinite" }}
      />
    </g>
  );
}

function Spark({ cx, cy, fill = "#84bd00" }: { cx: number; cy: number; fill?: string }) {
  return (
    <>
      <path
        d={`M${cx} ${cy - 8} L${cx + 2.2} ${cy - 1.8} L${cx + 8.5} ${cy} L${cx + 2.2} ${cy + 1.8} L${cx} ${cy + 8} L${cx - 2.2} ${cy + 1.8} L${cx - 8.5} ${cy} L${cx - 2.2} ${cy - 1.8} Z`}
        fill={fill}
      />
      <circle cx={cx} cy={cy} r="1.6" fill="#f4f4f5" />
    </>
  );
}

type VisualProps = DefsProps & { kind: OptWandSplashKind };

function H2Visual(d: DefsProps) {
  return (
    <>
      <rect x="48" y="28" width="224" height="92" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="48" y="28" width="224" height="92" rx="6" fill={`url(#${d.accentSoftId})`} opacity="0.5" />
      <rect x="68" y="48" width="72" height="28" rx="4" fill="#18181b" stroke="#84bd00" strokeWidth="1.5" />
      <text x="104" y="68" textAnchor="middle" fill="#84bd00" fontSize="16" fontWeight="700" fontFamily="Lato, sans-serif">
        H2
      </text>
      <rect x="152" y="54" width="100" height="8" rx="2" fill={`url(#${d.silverBarId})`} />
      <rect x="152" y="70" width="78" height="6" rx="1.5" fill="#52525b" />
      <Spark cx={252} cy={40} />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

function H3Visual(d: DefsProps) {
  return (
    <>
      <rect x="40" y="24" width="240" height="100" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="56" y="36" width="56" height="18" rx="3" fill="#27272a" stroke="#71717a" strokeWidth="1" />
      <text x="84" y="49" textAnchor="middle" fill="#a1a1aa" fontSize="11" fontWeight="700" fontFamily="Lato, sans-serif">
        H2
      </text>
      <rect x="120" y="40" width="140" height="6" rx="1.5" fill="#3f3f46" />
      <rect x="56" y="66" width="48" height="22" rx="3" fill="#18181b" stroke="#84bd00" strokeWidth="1.5" />
      <text x="80" y="82" textAnchor="middle" fill="#84bd00" fontSize="13" fontWeight="700" fontFamily="Lato, sans-serif">
        H3
      </text>
      <rect x="114" y="70" width="120" height="6" rx="1.5" fill={`url(#${d.silverBarId})`} />
      <rect x="114" y="84" width="88" height="5" rx="1.5" fill="#52525b" />
      <Spark cx={268} cy={78} fill="#22d3ee" />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

function CopyVisual(d: DefsProps) {
  return (
    <>
      <rect x="36" y="22" width="248" height="104" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="36" y="22" width="248" height="104" rx="6" fill={`url(#${d.accentSoftId})`} opacity="0.35" />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect
          key={i}
          x="52"
          y={40 + i * 14}
          width={i === 1 ? 200 : i === 3 ? 160 : 188}
          height="6"
          rx="1.5"
          fill={i === 2 ? `url(#${d.silverBarId})` : i % 2 === 0 ? "#52525b" : "#3f3f46"}
        />
      ))}
      <rect x="52" y="40" width="4" height="62" rx="1" fill="#22d3ee" opacity="0.85" />
      <Spark cx={270} cy={36} fill="#22d3ee" />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

function BothVisual(d: DefsProps) {
  return (
    <>
      <rect x="24" y="22" width="130" height="104" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="40" y="40" width="52" height="22" rx="3" fill="#18181b" stroke="#84bd00" strokeWidth="1.5" />
      <text x="66" y="56" textAnchor="middle" fill="#84bd00" fontSize="12" fontWeight="700" fontFamily="Lato, sans-serif">
        H2
      </text>
      <rect x="40" y="74" width="98" height="5" rx="1.5" fill={`url(#${d.silverBarId})`} />
      <rect x="40" y="88" width="72" height="5" rx="1.5" fill="#52525b" />
      <rect x="166" y="22" width="130" height="104" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="182" y="40" width="98" height="6" rx="1.5" fill="#22d3ee" opacity="0.75" />
      <rect x="182" y="56" width="88" height="5" rx="1.5" fill="#52525b" />
      <rect x="182" y="70" width="98" height="5" rx="1.5" fill="#3f3f46" />
      <rect x="182" y="84" width="70" height="5" rx="1.5" fill="#52525b" />
      <Spark cx={160} cy={74} />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

function LinksVisual(d: DefsProps) {
  return (
    <>
      <rect x="28" y="26" width="264" height="96" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="44" y="44" width="90" height="8" rx="2" fill="#52525b" />
      <rect x="44" y="62" width="70" height="8" rx="2" fill="#84bd00" opacity="0.9" />
      <rect x="44" y="80" width="100" height="8" rx="2" fill="#3f3f46" />
      <path
        d="M150 66 C170 48, 190 48, 210 66"
        fill="none"
        stroke="#22d3ee"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <path
        d="M150 78 C170 96, 190 96, 210 78"
        fill="none"
        stroke="#f59e0b"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="150" cy="72" r="7" fill="#18181b" stroke="#22d3ee" strokeWidth="2" />
      <circle cx="210" cy="72" r="7" fill="#18181b" stroke="#f59e0b" strokeWidth="2" />
      <rect x="228" y="48" width="48" height="6" rx="1.5" fill={`url(#${d.silverBarId})`} />
      <rect x="228" y="64" width="40" height="6" rx="1.5" fill="#52525b" />
      <rect x="228" y="80" width="48" height="6" rx="1.5" fill="#3f3f46" />
      <Spark cx={280} cy={36} fill="#22d3ee" />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

function ImageVisual(d: DefsProps) {
  return (
    <>
      <rect x="70" y="22" width="180" height="104" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="86" y="36" width="148" height="76" rx="4" fill="#18181b" stroke="#3f3f46" strokeWidth="1" />
      <circle cx="118" cy="62" r="12" fill="#84bd00" opacity="0.55" />
      <path d="M100 96 L130 70 L148 86 L170 58 L220 96 Z" fill="#27272a" stroke="#71717a" strokeWidth="1" />
      <rect x="86" y="36" width="148" height="76" rx="4" fill={`url(#${d.accentSoftId})`} opacity="0.35" />
      <Spark cx={246} cy={40} fill="#f59e0b" />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

function VideoVisual(d: DefsProps) {
  return (
    <>
      <rect x="56" y="26" width="208" height="96" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="72" y="40" width="176" height="68" rx="4" fill="#18181b" stroke="#3f3f46" strokeWidth="1" />
      <circle cx="160" cy="74" r="22" fill="rgba(132, 189, 0, 0.2)" stroke="#84bd00" strokeWidth="1.5" />
      <path d="M152 62 L176 74 L152 86 Z" fill="#84bd00" />
      <rect x="80" y="116" width="40" height="4" rx="1" fill="#52525b" />
      <rect x="128" y="116" width="24" height="4" rx="1" fill="#3f3f46" />
      <Spark cx={252} cy={36} fill="#f59e0b" />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

function NapVisual(d: DefsProps) {
  return (
    <>
      <rect x="28" y="24" width="170" height="100" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="44" y="40" width="100" height="8" rx="2" fill={`url(#${d.silverBarId})`} />
      <rect x="44" y="58" width="130" height="6" rx="1.5" fill="#84bd00" opacity="0.85" />
      <rect x="44" y="74" width="88" height="6" rx="1.5" fill="#22d3ee" opacity="0.8" />
      <rect x="44" y="90" width="110" height="6" rx="1.5" fill="#52525b" />
      <path
        d="M250 36c-16 0-28 12-28 28 0 20 28 52 28 52s28-32 28-52c0-16-12-28-28-28z"
        fill="#27272a"
        stroke="#f59e0b"
        strokeWidth="1.5"
      />
      <circle cx="250" cy="62" r="10" fill="#18181b" stroke="#84bd00" strokeWidth="1.5" />
      <circle cx="250" cy="62" r="4" fill="#84bd00" />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

function WikipediaVisual(d: DefsProps) {
  return (
    <>
      <rect x="36" y="26" width="248" height="96" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <circle cx="88" cy="74" r="28" fill="#18181b" stroke="#a1a1aa" strokeWidth="1.5" />
      <text x="88" y="82" textAnchor="middle" fill="#f4f4f5" fontSize="28" fontWeight="700" fontFamily="Georgia, serif">
        W
      </text>
      <rect x="132" y="48" width="130" height="8" rx="2" fill="#84bd00" opacity="0.85" />
      <rect x="132" y="66" width="110" height="6" rx="1.5" fill="#52525b" />
      <rect x="132" y="82" width="96" height="6" rx="1.5" fill="#3f3f46" />
      <path d="M132 100 H220" stroke="#22d3ee" strokeWidth="2" strokeDasharray="4 3" />
      <Spark cx={276} cy={40} fill="#a1a1aa" />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

function LocalImageVisual(d: DefsProps) {
  return (
    <>
      <rect x="40" y="30" width="100" height="88" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="56" y="48" width="68" height="52" rx="3" fill="#18181b" stroke="#71717a" strokeWidth="1" />
      <circle cx="74" cy="66" r="8" fill="#f59e0b" opacity="0.7" />
      <path d="M56 88 L78 68 L92 80 L108 58 L124 88 Z" fill="#27272a" />
      <rect x="160" y="42" width="120" height="72" rx="6" fill={`url(#${d.panelFillId})`} stroke="#84bd00" strokeWidth="1.5" />
      <rect x="176" y="58" width="40" height="28" rx="2" fill="#18181b" stroke="#3f3f46" strokeWidth="1" />
      <rect x="224" y="58" width="40" height="10" rx="1.5" fill={`url(#${d.silverBarId})`} />
      <rect x="224" y="74" width="32" height="8" rx="1.5" fill="#52525b" />
      <Spark cx={268} cy={48} fill="#f59e0b" />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

/** Document tray + ascending packet into WordPress host (Upload / Publish). */
function PublishVisual(d: DefsProps) {
  return (
    <>
      <rect x="28" y="36" width="120" height="88" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="28" y="36" width="120" height="88" rx="6" fill={`url(#${d.accentSoftId})`} opacity="0.4" />
      <rect x="44" y="52" width="88" height="10" rx="2" fill={`url(#${d.silverBarId})`} />
      <rect x="44" y="70" width="72" height="6" rx="1.5" fill="#52525b" />
      <rect x="44" y="84" width="64" height="6" rx="1.5" fill="#3f3f46" />
      <rect x="44" y="98" width="48" height="6" rx="1.5" fill="#52525b" />
      <path
        d="M148 92 H176"
        stroke="#84bd00"
        strokeWidth="2"
        strokeDasharray="5 4"
        className="opt-wand-splash-motion"
        style={{ animation: "optWandSplashSheen 2.4s ease-in-out infinite" }}
      />
      <g className="opt-wand-splash-motion" style={{ animation: "optWandSplashVisualBreathe 2s ease-in-out infinite" }}>
        <rect x="168" y="58" width="28" height="36" rx="3" fill="#18181b" stroke="#84bd00" strokeWidth="1.5" />
        <path d="M182 48 L182 58 M176 52 L182 46 L188 52" fill="none" stroke="#84bd00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <rect x="208" y="28" width="84" height="96" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="220" y="42" width="60" height="8" rx="2" fill="#84bd00" opacity="0.9" />
      <rect x="220" y="58" width="48" height="5" rx="1.5" fill="#52525b" />
      <rect x="220" y="70" width="52" height="5" rx="1.5" fill="#3f3f46" />
      <circle cx="250" cy="100" r="14" fill="#18181b" stroke="#22d3ee" strokeWidth="1.5" />
      <path d="M244 100 H256 M250 94 V106" stroke="#22d3ee" strokeWidth="2" strokeLinecap="round" />
      <Spark cx={292} cy={36} fill="#84bd00" />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

function GenericVisual(d: DefsProps) {
  return (
    <>
      <rect x="18" y="18" width="194" height="112" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <rect x="18" y="18" width="194" height="112" rx="6" fill={`url(#${d.accentSoftId})`} opacity="0.45" />
      <rect x="30" y="30" width="98" height="10" rx="2" fill={`url(#${d.silverBarId})`} />
      <rect x="30" y="48" width="158" height="5" rx="1.5" fill="#52525b" />
      <rect x="30" y="58" width="142" height="5" rx="1.5" fill="#3f3f46" />
      <rect x="30" y="68" width="150" height="5" rx="1.5" fill="#52525b" />
      <rect x="30" y="84" width="52" height="5" rx="1.5" fill="#84bd00" opacity="0.85" />
      <rect x="88" y="84" width="78" height="5" rx="1.5" fill="#3f3f46" />
      <rect x="228" y="36" width="74" height="76" rx="6" fill={`url(#${d.panelFillId})`} stroke="#3f3f46" strokeWidth="1" />
      <circle cx="246" cy="52" r="2.5" fill="#84bd00" />
      <rect x="252" y="50" width="32" height="4" rx="1.5" fill={`url(#${d.silverBarId})`} />
      <circle cx="246" cy="70" r="2.5" fill="#22d3ee" opacity="0.85" />
      <rect x="252" y="68" width="28" height="4" rx="1.5" fill="#71717a" />
      <circle cx="246" cy="88" r="2.5" fill="#f59e0b" opacity="0.9" />
      <rect x="252" y="86" width="30" height="4" rx="1.5" fill="#71717a" />
      <Spark cx={292} cy={36.5} />
      <SheenSweep silverBarId={d.silverBarId} sheenClipId={d.sheenClipId} />
    </>
  );
}

const KIND_BODY: Record<OptWandSplashKind, (d: DefsProps) => ReactNode> = {
  h2: H2Visual,
  h3: H3Visual,
  copy: CopyVisual,
  both: BothVisual,
  links: LinksVisual,
  image: ImageVisual,
  video: VideoVisual,
  nap: NapVisual,
  wikipedia: WikipediaVisual,
  "local-image": LocalImageVisual,
  publish: PublishVisual,
  generic: GenericVisual,
};

export function OptWandSplashVisual({
  kind,
  silverBarId,
  panelFillId,
  accentSoftId,
  sheenClipId,
}: VisualProps) {
  const defs = { silverBarId, panelFillId, accentSoftId, sheenClipId };
  const Body = KIND_BODY[kind] ?? GenericVisual;
  return (
    <svg viewBox="0 0 320 148" className="h-full w-full" role="presentation" aria-hidden="true">
      <SplashDefs {...defs} />
      {Body(defs)}
    </svg>
  );
}
