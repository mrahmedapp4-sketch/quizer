import { LEAVE_REASONS, type CheatAlert, type GuardReport, type LeaveReason } from "@shared/anti-cheat";

// A page refresh looks exactly like closing the page. Wait this long for the
// student to come back before telling the teacher.
const CLOSE_GRACE_MS = 10_000;
// If the teacher forgets to end the session, stop watching after this long
// without a new question, so no siren goes off at a student's home at night.
const IDLE_STOP_MS = 2 * 60 * 60 * 1000;
const MAX_ALERTS = 300;

type Options = {
  /** Current name, or null if the account was removed/hidden from the class. */
  getStudentName: (studentId: number) => Promise<string | null>;
  onNewAlert: (alert: CheatAlert) => void;
  onAlertsChanged: () => void;
  onIdleStop: () => void;
};

export function parseGuardReport(body: any): GuardReport | null {
  const ms = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);
  if (body?.event !== "leave" && body?.event !== "return") return null;
  if (typeof body.id !== "string" || !/^[\w-]{6,40}$/.test(body.id)) return null;
  if (!LEAVE_REASONS.includes(body.reason)) return null;
  return {
    event: body.event,
    id: body.id,
    studentId: Number(body.studentId),
    reason: body.reason,
    agoMs: ms(body.agoMs),
    awayMs: ms(body.awayMs),
  };
}

/**
 * Tracks students leaving the quiz page. Watching is on only during a class:
 * from the teacher's first question until they end the session.
 */
export function createAntiCheat({ getStudentName, onNewAlert, onAlertsChanged, onIdleStop }: Options) {
  let enabled = true;
  /** When the current class started, or null between classes. */
  let liveSince: number | null = null;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  let alerts: CheatAlert[] = [];
  /** Leaves already dealt with, so a repeated report never alerts twice. */
  let handled = new Set<string>();
  const closing = new Map<string, ReturnType<typeof setTimeout>>();

  const isActive = () => enabled && liveSince !== null;

  const forgetClosing = () => {
    closing.forEach((timer) => clearTimeout(timer));
    closing.clear();
  };

  const stop = () => {
    clearTimeout(idleTimer);
    forgetClosing();
    liveSince = null;
  };

  const add = (alert: CheatAlert) => {
    alerts = [...alerts, alert].slice(-MAX_ALERTS);
    onNewAlert(alert);
    onAlertsChanged();
  };

  return {
    isActive,
    isEnabled: () => enabled,
    list: () => alerts,

    /** The teacher asked a question: the class is on. */
    classActivity() {
      if (liveSince === null) {
        liveSince = Date.now();
        handled = new Set();
        if (alerts.length) {
          alerts = [];
          onAlertsChanged();
        }
      }
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        stop();
        onIdleStop();
      }, IDLE_STOP_MS);
      idleTimer.unref();
    },

    endClass: stop,

    setEnabled(next: boolean) {
      enabled = next;
      if (!next) forgetClosing();
    },

    clear() {
      alerts = [];
      onAlertsChanged();
    },

    leave(student: { id: number; name: string }, report: GuardReport) {
      if (!isActive()) return;
      const key = `${student.id}:${report.id}`;
      if (handled.has(key)) return;
      handled.add(key);

      const leftAt = Date.now();
      const alertFor = (name: string, reason: LeaveReason): CheatAlert => ({
        id: key, studentId: student.id, name, reason, leftAt, returnedAt: null,
      });
      if (report.reason !== "closed") return add(alertFor(student.name, report.reason));

      const timer = setTimeout(async () => {
        const name = await getStudentName(student.id).catch(() => null);
        // Came back while the name was loading, or the class ended meanwhile.
        if (!closing.delete(key)) return;
        if (name && isActive()) add(alertFor(name, "closed"));
      }, CLOSE_GRACE_MS);
      timer.unref();
      closing.set(key, timer);
    },

    back(student: { id: number; name: string }, report: GuardReport) {
      const key = `${student.id}:${report.id}`;
      const timer = closing.get(key);
      if (timer) {
        clearTimeout(timer);
        closing.delete(key);
        return;
      }
      if (handled.has(key)) {
        const open = alerts.find((alert) => alert.id === key && alert.returnedAt === null);
        if (!open) return;
        const returnedAt = Date.now();
        alerts = alerts.map((alert) => (alert === open ? { ...alert, returnedAt } : alert));
        return onAlertsChanged();
      }

      // The leave itself never arrived (e.g. the student cut the internet
      // first). Report it now, but only if it happened during this class.
      const now = Date.now();
      const leftAt = now - report.agoMs;
      if (!isActive() || leftAt < liveSince!) return;
      handled.add(key);
      if (report.reason === "closed" && report.awayMs < CLOSE_GRACE_MS) return;
      add({
        id: key,
        studentId: student.id,
        name: student.name,
        reason: report.reason,
        leftAt,
        returnedAt: Math.min(now, leftAt + report.awayMs),
      });
    },
  };
}
