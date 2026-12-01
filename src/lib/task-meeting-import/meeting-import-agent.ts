/**
 * OpenRouter extractor: meeting notes / email threads → reviewable task drafts.
 */

import { z } from "zod";
import { createPulseAgent } from "@/lib/agent-pipeline";
import { NEO_PULSE_DEV_SITE_ID, NEO_PULSE_DEV_SITE_NAME } from "@/lib/tasks-client-options";
import type { TaskStatus } from "@/lib/tasks-types";

export const MeetingTaskDraftSchema = z.object({
  title: z.string().min(1).max(160),
  description: z.string().default(""),
  clientSiteId: z.string().default(""),
  dueDate: z.string().default(""),
  assigneeId: z.number().int().nullable().default(null),
  status: z.enum(["todo", "in_progress", "blocked", "done"]).default("todo"),
  sourceLabel: z.string().default(""),
});

export const MeetingTaskImportResponseSchema = z.object({
  meetingTitle: z.string().default(""),
  tasks: z.array(MeetingTaskDraftSchema),
});

export type MeetingTaskDraft = z.infer<typeof MeetingTaskDraftSchema>;
export type MeetingTaskImportResponse = z.infer<typeof MeetingTaskImportResponseSchema>;

export type MeetingImportClientOption = { id: string; name: string };
export type MeetingImportMemberOption = { id: number; name: string; email?: string };

export type MeetingImportSourceKind = "inbox" | "meeting" | "paste";

export type MeetingImportExtractInput = {
  sourceText: string;
  sourceKind?: MeetingImportSourceKind;
  ownerEmail?: string;
  clients: MeetingImportClientOption[];
  members: MeetingImportMemberOption[];
  existingOpenTaskTitles: string[];
  todayIso: string;
  meetingSubject?: string;
  meetingDate?: string;
};

export type MeetingImportChecklistItem = MeetingTaskDraft & {
  localId: string;
  selected: boolean;
};

const MEETING_IMPORT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["meetingTitle", "tasks"],
  properties: {
    meetingTitle: { type: "string" },
    tasks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "description", "clientSiteId", "dueDate", "assigneeId", "status", "sourceLabel"],
        properties: {
          title: { type: "string", minLength: 1, maxLength: 160 },
          description: { type: "string" },
          clientSiteId: { type: "string" },
          dueDate: { type: "string" },
          assigneeId: { type: ["integer", "null"] },
          status: { type: "string", enum: ["todo", "in_progress", "blocked", "done"] },
          sourceLabel: { type: "string" },
        },
      },
    },
  },
} as const;

export const MEETING_IMPORT_RESPONSE_FORMAT = {
  type: "json_schema" as const,
  json_schema: {
    name: "neo_pulse_meeting_task_import",
    strict: true,
    schema: MEETING_IMPORT_JSON_SCHEMA,
  },
};

const AgentInputSchema = z.object({
  packetJson: z.string().min(2),
});

function formatSchemaError(err: z.ZodError): string {
  const parts = err.issues.slice(0, 4).map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "root";
    return `${path}: ${issue.message}`;
  });
  return `Meeting import JSON shape invalid (${parts.join("; ")}).`;
}

export function resolveImportedClientSiteId(
  raw: string,
  clients: MeetingImportClientOption[],
): string {
  const value = raw.trim();
  if (!value) return "";
  if (clients.some((c) => c.id === value)) return value;
  const byName = clients.find((c) => c.name.trim().toLowerCase() === value.toLowerCase());
  return byName?.id ?? "";
}

export function resolveImportedAssigneeId(
  raw: number | null | undefined,
  members: MeetingImportMemberOption[],
): number | null {
  if (raw == null || !Number.isFinite(raw)) return null;
  const id = Math.trunc(raw);
  return members.some((m) => m.id === id) ? id : null;
}

export function mapImportResponseToChecklist(
  model: MeetingTaskImportResponse,
  clients: MeetingImportClientOption[],
  members: MeetingImportMemberOption[],
): MeetingImportChecklistItem[] {
  return model.tasks.map((task, index) => ({
    ...task,
    title: task.title.trim(),
    description: (task.description ?? "").trim(),
    clientSiteId: resolveImportedClientSiteId(task.clientSiteId ?? "", clients),
    dueDate: (task.dueDate ?? "").trim(),
    assigneeId: resolveImportedAssigneeId(task.assigneeId, members),
    status: (task.status ?? "todo") as TaskStatus,
    sourceLabel: (task.sourceLabel ?? "").trim(),
    localId: `import-${index + 1}-${task.title.trim().slice(0, 24).replace(/\s+/g, "-").toLowerCase()}`,
    selected: true,
  }));
}

