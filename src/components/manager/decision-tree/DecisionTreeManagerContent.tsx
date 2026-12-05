import React, { useState } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Play,
  RotateCcw,
  Sliders,
  ShieldCheck,
  Zap,
  Info,
} from "lucide-react";
import { Badge, Button, Field, TextareaField } from "@/ui";

import {
  SETTINGS_STUDIO_DESC_CLASS,
  SETTINGS_STUDIO_PANEL_CLASS,
  SETTINGS_STUDIO_PANEL_TITLE_CLASS,
  SETTINGS_STUDIO_ROW_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";
import { runDecisionTreePipeline } from "@/lib/decision-tree/decision-tree-runner";
import { DEFAULT_DECISION_THRESHOLDS } from "@/lib/decision-tree/decision-tree-defaults";
import { logger } from "@/lib/logger";
import type {
  DecisionTreeAuditEntry,
  DecisionTreeThresholds,
  TerminalState,
} from "@/lib/decision-tree/decision-tree-types";
import { cn } from "@/lib/utils";

function ThresholdRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn(SETTINGS_STUDIO_ROW_CLASS, "h-11")}>
      <span className="min-w-0 flex-1 truncate text-left text-base font-semibold uppercase tracking-wider text-white">
        {label}
      </span>
      <div className="w-[5.5rem] shrink-0 [&_input]:text-right [&_input]:tabular-nums">{children}</div>
    </div>
  );
}

