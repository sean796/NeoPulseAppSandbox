import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { fetchTeamMembers } from "@/lib/teams-api";
import type { TeamMember } from "@/lib/teams-types";
import { BULK_HEADER_SELECT_TRIGGER } from "@/components/keyword-research/bulk/bulk-workspace-header-styles";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui";
import { cn } from "@/lib/utils";

const FLO_EMAIL = "pulse@neodigital.ca";

type UserOption = {
  email: string;
  label: string;
};

function labelFor(displayName: string | undefined, email: string): string {
  const name = (displayName || "").trim();
  return name || email;
}

export function LoggedInAsSelect() {
  const { user, activeTeam, login } = useAuth();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const teamId = activeTeam?.id ?? null;

  useEffect(() => {
    if (!teamId) {
      setMembers([]);
      return;
    }
    let cancelled = false;
    void fetchTeamMembers(teamId)
      .then((rows) => {
        if (!cancelled) setMembers(rows);
      })
      .catch(() => {
        if (!cancelled) setMembers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [teamId]);

  const currentEmail = (user?.email || "").trim().toLowerCase();

  const options = useMemo<UserOption[]>(() => {
    const byEmail = new Map<string, UserOption>();
    for (const member of members) {
      const email = (member.email || "").trim().toLowerCase();
      if (!email || member.isBot || email === FLO_EMAIL) continue;
      byEmail.set(email, { email, label: labelFor(member.displayName, email) });
    }
    if (currentEmail && currentEmail !== FLO_EMAIL && !byEmail.has(currentEmail)) {
      byEmail.set(currentEmail, {
        email: currentEmail,
        label: labelFor(user?.displayName, currentEmail),
      });
    }
    return Array.from(byEmail.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [members, currentEmail, user?.displayName]);

  const handleChange = async (nextEmail: string) => {
    const normalized = nextEmail.trim().toLowerCase();
    if (!normalized || normalized === currentEmail || switching) return;
    setError(null);
    setSwitching(true);
    try {
      const res = await login(normalized);
      if (!res.ok) {
        setError(res.error || "Could not switch user");
      }
    } catch {
      setError("Could not switch user");
    } finally {
      setSwitching(false);
    }
  };

  return (
    <div className="ml-auto flex h-8 shrink-0 items-center gap-2">
      <span
        className={cn(
          "w-[7.5rem] shrink-0 truncate text-right text-base",
          error ? "text-destructive" : "text-muted-foreground",
        )}
        role={error ? "alert" : undefined}
        title={error ?? undefined}
      >
        {error ?? "Logged in as"}
      </span>
      <Select
        value={currentEmail}
        onValueChange={(value) => void handleChange(value)}
        disabled={switching || options.length === 0}
      >
        <SelectTrigger
          aria-label="Logged in as"
          className={cn(BULK_HEADER_SELECT_TRIGGER, "w-[11rem] shrink-0")}
        >
          <SelectValue placeholder="Logged in as" />
        </SelectTrigger>
        <SelectContent className="z-[100]">
          {options.map((opt) => (
            <SelectItem key={opt.email} value={opt.email}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
