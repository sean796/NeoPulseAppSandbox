import { TeamAgenciesPanel } from "@/components/manager/teams/TeamAgenciesPanel";
import { TeamWorkspacePanel } from "@/components/manager/teams/TeamWorkspacePanel";
import { TeamSeatManagerPanel } from "@/components/manager/teams/TeamSeatManagerPanel";
import { TeamInvitePanel } from "@/components/manager/teams/TeamInvitePanel";
import { TeamPendingInvitesPanel } from "@/components/manager/teams/TeamPendingInvitesPanel";
import { TeamMailTestPanel } from "@/components/manager/teams/TeamMailTestPanel";
import { CareerSubmissionsAdminPanel } from "@/components/careers/CareerSubmissionsAdminPanel";
import { useTeam } from "@/contexts/TeamContext";

export type UsersStudioSectionId =
  | "agencies"
  | "workspace"
  | "members"
  | "add-member"
  | "mail"
  | "applicants";

export type TeamsSettingsContentProps = {
  activeSection: UsersStudioSectionId;
};

export function TeamsSettingsContent({ activeSection }: TeamsSettingsContentProps) {
  const { activeTeam, teams } = useTeam();
  const hasTeam = teams.length > 0 && Boolean(activeTeam);

  if (activeSection === "agencies") {
    return <TeamAgenciesPanel />;
  }

  if (activeSection === "workspace") {
    return <TeamWorkspacePanel />;
  }

  if (activeSection === "members") {
    if (!hasTeam) return null;
    return (
      <>
        <TeamSeatManagerPanel />
        <TeamPendingInvitesPanel />
      </>
    );
  }

  if (activeSection === "add-member") {
    if (!hasTeam) return null;
    return <TeamInvitePanel />;
  }

  if (activeSection === "mail") {
    if (!hasTeam) return null;
    return <TeamMailTestPanel />;
  }

  return <CareerSubmissionsAdminPanel />;
}
