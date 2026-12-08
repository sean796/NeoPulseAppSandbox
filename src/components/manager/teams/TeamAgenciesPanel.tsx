import { useCallback, useState } from "react";
import { Plus } from "lucide-react";
import {
  SETTINGS_STUDIO_PANEL_CLASS,
  SETTINGS_STUDIO_PANEL_TITLE_CLASS,
  SETTINGS_STUDIO_ROW_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";
import { NewAgencyDialog } from "@/components/manager/teams/NewAgencyDialog";
import { useTeam } from "@/contexts/TeamContext";
import { cn } from "@/lib/utils";
import { Button } from "@/ui";

export function TeamAgenciesPanel() {
  const { teams, activeTeam, switchTeam, refresh } = useTeam();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [switchingId, setSwitchingId] = useState<number | null>(null);

  const handleSwitch = useCallback(
    async (teamId: number) => {
      if (activeTeam?.id === teamId) return;
      setSwitchingId(teamId);
      setSwitchError(null);
      try {
        const ok = await switchTeam(teamId);
        if (!ok) {
          setSwitchError("Could not switch agency.");
          return;
        }
        await refresh();
      } finally {
        setSwitchingId(null);
      }
    },
    [activeTeam?.id, refresh, switchTeam],
  );

  if (teams.length === 0) return null;

  return (
    <section className={SETTINGS_STUDIO_PANEL_CLASS} aria-label="Agencies">
      <div className="flex h-8 shrink-0 items-center gap-2">
        <h2 className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>Agencies</h2>
        <Button type="button" className="ml-auto shrink-0" onClick={() => setDialogOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden />
          New agency
        </Button>
      </div>
      <div className={SETTINGS_STUDIO_SUBPANEL_CLASS}>
        {teams.map((team) => {
          const active = activeTeam?.id === team.id;
          return (
            <div
              key={team.id}
              className={cn(
                SETTINGS_STUDIO_ROW_CLASS,
                active ? "bg-primary text-black" : "bg-zinc-950 text-white",
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{team.name}</p>
                <p className={cn("truncate text-base capitalize", active ? "text-black/80" : "text-zinc-400")}>
                  {team.accessRole}
                </p>
              </div>
              {active ? (
                <span className="shrink-0 text-base font-medium">Active</span>
              ) : (
                <Button
                  type="button"
                  disabled={switchingId === team.id}
                  onClick={() => void handleSwitch(team.id)}
                >
                  {switchingId === team.id ? "Switching…" : "Switch"}
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {switchError ? <p className="text-base text-ui-danger-hover">{switchError}</p> : null}
      <NewAgencyDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </section>
  );
}
