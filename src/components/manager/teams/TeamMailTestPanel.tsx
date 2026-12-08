import { useCallback, useEffect, useState } from "react";
import {
  SETTINGS_STUDIO_DESC_CLASS,
  SETTINGS_STUDIO_PANEL_CLASS,
  SETTINGS_STUDIO_PANEL_TITLE_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/contexts/TeamContext";
import { sendTeamMailTest } from "@/lib/teams-api";
import { useTeamPermission } from "@/hooks/use-team-permission";
import { Button, Field } from "@/ui";

export function TeamMailTestPanel() {
  const { user } = useAuth();
  const { activeTeam } = useTeam();
  const { isOwner } = useTeamPermission();
  const [email, setEmail] = useState(user?.email ?? "");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    if (user?.email) {
      setEmail((prev) => prev || user.email);
    }
  }, [user?.email]);

  const handleSend = useCallback(async () => {
    if (!activeTeam || !email.trim()) return;
    setSending(true);
    setStatus(null);
    try {
      const result = await sendTeamMailTest(activeTeam.id, email.trim());
      if (result.ok) {
        const via = result.transport ? ` via ${result.transport}` : "";
        setStatus({ ok: true, message: `Test email sent to ${email.trim()}${via}.` });
        return;
      }
      setStatus({ ok: false, message: result.error || "Mail test failed." });
    } finally {
      setSending(false);
    }
  }, [activeTeam, email]);

  if (!activeTeam || !isOwner) return null;

  return (
    <section className={SETTINGS_STUDIO_PANEL_CLASS} aria-label="Mail test">
      <h2 className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>Mail test</h2>
      <p className={SETTINGS_STUDIO_DESC_CLASS}>
        Owner only. Sends a test message through WordPress mail.
      </p>
      <div className={SETTINGS_STUDIO_SUBPANEL_CLASS}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Field
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="Test email"
            placeholder="Test email"
          />
          <Button
            variant="run"
            type="button"
            disabled={sending || !email.trim()}
            onClick={() => void handleSend()}
          >
            {sending ? "Sending…" : "Send test"}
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
