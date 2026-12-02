import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Crown, GraduationCap, Medal, RefreshCw, Trophy } from "lucide-react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { AnimatedBackground } from "@/components/AnimatedBackground";
import { useLeaderboardList } from "@/hooks/use-students";
import { useSocket } from "@/hooks/use-socket";
import { cn } from "@/lib/utils";

type GradeFilter = "all" | "second_secondary" | "third_secondary";

const grades: Record<string, string> = {
  second_secondary: "تانية ثانوي",
  third_secondary: "تالتة ثانوي",
};

export default function Leaderboard() {
  const { data: initialStudents, refetch, isFetching } = useLeaderboardList();
  const { onMessage } = useSocket();
  const [students, setStudents] = useState<any[]>([]);
  const [filter, setFilter] = useState<GradeFilter>("all");

  useEffect(() => {
    if (initialStudents) setStudents(initialStudents);
  }, [initialStudents]);

  useEffect(() => {
    onMessage("LEADERBOARD_UPDATE", (updatedStudents) => setStudents(updatedStudents));
  }, [onMessage]);

  const ranked = useMemo(
    () =>
      students
        .filter((student) => filter === "all" || student.grade === filter)
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name)),
    [students, filter],
  );

  return (
    <div className="min-h-screen relative overflow-hidden p-4 sm:p-8" dir="rtl">
      <AnimatedBackground />
      <Link href="/" className="back-btn" aria-label="رجوع">
        <ArrowLeft className="w-5 h-5" />
      </Link>

      <main className="relative z-10 max-w-3xl mx-auto pt-10">
        <div className="text-center mb-9">
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            className="inline-flex w-[4.5rem] h-[4.5rem] items-center justify-center rounded-[1.3rem] bg-gradient-to-b from-[#ffd60a] to-[#ff9f0a] border border-white/25 text-white mb-5"
          >
            <Trophy className="w-9 h-9" strokeWidth={2.2} />
          </motion.div>
          <h1 className="text-4xl sm:text-6xl font-black tracking-tight text-white">لوحة المتصدرين</h1>
          <p className="text-secondary-apple mt-3 text-lg">ترتيب الطلاب حسب مجموع النقاط الدائم</p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 mb-6">
          <div className="segmented min-w-[18rem]">
            {(["all", "second_secondary", "third_secondary"] as GradeFilter[]).map((option) => (
              <button key={option} data-active={filter === option} onClick={() => setFilter(option)}>
                {option === "all" ? "كل الطلاب" : grades[option]}
              </button>
            ))}
          </div>
          <button onClick={() => refetch()} className="btn-glass h-[2.9rem] px-4" aria-label="تحديث">
            <RefreshCw className={cn("w-4 h-4", isFetching && "animate-spin")} />
          </button>
        </div>

        <section className="glass-panel p-3 sm:p-5">
          {ranked.length === 0 ? (
            <div className="py-20 text-center text-tertiary-apple">
              <GraduationCap className="w-14 h-14 mx-auto mb-3 opacity-40" />
              لا يوجد طلاب في هذا التصنيف حتى الآن
            </div>
          ) : (
            <div className="space-y-1.5">
              {ranked.map((student, index) => {
                const rank = index + 1;
                return (
                  <motion.div
                    key={student.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(index, 8) * 0.035, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                    className={cn(
                      "flex items-center gap-3 sm:gap-4 px-3 py-3 sm:px-4 rounded-2xl border",
                      rank === 1
                        ? "bg-[linear-gradient(90deg,rgba(255,214,10,0.16),rgba(255,214,10,0.04))] border-[#ffd60a]/30"
                        : rank === 2
                          ? "bg-white/[0.07] border-white/15"
                          : rank === 3
                            ? "bg-[linear-gradient(90deg,rgba(255,159,10,0.12),rgba(255,159,10,0.03))] border-[#ff9f0a]/25"
                            : "bg-white/[0.03] border-transparent",
                    )}
                  >
                    <div className="w-8 flex items-center justify-center font-black text-white/45 shrink-0 tabular-nums">
                      {rank <= 3 ? (rank === 1 ? <Crown className="w-5 h-5 text-[#ffd60a]" /> : <Medal className={cn("w-5 h-5", rank === 2 ? "text-[#d1d1d6]" : "text-[#ff9f0a]")} />) : rank}
                    </div>
                    <div className="w-11 h-11 rounded-full bg-gradient-to-b from-white/20 to-white/5 border border-white/15 flex items-center justify-center text-white font-black text-lg shrink-0">
                      {student.name?.charAt(0)?.toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-white truncate">{student.name}</p>
                      <p className="text-xs text-tertiary-apple">{grades[student.grade] || "طالب"}</p>
                    </div>
                    <div className="text-left shrink-0">
                      <span className={cn("font-black text-xl sm:text-2xl tabular-nums", rank === 1 ? "text-[#ffd60a]" : "text-white")}>{student.score}</span>
                      <span className="text-xs text-tertiary-apple mr-1">نقطة</span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}