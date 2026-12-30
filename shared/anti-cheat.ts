/**
 * Why a student counted as having left the quiz page.
 * hidden: switched tab/app, went to the home screen, or the screen locked.
 * unfocused: page still visible, but another window/app is being used
 *            (split screen, floating window, notification shade).
 * closed: closed the page or navigated away from it.
 */
export const LEAVE_REASONS = ["hidden", "unfocused", "closed", "logout"] as const;
export type LeaveReason = (typeof LEAVE_REASONS)[number];

export const LEAVE_LABELS: Record<LeaveReason, string> = {
  hidden: "خرج من الصفحة",
  unfocused: "فتح حاجة تانية فوق الصفحة أو جنبها",
  closed: "قفل الصفحة",
  logout: "سجّل خروج من حسابه",
};

export type CheatAlert = {
  id: string;
  studentId: number;
  name: string;
  reason: LeaveReason;
  /** Server clock, ms since epoch. */
  leftAt: number;
  /** null while the student is still away. */
  returnedAt: number | null;
};

/** Body of POST /api/student/guard. */
export type GuardReport = {
  event: "leave" | "return";
  /** Made up by the student's browser; ties a return to its leave. */
  id: string;
  /** Who was signed in when they left (a shared device may change accounts). */
  studentId: number;
  reason: LeaveReason;
  /** How long ago they left / how long they were away, by their own clock. */
  agoMs: number;
  awayMs: number;
};
