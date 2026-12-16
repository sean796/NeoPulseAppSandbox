import { useState } from "react";
import { ChevronDown } from "lucide-react";
import type { NormalizedSerpItem } from "@/components/position-check/position-check-types";
import { GSERP, GSERP_MAIN_MAX } from "@/components/position-check/serp/google-serp-theme";
import { cn } from "@/lib/utils";

export function GooglePaaBlock({ item }: { item: NormalizedSerpItem | null }) {
  const [openId, setOpenId] = useState<string | null>(null);
  if (!item || item.paaItems.length === 0) return null;

  return (
    <section
      className={cn("w-full px-0 py-3", GSERP_MAIN_MAX)}
      style={{ fontFamily: GSERP.font, fontSize: GSERP.fontSize }}
    >
      <h2
        className="mb-3 font-normal"
        style={{ color: "#202124", fontSize: "22px", fontWeight: 400, lineHeight: "28px" }}
      >
        People also ask
      </h2>
      <ul className="border-t" style={{ borderColor: "#dadce0" }}>
        {item.paaItems.map((paa, i) => {
          const id = `${paa.question}-${i}`;
          const open = openId === id;
          return (
            <li key={id} className="border-b" style={{ borderColor: "#dadce0" }}>
              <button
                type="button"
                className="flex w-full min-h-[56px] items-center justify-between gap-4 px-0 py-4 text-left"
                style={{ color: "#202124" }}
                onClick={() => setOpenId(open ? null : id)}
                aria-expanded={open}
              >
                <span style={{ fontSize: "16px", lineHeight: "24px", color: "#202124" }}>
                  {paa.question}
                </span>
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                  style={{ border: "1px solid #dadce0", backgroundColor: "#fff" }}
                  aria-hidden
                >
                  <ChevronDown
                    className="h-3.5 w-3.5 transition-transform"
                    style={{
                      color: "#5f6368",
                      transform: open ? "rotate(180deg)" : undefined,
                    }}
                  />
                </span>
              </button>
              {open && paa.answer ? (
                <p
                  className="pb-4 leading-snug"
                  style={{ color: "#4d5156", fontSize: "14px", lineHeight: "22px" }}
                >
                  {paa.answer}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