export function DecisionTreeManagerContent() {
  const [thresholds, setThresholds] = useState<DecisionTreeThresholds>(DEFAULT_DECISION_THRESHOLDS);
  const [topicTitle, setTopicTitle] = useState(
    "10 Best Treadmills for Small Apartments (2026 Guide)",
  );
  const [primaryKeyword, setPrimaryKeyword] = useState("best treadmills for small apartments");
  const [mustInclude, setMustInclude] = useState(
    "noise levels, foldability, incline, under-desk options",
  );
  const [sampleDraft, setSampleDraft] = useState(
    `Looking for the best treadmills for small apartments? If you're short on square footage, choosing the right folding or under-desk treadmill can transform your daily fitness routine without dominating your living room.

In this guide, we evaluate the top compact treadmills on key apartment living factors: motor decibel ratings, folding footprint, deck cushioning, and vertical storage capabilities.

## 1. PureStride Compact 2.0 – Best Overall Apartment Treadmill
The PureStride Compact features an ultra-quiet 2.5 HP brushless motor that stays under 45 dB, making it neighbor-friendly for second-floor units. When folded, it measures just 6.5 inches deep and rolls smoothly under beds or sofas.`,
  );

  const [isRunning, setIsRunning] = useState(false);
  const [auditLog, setAuditLog] = useState<DecisionTreeAuditEntry[]>([]);
  const [terminalState, setTerminalState] = useState<TerminalState | null>(null);
  const [activeStep, setActiveStep] = useState<string>("IDLE");

  const handleRunPipeline = async () => {
    setIsRunning(true);
    setAuditLog([]);
    setTerminalState(null);
    setActiveStep("START");

    try {
      const state = await runDecisionTreePipeline({
        brief: {
          topicTitle,
          primaryKeyword,
          mustIncludePoints: mustInclude
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          searchIntent: "informational",
          existingDraft: sampleDraft,
        },
        draftText: sampleDraft,
        thresholds,
        onStepAudit: (entry, currentState) => {
          setAuditLog([...currentState.auditTrail]);
          setActiveStep(entry.nodeId);
        },
      });

      setTerminalState(state.terminalState ?? null);
    } catch (err) {
      logger.error("Decision tree run error:", err);
    } finally {
      setIsRunning(false);
    }
  };

  const getTerminalBadge = (terminal: TerminalState | null) => {
    if (!terminal) return null;
    if (terminal === "READY_AUTO_PUBLISH" || terminal === "READY_FOR_SCHEDULING") {
      return (
        <Badge className="flex items-center gap-1.5 border-0 bg-emerald-500/20 px-3 py-1 text-emerald-400">
          <CheckCircle2 className="h-4 w-4" />
          {terminal}
        </Badge>
      );
    }
    if (terminal.startsWith("HUMAN_REVIEW")) {
      return (
        <Badge className="flex items-center gap-1.5 border-0 bg-amber-500/20 px-3 py-1 text-amber-300">
          <AlertTriangle className="h-4 w-4" />
          {terminal}
        </Badge>
      );
    }
    return (
      <Badge className="flex items-center gap-1.5 border-0 bg-rose-500/20 px-3 py-1 text-rose-400">
        <XCircle className="h-4 w-4" />
        {terminal}
      </Badge>
    );
  };

  const steps = [
    { id: "INTAKE", title: "1. INTAKE", detail: "Required fields", accent: "primary" as const },
    { id: "CONTENT_TYPE", title: "2. PROFILE", detail: "Content profile", accent: "primary" as const },
    { id: "CORE", title: "3. CORE QA", detail: "d1.1 Policy & Brief", accent: "primary" as const },
    { id: "BRAND", title: "4. BRAND & SEO", detail: "d1.1 Voice Rubric", accent: "primary" as const },
    { id: "FIX", title: "5. FIX ROUTER", detail: "Gemini Targeted Fix", accent: "amber" as const },
    {
      id: "PUBLISH",
      title: "6. TERMINAL",
      detail: "Auto / Review / Reject",
      accent: "emerald" as const,
      alsoActive: Boolean(terminalState),
    },
  ];

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 text-white" aria-label="Decision Tree">
      <section className={SETTINGS_STUDIO_PANEL_CLASS}>
        <div className="flex h-8 items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
          <h2 className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>Active Decision Tree Playbook</h2>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-6">
          {steps.map((step) => {
            const active =
              activeStep.includes(step.id) || Boolean(step.alsoActive && step.id === "PUBLISH");
            return (
              <div
                key={step.id}
                className={cn(
                  "bg-black p-2.5 text-base transition-colors",
                  active
                    ? step.accent === "amber"
                      ? "border-l-2 border-l-amber-400 text-white"
                      : step.accent === "emerald"
                        ? "border-l-2 border-l-emerald-400 text-white"
                        : "border-l-2 border-l-primary text-white"
                    : "border-l-2 border-l-transparent text-zinc-400",
                )}
              >
                <span className="block font-semibold text-white">{step.title}</span>
                <span className={SETTINGS_STUDIO_DESC_CLASS}>{step.detail}</span>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <section className={SETTINGS_STUDIO_PANEL_CLASS}>
            <div className="flex h-8 items-center gap-2">
              <Sliders className="h-4 w-4 text-white" aria-hidden />
              <h2 className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>Configurable Policy Thresholds</h2>
            </div>
            <div className="flex flex-col gap-1">
              <ThresholdRow label="Policy Safe Floor">
                <Field
                  type="number"
                  step="0.05"
                  min="0.0"
                  max="1.0"
                  size="count"
                  value={String(thresholds.policySafeFloor)}
                  onChange={(e) =>
                    setThresholds({
                      ...thresholds,
                      policySafeFloor: parseFloat(e.target.value) || 0.15,
                    })
                  }
                  placeholder="0.15"
                />
              </ThresholdRow>
              <ThresholdRow label="On-Brief Min">
                <Field
                  type="number"
                  step="0.05"
                  min="0.0"
                  max="1.0"
                  size="count"
                  value={String(thresholds.onBriefFloor)}
                  onChange={(e) =>
                    setThresholds({
                      ...thresholds,
                      onBriefFloor: parseFloat(e.target.value) || 0.35,
                    })
                  }
                  placeholder="0.35"
                />
              </ThresholdRow>
              <ThresholdRow label="Thin Content Min">
                <Field
                  type="number"
                  step="0.5"
                  min="0"
                  max="3"
                  size="count"
                  value={String(thresholds.thinContentFloor)}
                  onChange={(e) =>
                    setThresholds({
                      ...thresholds,
                      thinContentFloor: parseFloat(e.target.value) || 1.5,
                    })
                  }
                  placeholder="1.5"
                />
              </ThresholdRow>
              <ThresholdRow label="Brand Voice Min">
                <Field
                  type="number"
                  step="0.5"
                  min="0"
                  max="4"
                  size="count"
                  value={String(thresholds.brandVoiceFloor)}
                  onChange={(e) =>
                    setThresholds({
                      ...thresholds,
                      brandVoiceFloor: parseFloat(e.target.value) || 2.0,
                    })
                  }
                  placeholder="2.0"
                />
              </ThresholdRow>
              <ThresholdRow label="Publish Ready">
                <Field
                  type="number"
                  step="0.05"
                  min="0.0"
                  max="1.0"
                  size="count"
                  value={String(thresholds.publishReadyThreshold)}
                  onChange={(e) =>
                    setThresholds({
                      ...thresholds,
                      publishReadyThreshold: parseFloat(e.target.value) || 0.85,
                    })
                  }
                  placeholder="0.85"
                />
              </ThresholdRow>
              <ThresholdRow label="Max Fix Loops">
                <Field
                  type="number"
                  min="1"
                  max="5"
                  size="count"
                  value={String(thresholds.maxFixLoops)}
                  onChange={(e) =>
                    setThresholds({
                      ...thresholds,
                      maxFixLoops: parseInt(e.target.value, 10) || 3,
                    })
                  }
                  placeholder="3"
                />
              </ThresholdRow>
            </div>
          </section>
        </div>

        <div className="lg:col-span-7">
          <section className={SETTINGS_STUDIO_PANEL_CLASS}>
            <div className="flex h-8 items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-amber-400" aria-hidden />
                <h2 className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>Live Decision Tree Simulator</h2>
              </div>
              <Button
                variant="run"
                type="button"
                icon={isRunning ? RotateCcw : Play}
                disabled={isRunning}
                onClick={() => void handleRunPipeline()}
              >
                {isRunning ? "Evaluating…" : "Run Decision Tree QA"}
              </Button>
            </div>

            <div className={SETTINGS_STUDIO_SUBPANEL_CLASS}>
              <Field
                value={primaryKeyword}
                onChange={(e) => setPrimaryKeyword(e.target.value)}
                placeholder="Primary keyword"
              />
              <Field
                value={topicTitle}
                onChange={(e) => setTopicTitle(e.target.value)}
                placeholder="Topic title"
              />
              <Field
                value={mustInclude}
                onChange={(e) => setMustInclude(e.target.value)}
                placeholder="Must include (comma-separated)"
              />
              <TextareaField
                rows={5}
                value={sampleDraft}
                onChange={(e) => setSampleDraft(e.target.value)}
                placeholder="Draft content excerpt"
              />

              {terminalState ? (
                <div className="flex items-center justify-between gap-2 bg-zinc-950 px-3 py-3">
                  <div>
                    <span className="block text-base text-zinc-400">Final Tree Verdict</span>
                    <span className="text-base font-semibold text-white">{terminalState}</span>
                  </div>
                  <div>{getTerminalBadge(terminalState)}</div>
                </div>
              ) : null}

              {auditLog.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-1.5 text-base text-zinc-400">
                    <Info className="h-4 w-4" aria-hidden />
                    <span className="tabular-nums">
                      Real-Time Audit Trail ({auditLog.length} steps)
                    </span>
                  </div>
                  <div className="max-h-60 space-y-1.5 overflow-y-auto bg-zinc-950 p-2 font-mono text-base">
                    {auditLog.map((entry, idx) => (
                      <div key={idx} className="flex items-start gap-2 text-white">
                        <span className="shrink-0 text-zinc-400">[{entry.nodeId}]</span>
                        <span>{entry.summary}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
