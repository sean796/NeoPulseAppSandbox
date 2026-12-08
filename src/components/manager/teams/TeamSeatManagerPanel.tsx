import { useState } from "react";
import {
  SETTINGS_STUDIO_DESC_CLASS,
  SETTINGS_STUDIO_PANEL_CLASS,
  SETTINGS_STUDIO_PANEL_TITLE_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";
import { useTeam } from "@/contexts/TeamContext";
import { TeamMemberProfilePanel } from "@/components/manager/teams/TeamMemberProfilePanel";
import type { TeamMember } from "@/lib/teams-types";
import { cn } from "@/lib/utils";
import { Button } from "@/ui";

const MEMBER_GRID_CLASS =
  "grid w-full min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.2fr)_auto_auto] items-center gap-x-4 gap-y-2 px-3 sm:gap-x-6";

const MEMBER_HEADER_CLASS = "text-base font-semibold uppercase tracking-wider text-zinc-400";

export function TeamSeatManagerPanel() {
  const { activeTeam, members, refreshMembers } = useTeam();
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);

  if (!activeTeam) return null;

  const selectedMember = members.find((m) => m.userId === selectedUserId) ?? null;

  return (
    <section className={SETTINGS_STUDIO_PANEL_CLASS} aria-label="Members">
      <h2 className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>Members</h2>

      {members.length === 0 ? (
        <p className={SETTINGS_STUDIO_DESC_CLASS}>No members yet.</p>
      ) : (
        <div className={SETTINGS_STUDIO_SUBPANEL_CLASS} role="table" aria-label="Team members">
          <div className={cn(MEMBER_GRID_CLASS, "h-11")} role="row">
            <span className={MEMBER_HEADER_CLASS} role="columnheader">
              Name
            </span>
            <span className={MEMBER_HEADER_CLASS} role="columnheader">
              Job title
            </span>
            <span className={MEMBER_HEADER_CLASS} role="columnheader">
              Email
            </span>
            <span className={MEMBER_HEADER_CLASS} role="columnheader">
              Role
            </span>
            <span className="sr-only" role="columnheader">
              Actions
            </span>
          </div>
          {members.map((member) => (
            <MemberRow
              key={member.userId}
              member={member}
              expanded={selectedUserId === member.userId}
              onToggle={() => setSelectedUserId((id) => (id === member.userId ? null : member.userId))}
            />
          ))}
        </div>
      )}

      {selectedMember ? (
        <TeamMemberProfilePanel
          member={selectedMember}
          onClose={() => setSelectedUserId(null)}
          onSaved={() => void refreshMembers()}
        />
      ) : null}
    </section>
  );
}

function MemberRow({
  member,
  expanded,
  onToggle,
}: {
  member: TeamMember;
  expanded: boolean;
  onToggle: () => void;
}) {
  const name = member.displayName || member.email;
  const jobTitle = member.jobTitle || "No job title";

  return (
    <div className={cn(MEMBER_GRID_CLASS, "min-h-11 bg-zinc-950 py-1")} role="row">
      <p className="min-w-0 break-words text-base text-white" role="cell">
        {name}
      </p>
      <p className="min-w-0 break-words text-base text-white" role="cell">
        {jobTitle}
      </p>
      <p className="min-w-0 break-words text-base text-white" role="cell">
        {member.email}
      </p>
      <p className="min-w-0 break-words text-base capitalize text-white" role="cell">
        {member.accessRole}
      </p>
      <Button type="button" onClick={onToggle} role="cell">
        {expanded ? "Close profile" : "View profile"}
      </Button>
    </div>
  );
}
