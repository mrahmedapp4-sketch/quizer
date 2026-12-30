import { useCallback, useEffect, useRef } from "react";
import type { GuardReport, LeaveReason } from "@shared/anti-cheat";
import { playSiren, resumeAudio } from "@/lib/sounds";

// Losing focus while still visible also happens for a moment on its own
// (a system popup, a stray swipe), so it must last this long to count.
const UNFOCUSED_GRACE_MS = 2000;
// The phone's back button bounces off the join page straight back here.
const ROUTE_GRACE_MS = 1500;
const RETRY_MS = 4000;
const STORE_KEY = "guardLeaves";

type Leave = { id: string; studentId: number; reason: LeaveReason; at: number; backAt?: number };

// Leaves whose return the server hasn't confirmed yet. Kept on disk so they
// survive the page being closed, and the internet being cut before leaving.
function readLeaves(): Leave[] {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

function writeLeaves(leaves: Leave[]) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(leaves.slice(-20)));
  } catch {
    /* storage full or blocked: live reports still work */
  }
}

function reportBody(event: GuardReport["event"], leave: Leave) {
  const report: GuardReport = {
    event,
    id: leave.id,
    studentId: leave.studentId,
    reason: leave.reason,
    agoMs: Date.now() - leave.at,
    awayMs: (leave.backAt ?? Date.now()) - leave.at,
  };
  return new Blob([JSON.stringify(report)], { type: "application/json" });
}

function sendLeave(leave: Leave) {
  const body = reportBody("leave", leave);
  // A beacon is still delivered while the page is being closed or frozen.
  if (navigator.sendBeacon?.("/api/student/guard", body)) return;
  fetch("/api/student/guard", { method: "POST", body, credentials: "include", keepalive: true }).catch(() => {});
}

let sending = false;
async function sendReturns() {
  if (sending) return;
  sending = true;
  try {
    for (const leave of readLeaves()) {
      if (leave.backAt === undefined) continue;
      const response = await fetch("/api/student/guard", {
        method: "POST",
        body: reportBody("return", leave),
        credentials: "include",
      });
      if (response.status >= 500) break;
      writeLeaves(readLeaves().filter((other) => other.id !== leave.id));
    }
  } catch {
    /* offline: the interval below tries again */
  } finally {
    sending = false;
  }
}

function markReturned() {
  const now = Date.now();
  writeLeaves(readLeaves().map((leave) => (leave.backAt === undefined ? { ...leave, backAt: now } : leave)));
  void sendReturns();
}

let routeSiren: number | undefined;

/**
 * While `active`, tells the server (and so the teacher) as soon as this
 * student leaves the page, and sounds a siren on their device.
 */
export function useAntiCheat(active: boolean, onReturn: () => void) {
  const activeRef = useRef(active);
  const onReturnRef = useRef(onReturn);
  /** The student is away and it has been reported. */
  const away = useRef<LeaveReason | null>(null);
  useEffect(() => {
    activeRef.current = active;
    onReturnRef.current = onReturn;
  });

  const leave = useCallback((reason: LeaveReason) => {
    if (away.current || !activeRef.current) return false;
    away.current = reason;
    const entry: Leave = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      studentId: Number(localStorage.getItem("studentId")),
      reason,
      at: Date.now(),
    };
    writeLeaves([...readLeaves(), entry]);
    sendLeave(entry);
    if (reason !== "closed") playSiren();
    return true;
  }, []);

  useEffect(() => {
    window.clearTimeout(routeSiren);
    // Opening the page ends any leave a previous visit left open.
    markReturned();

    let unfocusedTimer: number | undefined;
    const back = () => {
      window.clearTimeout(unfocusedTimer);
      if (!away.current || document.hidden) return;
      const reason = away.current;
      away.current = null;
      markReturned();
      // iPhones silence a page in the background; let the siren finish now.
      resumeAudio();
      if (reason !== "closed") onReturnRef.current();
    };
    const onVisibility = () => {
      if (document.hidden) leave("hidden");
      else back();
    };
    const onBlur = () => {
      window.clearTimeout(unfocusedTimer);
      unfocusedTimer = window.setTimeout(() => {
        if (!document.hasFocus()) leave("unfocused");
      }, UNFOCUSED_GRACE_MS);
    };
    // Fires before "hidden" on a refresh or close, so those never sound the siren.
    const onPageHide = () => leave("closed");
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) back();
    };
    const retry = window.setInterval(() => {
      if (!document.hidden && readLeaves().some((entry) => entry.backAt !== undefined)) void sendReturns();
    }, RETRY_MS);

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", back);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.clearTimeout(unfocusedTimer);
      window.clearInterval(retry);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", back);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      // Went to another screen of the site.
      if (leave("closed")) routeSiren = window.setTimeout(playSiren, ROUTE_GRACE_MS);
    };
  }, [leave]);

  // Keep the screen on during the class: a phone that locks itself looks
  // exactly like a student who left.
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    let stopped = false;
    const acquire = async () => {
      if (document.hidden) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (stopped) void lock.release();
      } catch {
        /* battery saver or unsupported */
      }
    };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => {});
    };
  }, [active]);

  return { leave };
}
