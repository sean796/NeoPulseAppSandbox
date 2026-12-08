import { useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Briefcase,
  Building2,
  CloudUpload,
  Mail,
  UserPlus,
  Users,
} from "lucide-react";
import { TeamsSettingsContent, type UsersStudioSectionId } from "@/components/manager/TeamsSettingsContent";
import {
  SETTINGS_STUDIO_DOCK_ACTIVE_ROW_CLASS,
  SETTINGS_STUDIO_DOCK_CLASS,
  SETTINGS_STUDIO_DOCK_HEAD_CLASS,
  SETTINGS_STUDIO_DOCK_LIST_CLASS,
  SETTINGS_STUDIO_DOCK_ROW_CLASS,
  SETTINGS_STUDIO_MAIN_CLASS,
  SETTINGS_STUDIO_PANE_INSET_CLASS,
  SETTINGS_STUDIO_SHELL_OUTER_CLASS,
  SETTINGS_STUDIO_STACK_CLASS,
  settingsDockRowStripeClass,
} from "@/components/manager/settings/settings-studio-surfaces";
import { cn } from "@/lib/utils";

const USERS_DOCK_ITEMS: readonly {
  id: UsersStudioSectionId;
  label: string;
  icon: LucideIcon;
}[] = [
  { id: "agencies", label: "Agencies", icon: Building2 },
  { id: "workspace", label: "Workspace", icon: CloudUpload },
  { id: "members", label: "Members", icon: Users },
  { id: "add-member", label: "Add member", icon: UserPlus },
  { id: "mail", label: "Mail test", icon: Mail },
  { id: "applicants", label: "Applicants", icon: Briefcase },
];

/**
 * Users studio: dock + page body. No content header (matches Settings Studio).
 */
export function UsersTabContent() {
  const [activeSection, setActiveSection] = useState<UsersStudioSectionId>("agencies");

  return (
    <div
      className={cn(
        SETTINGS_STUDIO_SHELL_OUTER_CLASS,
        "flex h-full min-h-0 flex-1 flex-col overflow-hidden",
      )}
    >
      <div className="flex h-full min-h-0 flex-1 flex-row overflow-hidden">
        <aside
          className={SETTINGS_STUDIO_DOCK_CLASS}
          aria-label="Users"
          style={{ color: "#ffffff", WebkitTextFillColor: "#ffffff" }}
        >
          <div className={SETTINGS_STUDIO_DOCK_HEAD_CLASS}>Users</div>
          <nav className={SETTINGS_STUDIO_DOCK_LIST_CLASS} aria-label="Users sections">
            {USERS_DOCK_ITEMS.map((item, index) => {
              const Icon = item.icon;
              const active = item.id === activeSection;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={cn(
                    SETTINGS_STUDIO_DOCK_ROW_CLASS,
                    !active && settingsDockRowStripeClass(index),
                    active && SETTINGS_STUDIO_DOCK_ACTIVE_ROW_CLASS,
                  )}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setActiveSection(item.id)}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-left text-base font-medium">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>
        <div className={SETTINGS_STUDIO_MAIN_CLASS}>
          <div className={SETTINGS_STUDIO_PANE_INSET_CLASS}>
            <div className={cn(SETTINGS_STUDIO_STACK_CLASS, "min-h-0 flex-1")}>
              <TeamsSettingsContent activeSection={activeSection} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
