import { useCallback, useEffect, useState } from "react";

import { notify } from "@/lib/app-notifications";
import {
  SETTINGS_STUDIO_DESC_CLASS,
  SETTINGS_STUDIO_PANEL_TITLE_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";
import { useTeam } from "@/contexts/TeamContext";
import { addJobTitlePreset, updateTeamMember } from "@/lib/teams-api";
import { useTeamPermission } from "@/hooks/use-team-permission";
import { ACCESS_ROLE_OPTIONS, type TeamMember } from "@/lib/teams-types";
import { useAuth } from "@/contexts/AuthContext";
import { TeamJobTitleField } from "@/components/manager/teams/TeamJobTitleField";
import { Button, Field, SelectField, FloatingLabelTextarea } from "@/ui";

export type TeamMemberProfilePanelProps = {
  member: TeamMember;
  onClose: () => void;
  onSaved: () => void;
};

export function TeamMemberProfilePanel({ member, onClose, onSaved }: TeamMemberProfilePanelProps) {
  const { activeTeam, jobTitlePresets } = useTeam();
  const { canWrite, isOwner } = useTeamPermission();
  const { user } = useAuth();
  const isSelf = user?.id === member.userId;
  const canManageRoles = isOwner || activeTeam?.accessRole === "admin";
  const canEditRole = canManageRoles && member.accessRole !== "owner";
  const canEdit = canWrite("teams") || isSelf;

  const [displayName, setDisplayName] = useState(member.displayName);
  const [jobTitle, setJobTitle] = useState(member.jobTitle);
  const [accessRole, setAccessRole] = useState(member.accessRole);
  const [bio, setBio] = useState(member.profile?.bio ?? "");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const canSetPassword = (canWrite("teams") || isSelf) && !member.isBot;

  useEffect(() => {
    setDisplayName(member.displayName);
    setJobTitle(member.jobTitle);
    setAccessRole(member.accessRole);
    setBio(member.profile?.bio ?? "");
    setPassword("");
  }, [member]);

  const handleSave = useCallback(async () => {
    if (!activeTeam) return;
    setSaving(true);
    try {
      const trimmedPassword = password.trim();
      const trimmedJobTitle = jobTitle.trim();
      const r = await updateTeamMember(activeTeam.id, member.userId, {
        displayName: isSelf ? displayName.trim() : undefined,
        jobTitle: trimmedJobTitle,
        accessRole: canEditRole ? accessRole : undefined,
        profile: { bio: bio.trim() },
        password: trimmedPassword || undefined,
      });
      if (!r.ok) {
        notify.error(r.error || "Save failed");
        return;
      }
      if (trimmedJobTitle && !jobTitlePresets.some((p) => p.title === trimmedJobTitle)) {
        await addJobTitlePreset(activeTeam.id, trimmedJobTitle);
      }
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }, [activeTeam, member.userId, displayName, jobTitle, accessRole, bio, password, jobTitlePresets, isSelf, canEditRole, onSaved, onClose]);

  const handleRemove = useCallback(async () => {
    if (!activeTeam || !window.confirm("Remove this member from the team?")) return;
    const r = await updateTeamMember(activeTeam.id, member.userId, { remove: true });
    if (!r.ok) {
      notify.error(r.error || "Remove failed");
      return;
    }
    onSaved();
    onClose();
  }, [activeTeam, member.userId, onSaved, onClose]);

  return (
    <div className={SETTINGS_STUDIO_SUBPANEL_CLASS} aria-label="Member profile">
      <div className="flex flex-col gap-1">
        <h3 className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>Member profile</h3>
        <p className={SETTINGS_STUDIO_DESC_CLASS}>
          Job title appears on the team roster. Access role controls permissions.
        </p>
      </div>

      <div className="grid gap-2 lg:grid-cols-2">
        {isSelf ? (
          <Field
            placeholder="Display name"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            aria-label="Display name"
            disabled={!canEdit}
          />
        ) : (
          <p className="flex h-8 items-center text-base text-white">{member.displayName || member.email}</p>
        )}

        <p className="flex h-8 items-center text-base text-zinc-400">{member.email}</p>

        <TeamJobTitleField
          value={jobTitle}
          onChange={setJobTitle}
          presets={jobTitlePresets}
          disabled={!canEdit}
        />

        {canEditRole ? (
          <SelectField
            placeholder="Access role"
            value={accessRole}
            onValueChange={(v) => setAccessRole(v as typeof accessRole)}
            options={ACCESS_ROLE_OPTIONS}
            width="full"
          />
        ) : (
          <p className="flex h-8 items-center text-base capitalize text-white">{member.accessRole}</p>
        )}

        {canSetPassword ? (
          <Field
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-label="New password"
            placeholder="New password"
            autoComplete="new-password"
            disabled={!canEdit}
          />
        ) : null}
      </div>

      <FloatingLabelTextarea
        id={`member-bio-${member.userId}`}
        label="Bio"
        value={bio}
        onChange={(e) => setBio(e.target.value)}
        disabled={!canEdit}
        className="min-h-[6rem] rounded-none border-0 bg-zinc-900 text-base text-white"
      />

      <div className="flex flex-wrap gap-2">
        {canEdit ? (
          <Button variant="run" type="button" disabled={saving} onClick={() => void handleSave()}>
            {saving ? "Saving…" : "Save"}
          </Button>
        ) : null}
        <Button type="button" onClick={onClose}>
          Close
        </Button>
        {canEditRole ? (
          <Button type="button" onClick={() => void handleRemove()}>
            Remove
          </Button>
        ) : null}
      </div>
    </div>
  );
}
