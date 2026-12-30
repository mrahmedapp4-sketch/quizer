import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ShieldAlert, X } from "lucide-react";
import { LEAVE_LABELS, type CheatAlert } from "@shared/anti-cheat";
import { cn } from "@/lib/utils";

const POPUP_MS = 8000;
const MAX_POPUPS = 3;

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString("ar-EG", { hour: "numeric", minute: "2-digit", second: "2-digit" });

function duration(ms: number) {
  const seconds = Math.max(1, Math.round(ms / 1000));
  return seconds < 60 ? `${seconds} ث` : `${Math.round(seconds / 60)} د`;
}

/** Big red card for each student who just left. `alerts` is null until the server's first list. */
export function CheatPopups({ alerts }: { alerts: CheatAlert[] | null }) {
  const seen = useRef<Set<string> | null>(null);
  const [popups, setPopups] = useState<CheatAlert[]>([]);
  const dismiss = (id: string) => setPopups((list) => list.filter((popup) => popup.id !== id));

  useEffect(() => {
    if (!alerts) return;
    // Alerts from before this page was opened are in the list, not news.
    const fresh = seen.current ? alerts.filter((alert) => !seen.current!.has(alert.id)) : [];
    seen.current = new Set(alerts.map((alert) => alert.id));
    if (!fresh.length) return;
    setPopups((list) => [...list, ...fresh]);
    fresh.forEach((alert) => window.setTimeout(() => dismiss(alert.id), POPUP_MS));
  }, [alerts]);

  const hidden = popups.length - MAX_POPUPS;
  return (
    <div
      dir="rtl"
      role="alert"
      className="pointer-events-none fixed inset-x-3 bottom-4 z-[110] flex flex-col items-center gap-2"
    >
      {hidden > 0 && (
        <span className="rounded-full bg-[#ff453a] px-3 py-1 text-xs font-bold text-white">و{hidden} كمان</span>
      )}
      <AnimatePresence>
        {popups.slice(-MAX_POPUPS).map((popup) => (
          <motion.div
            key={popup.id}
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-[1.4rem] border border-white/25 bg-[linear-gradient(180deg,#ff453a,#c81e14)] px-4 py-3 text-white"
          >
            <span className="text-3xl" aria-hidden="true">🚨</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-black">محاولة غش: {popup.name}</p>
              <p className="text-sm font-semibold text-white/85">{LEAVE_LABELS[popup.reason]}</p>
            </div>
            <button
              onClick={() => dismiss(popup.id)}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-white/15"
              aria-label="إخفاء التنبيه"
            >
              <X className="h-5 w-5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

/** Everyone who left during this class, one row per student. */
export function CheatPanel({ alerts, onClear }: { alerts: CheatAlert[]; onClear: () => void }) {
  if (!alerts.length) return null;

  const byStudent = new Map<number, CheatAlert[]>();
  for (const alert of alerts) byStudent.set(alert.studentId, [...(byStudent.get(alert.studentId) ?? []), alert]);
  const rows = Array.from(byStudent.values(), (list) => ({ last: list[list.length - 1], count: list.length })).sort(
    (a, b) => Number(b.last.returnedAt === null) - Number(a.last.returnedAt === null) || b.last.leftAt - a.last.leftAt,
  );

  return (
    <section dir="rtl" className="glass-panel !border-[#ff453a]/40 p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold text-white">
          <ShieldAlert className="h-5 w-5 text-[#ff6961]" />
          محاولات الغش
          <span className="rounded-full bg-[#ff453a] px-2.5 py-0.5 text-xs font-bold tabular-nums">{rows.length}</span>
        </h2>
        <button onClick={onClear} className="btn-glass h-10 px-4 text-sm">مسح القائمة</button>
      </div>
      <ul className="custom-scrollbar max-h-72 space-y-2 overflow-y-auto">
        {rows.map(({ last, count }) => {
          const isAway = last.returnedAt === null;
          return (
            <li
              key={last.studentId}
              className={cn(
                "flex items-center gap-3 rounded-2xl border px-3 py-2.5",
                isAway ? "border-[#ff453a]/50 bg-[#ff453a]/15" : "border-white/[0.07] bg-white/[0.04]",
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-white">{last.name}</p>
                <p className="text-xs text-secondary-apple">
                  {LEAVE_LABELS[last.reason]} · {clock(last.leftAt)}
                </p>
              </div>
              {count > 1 && <span className="shrink-0 text-xs font-bold text-[#ffb340]">{count} مرات</span>}
              <span
                className={cn(
                  "shrink-0 rounded-full px-3 py-1 text-xs font-bold",
                  isAway ? "animate-pulse bg-[#ff453a] text-white" : "bg-white/10 text-white/75",
                )}
              >
                {isAway ? "لسه بره" : `رجع بعد ${duration(last.returnedAt! - last.leftAt)}`}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Small mark next to a student's name in the class list. */
export function CheatCount({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span
      className="mx-1.5 inline-block whitespace-nowrap rounded-full bg-[#ff453a]/20 px-2 text-xs font-bold text-[#ff6961]"
      title="عدد مرات الخروج من الصفحة"
    >
      🚨 {count}
    </span>
  );
}
