import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import type { ContextIndexEntry } from "@/lib/context-index/build-context-index";

export interface ContextIndexScoredEntry extends ContextIndexEntry {
  lastScore: number | null;
}

export interface ContextIndexListPayload {
  ok: boolean;
  entries: ContextIndexScoredEntry[];
  error?: string;
}

export interface ContextIndexRetrievePayload {
  ok: boolean;
  matches: ContextIndexEntry[];
  error?: string;
}

export interface ContextIndexRunRecord {
  task: string;
  loadedIds: string[];
  score: number;
  createdAt: string;
}

export interface ContextIndexRecordRunPayload {
  ok: boolean;
  run: ContextIndexRunRecord;
  error?: string;
}

export async function fetchContextIndex(): Promise<ContextIndexScoredEntry[]> {
  const res = await fetch(backendApiUrl("/context-index"), {
    method: "GET",
    credentials: "include",
    headers: neoPulseApiHeaders(),
  });
  const data = (await res.json()) as ContextIndexListPayload;
  if (!res.ok || !data.ok) {
    throw new Error(data.error ?? `Context index ${res.status}`);
  }
  return data.entries;
}

export async function retrieveContextIndex(
  task: string,
): Promise<{ matches: ContextIndexEntry[]; error?: string }> {
  const res = await fetch(backendApiUrl("/context-index/retrieve"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ task }),
  });
  const data = (await res.json()) as ContextIndexRetrievePayload;
  if (!res.ok || !data.ok) {
    throw new Error(data.error ?? `Context retrieve failed (${res.status})`);
  }
  return { matches: data.matches, error: data.error };
}

export async function recordContextIndexRun(input: {
  task: string;
  loadedIds: string[];
  score: number;
}): Promise<ContextIndexRunRecord> {
  const res = await fetch(backendApiUrl("/context-index/runs"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(input),
  });
  const data = (await res.json()) as ContextIndexRecordRunPayload;
  if (!res.ok || !data.ok) {
    throw new Error(data.error ?? `Record run failed (${res.status})`);
  }
  return data.run;
}