export const meetingTaskImportAgent = createPulseAgent({
  id: "tasks.meeting-import.extract",
  label: "Email & Meeting Task Extractor",
  category: "report",
  domain: "tasks",
  reason: "Extracts concrete actionable Manager Tasks that Sean needs to do from Gmail inbox emails and Gemini meeting transcripts.",
  temperature: 0.2,
  responseFormat: MEETING_IMPORT_RESPONSE_FORMAT,
  inputSchema: AgentInputSchema,
  outputSchema: MeetingTaskImportResponseSchema,
  buildSystemPrompt: () =>
    [
      "ROLE: You infer concrete, actionable tasks for Sean Craig (sean@neodigital.ca, SEO, websites, Neo Pulse, reporting, tracking, and technical lead at Neo Digital) from Gmail emails, Gemini meeting notes, and transcripts.",
      "Return one JSON object only with keys meetingTitle and tasks.",
      "INFERENCE & OWNERSHIP RULES (mandatory):",
      "- INFER implied tasks for Sean from context, do NOT wait for literal commands like 'Sean, please do X'. Read between the lines:",
      "  * Vendor/support answers (e.g. Promptwatch explaining how to enable a toggle or feature) -> infer the concrete implementation/test task Sean should do.",
      "  * Client messages, edits, feedback, or questions -> infer the specific deliverable, edit, check, or reply task for Sean.",
      "  * Forwarded emails or digests sent to Sean -> infer which items fall under Sean's technical, SEO, website, form/tracking, reporting, Neo Pulse, or hiring review scope.",
      "  * Meeting notes & transcripts -> infer Sean's tasks from [Sean] / [Sean Craig] next steps AND from technical/SEO/Pulse/website/reporting discussions that clearly fall on Sean's plate.",
      "- Exclude tasks explicitly owned solely by another teammate for non-Sean work (e.g. [Bob] booking a dinner, [Matt] paying a bill, [Colby] doing separate Odd Job Digital ad management).",
      "- Skip pure spam, password resets, calendar RSVPs, and blank messages with zero substance. Return [] ONLY when there is genuinely nothing Sean can act on.",
      "- Merge duplicate mentions into one concrete task.",
      "- title: short imperative (max 160 chars). description: concise context to act immediately without reopening the email or transcript.",
      "- sourceLabel: short source tag (sender or email subject when scanning inbox, empty string for a single meeting).",
      `- clientSiteId: must be an id from the provided client roster, or empty string when general. Use ${NEO_PULSE_DEV_SITE_ID} for ${NEO_PULSE_DEV_SITE_NAME} / internal tooling / Pulse product work. Match client domains/names accurately (e.g. kwbllp.com -> KWB, shutterspot.com -> Blind Spot). Never invent client ids or names.`,
      "- assigneeId: set to Sean's numeric member id from the provided team members.",
      "- dueDate: YYYY-MM-DD when a date is clear. Resolve relative dates (Friday, next week) against today's ISO date. Empty string when unknown.",
      "- status: todo unless the source clearly says blocked or in progress.",
      "- Skip tasks already covered by existing open task titles unless new scope is requested.",
      "No markdown. No em dashes. No invented metrics or clients.",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      "Grounded email/meeting task-import packet JSON:",
      input.packetJson,
      "Extract the meetingTitle and tasks JSON now.",
    ].join("\n"),
});

export async function extractTasksFromMeetingNotes(args: {
  input: MeetingImportExtractInput;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<{ meetingTitle: string; items: MeetingImportChecklistItem[] }> {
  const text = args.input.sourceText.trim();
  if (!text) {
    throw new Error("Paste notes or load Gmail first.");
  }
  const packet = {
    todayIso: args.input.todayIso,
    sourceKind: args.input.sourceKind ?? "meeting",
    ownerEmail: args.input.ownerEmail?.trim() || "sean@neodigital.ca",
    meetingSubject: args.input.meetingSubject?.trim() || "",
    meetingDate: args.input.meetingDate?.trim() || "",
    clients: args.input.clients,
    members: args.input.members,
    existingOpenTaskTitles: args.input.existingOpenTaskTitles,
    neoPulseSiteId: NEO_PULSE_DEV_SITE_ID,
    neoPulseSiteName: NEO_PULSE_DEV_SITE_NAME,
    sourceText: text,
  };
  try {
    const model = await meetingTaskImportAgent.run(
      { packetJson: JSON.stringify(packet) },
      {
        apiKey: args.apiKey,
        temperature: 0.2,
        signal: args.signal,
      },
    );
    const items = mapImportResponseToChecklist(model, args.input.clients, args.input.members);
    return {
      meetingTitle: model.meetingTitle.trim(),
      items,
    };
  } catch (err) {
    if (err instanceof z.ZodError) {
      throw new Error(formatSchemaError(err));
    }
    throw err;
  }
}
