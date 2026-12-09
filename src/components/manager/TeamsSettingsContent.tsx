import { TeamAgenciesPanel } from "@/components/manager/teams/TeamAgenciesPanel";
import { TeamWorkspacePanel } from "@/components/manager/teams/TeamWorkspacePanel";
import { TeamSeatManagerPanel } from "@/components/manager/teams/TeamSeatManagerPanel";
import { TeamInvitePanel } from "@/components/manager/teams/TeamInvitePanel";
import { TeamPendingInvitesPanel } from "@/components/manager/teams/TeamPendingInvitesPanel";
import { TeamMailTestPanel } from "@/components/manager/teams/TeamMailTestPanel";
import { CareerSubmissionsAdminPanel } from "@/components/careers/CareerSubmissionsAdminPanel";
import { useTeam } from "@/contexts/TeamContext";

export function TeamsSettingsContent() {
  const { activeTeam, teams } = useTeam();
  const hasTeam = teams.length > 0 && Boolean(activeTeam);

  return (
    <>
      <TeamAgenciesPanel />
      <TeamWorkspacePanel />
      {hasTeam ? (
        <>
          <TeamSeatManagerPanel />
          <TeamPendingInvitesPanel />
          <TeamInvitePanel />
          <TeamMailTestPanel />
        </>
      ) : null}
      <CareerSubmissionsAdminPanel />
    </>
  );
}
