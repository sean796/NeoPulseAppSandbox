import { useEffect, useState } from "react";
import type { BulkSplashStatus } from "@/lib/bulk/bulk-splash-status-agent";
import { FACT_CHECKING_STEP_LABEL } from "@/lib/content-optimization/research-fact-check";
import {
  FACT_CHECKER_STEP_LABEL,
  NAP_AUDIT_STEP_LABEL,
} from "@/lib/content-generation/product-fact-checker";

export const BULK_SPLASH_STARTER_STATUS: BulkSplashStatus = {
  status: "Optimizing content",
  visual: "writing",
};

export const FACT_CHECKING_SPLASH_STATUS: BulkSplashStatus = {
  status: FACT_CHECKING_STEP_LABEL,
  visual: "factcheck",
};

export const FACT_CHECKER_SPLASH_STATUS: BulkSplashStatus = {
  status: FACT_CHECKER_STEP_LABEL,
  visual: "factchecker",
};

export const NAP_AUDIT_SPLASH_STATUS: BulkSplashStatus = {
  status: NAP_AUDIT_STEP_LABEL,
  visual: "napaudit",
};

export function isFactCheckingSplashStep(step: string): boolean {
  return step.trim().toLowerCase() === FACT_CHECKING_STEP_LABEL.toLowerCase();
}

export function isFactCheckerSplashStep(step: string): boolean {
  const s = step.trim().toLowerCase();
  const label = FACT_CHECKER_STEP_LABEL.toLowerCase();
  return (
    s === label ||
    s.startsWith(`${label}:`) ||
    s.startsWith(`${label} `) ||
    s === "reviewing content" ||
    s.includes("reviewing content")
  );
}

export function isNapAuditSplashStep(step: string): boolean {
  return step.trim().toLowerCase() === NAP_AUDIT_STEP_LABEL.toLowerCase();
}

export function defaultSplashStatusForStep(step: string): BulkSplashStatus {
  const s = step.trim().toLowerCase();
  if (!s) return BULK_SPLASH_STARTER_STATUS;
  if (isNapAuditSplashStep(step)) {
    return NAP_AUDIT_SPLASH_STATUS;
  }
  if (isFactCheckerSplashStep(step)) {
    if (step.trim().toLowerCase().includes("reviewing content")) {
      return { status: "Reviewing content", visual: "factchecker" };
    }
    return FACT_CHECKER_SPLASH_STATUS;
  }
  if (isFactCheckingSplashStep(step)) {
    return FACT_CHECKING_SPLASH_STATUS;
  }
  if (s === "reviewing html" || s.includes("reviewing html")) {
    return { status: "Reviewing HTML", visual: "publish" };
  }
  if (s.includes("upload") || s.includes("publish")) {
    return { status: "Uploading to WordPress", visual: "publish" };
  }
  // Blog Ideas Studio only. Content checklist / blueprint steps must NOT use this line.
  if (
    s.includes("blog idea") ||
    s.includes("blog ideas") ||
    s.includes("generating blog ideas") ||
    (s.includes("curating") && s.includes("idea") && !s.includes("checklist"))
  ) {
    return { status: "Curating blog post ideas", visual: "ideas" };
  }
  if (s.includes("approval") || s.includes("waiting for")) {
    return { status: "Waiting for approval", visual: "writing" };
  }
  if (s.includes("audit") || s.includes("research brief") || s.includes("serp")) {
    return { status: step.trim(), visual: "audit" };
  }
  if (s.includes("title") || s.includes("url") || s.includes("meta")) {
    return { status: step.trim(), visual: "meta" };
  }
  if (
    s.includes("csv") ||
    s.includes("reading") ||
    s.includes("parsing") ||
    s.includes("draft") ||
    s.includes("checklist") ||
    s.includes("blueprint")
  ) {
    return { status: step.trim(), visual: "writing" };
  }
  if (s.includes("sync") || s.includes("scrap") || s.includes("load")) {
    return { status: step.trim(), visual: "writing" };
  }
  return { status: step.trim() || "Optimizing content", visual: "writing" };
}

type UseBulkSplashAiStatusArgs = {
  /** True while a bulk post generation run is in flight. */
  active: boolean;
  /** Newest raw pipeline step (processingStepLog tail, or run status). */
  latestStep: string;
  articleTitle?: string;
  keyword?: string;
  siteName?: string;
};

/**
 * Maps the newest bulk pipeline step to a local status line and graphic.
 * No model call.
 */
export function useBulkSplashAiStatus({
  active,
  latestStep,
}: UseBulkSplashAiStatusArgs): BulkSplashStatus {
  const step = latestStep.trim();
  const [statusPair, setStatusPair] = useState<BulkSplashStatus>(() =>
    defaultSplashStatusForStep(step),
  );

  useEffect(() => {
    if (!active) {
      setStatusPair(defaultSplashStatusForStep(step));
      return;
    }
    if (!step) return;
    setStatusPair(defaultSplashStatusForStep(step));
  }, [active, step]);

  return statusPair;
}
