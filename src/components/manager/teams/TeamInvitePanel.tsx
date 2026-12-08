import { useCallback, useState } from "react";
import {
  SETTINGS_STUDIO_DESC_CLASS,
  SETTINGS_STUDIO_PANEL_CLASS,
  SETTINGS_STUDIO_PANEL_TITLE_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";
import { useTeam } from "@/contexts/TeamContext";
import { addJobTitlePreset, addTeamMember } from "@/lib/teams-api";
import { useTeamPermission } from "@/hooks/use-team-permission";
import { ACCESS_ROLE_OPTIONS, DEFAULT_OWNER_JOB_TITLE } from "@/lib/teams-types";
import { TeamJobTitleField } from "@/components/manager/teams/TeamJobTitleField";
import { Button, Field, SelectField } from "@/ui";

export function TeamInvitePanel() {
  const { activeTeam, jobTitlePresets, refreshMembers } = useTeam();
  const { canWrite } = useTeamPermission();
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [accessRole, setAccessRole] = useState<(typeof ACCESS_ROLE_OPTIONS)[number]["value"]>("admin");
  const [jobTitle, setJobTitle] = useState(DEFAULT_OWNER_JOB_TITLE);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const handleAdd = useCallback(async () => {
    if (!activeTeam) return;
    setSaving(true);
    setStatus(null);
    try {
      const trimmedEmail = email.trim();
      const trimmedPassword = password.trim();
      const trimmedJobTitle = jobTitle.trim();
      const r = await addTeamMember(activeTeam.id, {
        email: trimmedEmail,
        accessRole,
        jobTitle: trimmedJobTitle,
        displayName: displayName.trim() || undefined,
        password: trimmedPassword,
      });
      if (!r.ok) {
        setStatus({ ok: false, message: r.error || "Could not add member." });
        return;
      }
      if (!jobTitlePresets.some((p) => p.title === trimmedJobTitle)) {
        await addJobTitlePreset(activeTeam.id, trimmedJobTitle);
      }
      setEmail("");
      setDisplayName("");
      setPassword("");
      setStatus({ ok: true, message: `Added ${trimmedEmail} as ${accessRole}.` });
      await refreshMembers();
    } catch {
      setStatus({ ok: false, message: "Request failed." });
    } finally {
      setSaving(false);
    }
  }, [activeTeam, email, displayName, password, accessRole, jobTitle, jobTitlePresets, refreshMembers]);

  if (!activeTeam || !canWrite("teams")) return null;

  return (
    <section className={SETTINGS_STUDIO_PANEL_CLASS} aria-label="Add member">
      <h2 className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>Add member</h2>
      <p className={SETTINGS_STUDIO_DESC_CLASS}>
        Creates the account and adds them to the team. No email is sent.
      </p>
      <div className={SETTINGS_STUDIO_SUBPANEL_CLASS}>
        <div className="grid gap-2 lg:grid-cols-2">
          <Field
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="Email"
            placeholder="Email"
          />
          <Field
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            aria-label="Display name"
            placeholder="Display name"
          />
          <Field
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-label="Password"
            placeholder="Password"
            autoComplete="new-password"
          />
          <SelectField
            placeholder="Access role"
            value={accessRole}
            onValueChange={(v) => setAccessRole(v as typeof accessRole)}
            options={ACCESS_ROLE_OPTIONS}
            width="full"
          />
          <TeamJobTitleField
            value={jobTitle}
            onChange={setJobTitle}
            presets={jobTitlePresets}
          />
          <Button
            variant="run"
            type="button"
            disabled={saving || !email.trim() || !password.trim() || !jobTitle.trim()}
            onClick={() => void handleAdd()}
          >
            {saving ? "Adding…" : "Add member"}
          </Button>
        </div>
        {status ? (
          <p className={`min-h-6 text-base ${status.ok ? "text-white" : "text-ui-danger-hover"}`}>
            {status.message}
          </p>
        ) : (
          <p className="min-h-6 text-base" aria-hidden>
            {" "}
          </p>
        )}
      </div>
    </section>
  );
}
