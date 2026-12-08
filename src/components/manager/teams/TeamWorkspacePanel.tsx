import { useCallback, useEffect, useState } from "react";
import { CloudUpload } from "lucide-react";
import { notify } from "@/lib/app-notifications";
import {
  SETTINGS_STUDIO_DESC_CLASS,
  SETTINGS_STUDIO_PANEL_CLASS,
  SETTINGS_STUDIO_PANEL_TITLE_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";
import { useTeam } from "@/contexts/TeamContext";
import { createTeam, importBrowserSnapshotToTeam, updateTeam } from "@/lib/teams-api";
import {
  DEFAULT_OWNER_JOB_TITLE,
  DEFAULT_TEAM_NAME,
} from "@/lib/teams-types";
import {
  collectManagerCloudSettingsSnapshot,
  NEO_PULSE_LLM_MAX_TOKENS_KEY,
  NEO_PULSE_LLM_TEMPERATURE_KEY,
  NEO_PULSE_LLM_TOP_P_KEY,
  readStoredLlmModelForIndex,
  readStoredLlmNumberForIndex,
} from "@/lib/manager-cloud-settings-snapshot";
import { DEFAULT_SETTINGS } from "@/lib/optimization-settings-defaults";
import { useTeamPermission } from "@/hooks/use-team-permission";
import { Button, Field } from "@/ui";

export function TeamWorkspacePanel() {
  const { activeTeam, teams, refresh, setActiveTeamLocal } = useTeam();
  const { canWrite, isOwner } = useTeamPermission();
  const [nameDraft, setNameDraft] = useState(DEFAULT_TEAM_NAME);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    setNameDraft(activeTeam?.name ?? DEFAULT_TEAM_NAME);
  }, [activeTeam?.name]);

  const handleSaveName = useCallback(async () => {
    if (!activeTeam) return;
    setSaving(true);
    try {
      const r = await updateTeam(activeTeam.id, { name: nameDraft.trim() });
      if (!r.ok) {
        notify.error(r.error || "Save failed");
        return;
      }
      if (r.team) setActiveTeamLocal(r.team);
      await refresh();
    } finally {
      setSaving(false);
    }
  }, [activeTeam, nameDraft, refresh, setActiveTeamLocal]);

  const handleCreate = useCallback(async () => {
    setCreating(true);
    try {
      const r = await createTeam({
        name: nameDraft.trim() || DEFAULT_TEAM_NAME,
        jobTitle: DEFAULT_OWNER_JOB_TITLE,
      });
      if (!r.ok) {
        notify.error(r.error || "Could not create team");
        return;
      }
      await refresh();
    } finally {
      setCreating(false);
    }
  }, [nameDraft, refresh]);

  const handleImport = useCallback(async () => {
    if (!activeTeam) return;
    setImporting(true);
    try {
      const snapshot = collectManagerCloudSettingsSnapshot(
        {},
        {
          selectedModel: readStoredLlmModelForIndex(DEFAULT_SETTINGS.model),
          temperature: readStoredLlmNumberForIndex(NEO_PULSE_LLM_TEMPERATURE_KEY, 1.57),
          maxTokens: readStoredLlmNumberForIndex(NEO_PULSE_LLM_MAX_TOKENS_KEY, 5000000),
          topP: readStoredLlmNumberForIndex(NEO_PULSE_LLM_TOP_P_KEY, 0.9),
        },
      );
      const r = await importBrowserSnapshotToTeam(activeTeam.id, snapshot);
      if (!r.ok) {
        notify.error(r.error || "Import failed");
        return;
      }
    } finally {
      setImporting(false);
    }
  }, [activeTeam]);

  if (teams.length === 0) {
    return (
      <section className={SETTINGS_STUDIO_PANEL_CLASS} aria-label="Agency workspace">
        <h2 className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>Agency workspace</h2>
        <p className={SETTINGS_STUDIO_DESC_CLASS}>
          Shared workspace for your agency. Settings sync to neodigital.ca.
        </p>
        <div className={SETTINGS_STUDIO_SUBPANEL_CLASS}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Field
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="Agency name"
              aria-label="Agency name"
            />
            <Button variant="run" type="button" disabled={creating} onClick={() => void handleCreate()}>
              {creating ? "Creating…" : "Create agency"}
            </Button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className={SETTINGS_STUDIO_PANEL_CLASS} aria-label="Agency workspace">
      <div className="flex h-8 shrink-0 items-center gap-2">
        <h2 className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>Agency workspace</h2>
        {activeTeam && canWrite("teams") ? (
          <Button
            type="button"
            className="ml-auto shrink-0"
            disabled={importing}
            onClick={() => void handleImport()}
          >
            <CloudUpload className="h-4 w-4" aria-hidden />
            {importing ? "Importing…" : "Import from this browser"}
          </Button>
        ) : null}
      </div>
      <p className={SETTINGS_STUDIO_DESC_CLASS}>
        Shared workspace for your agency. Settings sync to neodigital.ca.
        {activeTeam ? ` Active: ${activeTeam.name}.` : ""}
      </p>
      {canWrite("teams") ? (
        <div className={SETTINGS_STUDIO_SUBPANEL_CLASS}>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Field
              placeholder="Agency name"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              aria-label="Agency name"
              disabled={!isOwner}
            />
            <Button
              variant="run"
              type="button"
              disabled={saving || !activeTeam}
              onClick={() => void handleSaveName()}
            >
              {saving ? "Saving…" : "Save"}
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
