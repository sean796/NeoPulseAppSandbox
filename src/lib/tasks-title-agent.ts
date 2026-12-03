/**
 * OpenRouter agent that generates a concise card title when multiple items/subtasks
 * are saved together as one combined Task Studio card.
 */

import { z } from "zod";
import { createPulseAgent } from "@/lib/agent-pipeline";

export const TaskCombinedTitleOutputSchema = z.object({
  title: z.string().min(3).max(72),
});

export const TASK_COMBINED_TITLE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title"],
  properties: {
    title: { type: "string", minLength: 3, maxLength: 72 },
  },
} as const;

export const TASK_COMBINED_TITLE_RESPONSE_FORMAT = {
  type: "json_schema" as const,
  json_schema: {
    name: "neo_pulse_combined_task_title",
    strict: true,
    schema: TASK_COMBINED_TITLE_JSON_SCHEMA,
  },
};

const TaskCombinedTitleInputSchema = z.object({
  items: z.array(z.string().min(1)).min(1),
  notesBrief: z.string().optional(),
  clientNames: z.array(z.string()).optional(),
});

export const taskCombinedTitleAgent = createPulseAgent({
  id: "tasks.studio.combined-title",
  label: "Task Studio Combined Card Title Writer",
  category: "meta",
  domain: "reporting",
  reason:
    "Synthesizes a concise parent card title from multiple subtasks combined in Task Studio.",
  temperature: 0.3,
  responseFormat: TASK_COMBINED_TITLE_RESPONSE_FORMAT,
  inputSchema: TaskCombinedTitleInputSchema,
  outputSchema: TaskCombinedTitleOutputSchema,
  buildSystemPrompt: () =>
    [
      "ROLE: Senior digital agency project manager and AISEO strategist.",
      "Return one JSON object only: {\"title\": \"...\"}.",
      "CONTRACT: Write ONE short, clear, scannable task card title (3 to 7 words, max 72 characters) that captures the shared theme of all items combined into this card.",
      "STYLE: Plain Title Case. No quotes, no markdown, no em dashes, no trailing period, no bullet characters. Never paste or list every item verbatim; synthesize the common workstream cleanly.",
      "Preserve exact client or product names when relevant (Neo Pulse, Blind Magic, Blind Spot, Custom Shades of London, In the Shade, Interiors by Laura).",
    ].join(" "),
  buildUserPrompt: (input) =>
    [
      "Combined items inside this single task card:",
      ...input.items.map((item, idx) => `${idx + 1}. ${item.trim()}`),
      input.clientNames && input.clientNames.length > 0
        ? `Clients: ${input.clientNames.join(", ")}`
        : "Clients: none specified",
      input.notesBrief?.trim() ? `Notes: ${input.notesBrief.trim()}` : "",
      "Return the single concise card title JSON now.",
    ]
      .filter(Boolean)
      .join("\n"),
});

export async function generateCombinedTaskTitle(args: {
  items: string[];
  notesBrief?: string;
  clientNames?: string[];
  signal?: AbortSignal;
}): Promise<string> {
  const cleaned = args.items.map((s) => s.trim()).filter(Boolean);
  if (cleaned.length === 0) {
    throw new Error("At least one task item is required to generate a title.");
  }
  const result = await taskCombinedTitleAgent.run(
    {
      items: cleaned,
      notesBrief: args.notesBrief?.trim() || undefined,
      clientNames: args.clientNames?.map((s) => s.trim()).filter(Boolean),
    },
    {
      temperature: 0.3,
      signal: args.signal,
    },
  );
  const title = result.title.trim();
  if (!title) {
    throw new Error("AI returned an empty task title.");
  }
  return title;
}
