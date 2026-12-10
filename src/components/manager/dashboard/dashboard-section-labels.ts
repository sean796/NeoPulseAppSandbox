import type {
  ManagerSettingsClusterId,
  ManagerSettingsItemId,
} from "@/components/manager/manager-settings-cluster";

/** Full Dashboard cluster order (Properties + Settings dock). */
export const DASHBOARD_SECTION_ORDER: readonly ManagerSettingsClusterId[] = [
  "properties",
  "api-keys",
  "master-rules",
  "ai-generation",
  "decision-tree",
  "google",
  "pulse-host",
  "users",
  "agent-library",
  "skills-library",
  "changelog",
  "design",
] as const;

/** Settings studio left dock (excludes Properties). */
export const SETTINGS_DOCK_ORDER: readonly ManagerSettingsItemId[] = [
  "api-keys",
  "master-rules",
  "ai-generation",
  "decision-tree",
  "google",
  "pulse-host",
  "users",
  "agent-library",
  "skills-library",
  "changelog",
  "design",
] as const;

export const DASHBOARD_SECTION_LABELS: Record<ManagerSettingsClusterId, string> = {
  properties: "Properties",
  "api-keys": "API Keys",
  "master-rules": "Master Rules",
  "ai-generation": "AI & Models",
  "decision-tree": "Decision Tree",
  google: "Google Services",
  "pulse-host": "Pulse Host",
  users: "Users",
  "agent-library": "Agent Library",
  "skills-library": "Skills Library",
  changelog: "Changelog",
  design: "Design",
};
