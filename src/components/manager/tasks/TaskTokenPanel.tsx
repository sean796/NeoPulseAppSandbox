import React, { useEffect, useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui";
import { revokeTaskToken, rotateTaskToken } from "@/lib/tasks-api-projects";
import type { TaskTokenMeta, TaskVisibility, TeamTask } from "@/lib/tasks-types";
import { useAuth } from "@/contexts/AuthContext";

type TaskTokenPanelProps = {
  teamId: number;
  task: TeamTask;
  onChangeVisibility?: (visibility: TaskVisibility) => Promise<void>;
};

export function TaskTokenPanel({
  teamId,
  task,
  onChangeVisibility,
}: TaskTokenPanelProps): React.ReactElement {
  const { user } = useAuth();
  const [tokenMeta, setTokenMeta] = useState<TaskTokenMeta | null>(task.taskToken ?? null);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<TaskVisibility>(task.visibility ?? "private");
  const [busy, setBusy] = useState<"rotate" | "revoke" | "visibility" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setTokenMeta(task.taskToken ?? null);
    setVisibility(task.visibility ?? "private");
    setRevealedToken(null);
    setError(null);
    setCopied(false);
  }, [task.id, task.taskToken, task.visibility]);

  const isOwner = Boolean(user?.id && task.ownerUserId && user.id === task.ownerUserId);

  const handleRotate = async () => {
    setBusy("rotate");
    setError(null);
    setCopied(false);
    try {
      const res = await rotateTaskToken(teamId, task.id);
      if (!res.ok || !res.token) {
        setError(res.error ?? "Failed to rotate task token.");
        return;
      }
      setRevealedToken(res.token);
      setTokenMeta(res.taskToken ?? null);
    } finally {
      setBusy(null);
    }
  };

  const handleRevoke = async () => {
    setBusy("revoke");
    setError(null);
    try {
      const res = await revokeTaskToken(teamId, task.id);
      if (!res.ok) {
        setError(res.error ?? "Failed to revoke task token.");
        return;
      }
      setTokenMeta(null);
      setRevealedToken(null);
    } finally {
      setBusy(null);
    }
  };

  const handleVisibilityChange = async (next: string) => {
    const val: TaskVisibility = next === "shared" ? "shared" : "private";
    setVisibility(val);
    if (!onChangeVisibility) return;
    setBusy("visibility");
    setError(null);
    try {
      await onChangeVisibility(val);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-2 bg-zinc-900 p-2.5 text-base" aria-label="Task profile token">
      <div className="flex h-8 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {visibility === "private" ? (
            <Lock className="h-4 w-4 shrink-0 text-[#84bd00]" aria-hidden />
          ) : (
            <ShieldCheck className="h-4 w-4 shrink-0 text-cyan-400" aria-hidden />
          )}
          <span className="truncate font-semibold text-zinc-100">
            {tokenMeta ? `${tokenMeta.tokenPrefix}...` : "No active token"}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {isOwner && onChangeVisibility ? (
            <Select
              value={visibility}
              onValueChange={(v) => void handleVisibilityChange(v)}
              disabled={busy !== null}
            >
              <SelectTrigger
                aria-label="Task visibility"
                className="h-8 w-28 rounded-none border-0 bg-black px-2.5 text-base text-zinc-100 [&>span]:line-clamp-none whitespace-nowrap"
              >
                <SelectValue placeholder="Visibility" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="private">Private</SelectItem>
                <SelectItem value="shared">Shared</SelectItem>
              </SelectContent>
            </Select>
          ) : (
            <span className="inline-flex h-8 w-24 shrink-0 items-center justify-center bg-black text-base text-zinc-300">
              {visibility === "private" ? "Private" : "Shared"}
            </span>
          )}

          {isOwner ? (
            <>
              <span className="inline-flex w-24 shrink-0 [&>button]:w-full">
                <Button
                  variant="tool"
                  onClick={() => void handleRotate()}
                  disabled={busy !== null}
                >
                  {busy === "rotate" ? "Rotating" : tokenMeta ? "Rotate" : "Create"}
                </Button>
              </span>
              {tokenMeta ? (
                <span className="inline-flex w-24 shrink-0 [&>button]:w-full">
                  <Button
                    variant="danger"
                    onClick={() => void handleRevoke()}
                    disabled={busy !== null}
                  >
                    {busy === "revoke" ? "Revoking" : "Revoke"}
                  </Button>
                </span>
              ) : null}
            </>
          ) : null}
        </div>
      </div>

      {revealedToken ? (
        <div className="flex h-8 items-center gap-2">
          <input
            readOnly
            aria-label="New task token"
            value={revealedToken}
            onFocus={(e) => e.currentTarget.select()}
            className="h-8 min-w-0 flex-1 rounded-none border-0 bg-black px-2.5 text-base text-zinc-100"
          />
          <span className="inline-flex w-20 shrink-0 [&>button]:w-full">
            <Button
              variant="quiet"
              onClick={() => {
                void navigator.clipboard.writeText(revealedToken);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </Button>
          </span>
        </div>
      ) : null}

      {error ? <p className="truncate text-base text-red-400">{error}</p> : null}
    </div>
  );
}
