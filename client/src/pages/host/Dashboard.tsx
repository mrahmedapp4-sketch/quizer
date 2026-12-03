import { useEffect, useState } from "react";
import { useSocket } from "@/hooks/use-socket";
import { useStudentsList } from "@/hooks/use-students";
import { AnimatedBackground } from "@/components/AnimatedBackground";
import { motion, AnimatePresence } from "framer-motion";
import { Trophy, Users, ShieldCheck, LogIn, Trash2, ChevronRight, Mail, Copy, Check, KeyRound, Eye, EyeOff, Smartphone } from "lucide-react";
import { answerBadge, isTypedAnswer } from "@/lib/answerBadge";
import { Student } from "@shared/schema";
import { cn } from "@/lib/utils";
import { useLocation } from "wouter";
import StudentDatabasePanel from "@/components/StudentDatabasePanel";

type HostTab = "live" | "students" | "audit" | "emails" | "settings";
const tabLabels: Record<HostTab, string> = {
  live: "مباشر",
  students: "الطلاب",
  audit: "السجل",
  emails: "الإيميلات",
  settings: "الإعدادات",
};

interface Counters {
  joinCount: number;
  deleteAllCount: number;
  nextQuestionCount: number;
  /** Android app adoption (sent by the server with the counters) */
  app?: { students: number; downloadedStudents: number; appUsers: number; totalDownloads: number };
}

function AnimatedCounter({ value }: { value: number }) {
  return (
    <AnimatePresence mode="wait">
      <motion.span
        key={value}
        initial={{ opacity: 0, y: -12, scale: 0.8 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 12, scale: 0.8 }}
        transition={{ type: "spring", stiffness: 400, damping: 25 }}
        className="inline-block tabular-nums"
      >
        {value}
      </motion.span>
    </AnimatePresence>
  );
}

function PasswordChangeForm({
  role,
  title,
  description,
}: {
  role: "teacher" | "host";
  title: string;
  description: string;
}) {
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPassword.trim();
    if (trimmed.length < 4) {
      setFeedback({ type: "error", text: "كلمة المرور يجب أن تكون 4 أحرف على الأقل" });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/host/passwords", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ role, newPassword: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: "error", text: data.message || "تعذر تحديث كلمة المرور" });
        return;
      }
      setNewPassword("");
      setFeedback({ type: "success", text: "تم حفظ كلمة المرور الجديدة بنجاح" });
    } catch {
      setFeedback({ type: "error", text: "حدث خطأ في الاتصال بالسيرفر" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="glass rounded-[1.2rem] p-4 sm:p-5 space-y-3">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#ff9f0a]/15 border border-[#ff9f0a]/30 flex items-center justify-center shrink-0 text-[#ff9f0a]">
          <KeyRound className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h3 className="text-white font-bold text-base">{title}</h3>
          <p className="text-xs text-secondary-apple mt-0.5">{description}</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <input
            type={showPassword ? "text" : "password"}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="أدخل كلمة المرور الجديدة"
            dir="ltr"
            autoComplete="new-password"
            className="w-full h-11 rounded-xl bg-white/[0.06] border border-white/15 px-3.5 pl-10 text-white placeholder:text-white/35 text-sm focus:outline-none focus:border-[#ff9f0a]/60"
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white p-1"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="h-11 px-5 rounded-xl bg-gradient-to-b from-[#ffb340] to-[#ff7a0a] text-white font-bold text-sm shrink-0 disabled:opacity-50"
        >
          {saving ? "جاري الحفظ..." : "حفظ"}
        </button>
      </div>

      {feedback && (
        <p className={cn("text-xs font-semibold", feedback.type === "success" ? "text-[#30d158]" : "text-[#ff6961]")}>
          {feedback.text}
        </p>
      )}
    </form>
  );
}

export default function HostDashboard() {
  const { onMessage } = useSocket();
  const { data: initialStudents } = useStudentsList();
  const [, setLocation] = useLocation();

  const [authChecking, setAuthChecking] = useState(true);
  const [students, setStudents] = useState<Student[]>([]);
  const [isAccepting, setIsAccepting] = useState(false);
  const [correctAnswer, setCorrectAnswer] = useState<string | null>(null);
  const [questionMode, setQuestionMode] = useState<"choose" | "complete">("choose");
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
  const [tab, setTab] = useState<HostTab>("live");
  const [counters, setCounters] = useState<Counters>({
    joinCount: 0,
    deleteAllCount: 0,
    nextQuestionCount: 0,
  });

  useEffect(() => {
    let active = true;
    fetch("/api/host/session", { credentials: "include" })
      .then((response) => {
        if (!response.ok) {
          setLocation("/host/login");
          return;
        }
        if (active) setAuthChecking(false);
      })
      .catch(() => setLocation("/host/login"));
    return () => {
      active = false;
    };
  }, [setLocation]);

  useEffect(() => {
    if (initialStudents) {
      setStudents(initialStudents);
    }
  }, [initialStudents]);

  useEffect(() => {
    onMessage("STUDENTS_UPDATE", (updatedStudents) => {
      setStudents(updatedStudents);
    });

    onMessage("STATE_UPDATE", (state) => {
      setIsAccepting(state.isAcceptingAnswers);
      setCorrectAnswer(state.correctAnswer);
      setQuestionMode(state.questionMode === "complete" ? "complete" : "choose");
    });

    onMessage("COUNTERS_UPDATE", (data) => {
      setCounters(data as unknown as Counters);
    });
  }, [onMessage]);

  const [allSavedEmails, setAllSavedEmails] = useState<{ email: string; name: string; firstSeen: string }[]>([]);

  useEffect(() => {
    const fetchEmails = () => {
      fetch("/api/emails")
        .then(r => r.json())
        .then(data => setAllSavedEmails(Array.isArray(data) ? data : []))
        .catch(() => {});
    };
    fetchEmails();
    const interval = setInterval(fetchEmails, 10000);
    return () => clearInterval(interval);
  }, []);

  // Merge saved emails with current session emails (avoid duplicates)
  const sessionEmails = students.filter(s => s.email).map(s => s.email as string);
  const allEmailsList = Array.from(
    new Map<string, { email: string; name: string; firstSeen: string }>([
      ...allSavedEmails.map(e => [e.email.toLowerCase(), e] as [string, { email: string; name: string; firstSeen: string }]),
      ...sessionEmails.map(e => [e.toLowerCase(), { email: e, name: "", firstSeen: "" }] as [string, { email: string; name: string; firstSeen: string }]),
    ]).values()
  );

  const copyAllEmails = () => {
    navigator.clipboard.writeText(allEmailsList.map(e => e.email).join("\n"));
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2000);
  };

  const copyOneEmail = (email: string) => {
    navigator.clipboard.writeText(email);
    setCopiedEmail(email);
    setTimeout(() => setCopiedEmail(null), 2000);
  };

  const counterCards = [
    {
      label: "تسجيلات الدخول",
      sublabel: "طالب انضم للجلسة",
      value: counters.joinCount,
      icon: LogIn,
      color: "blue",
      bg: "bg-blue-500/10",
      border: "border-blue-500/20",
      text: "text-blue-400",
      iconBg: "bg-blue-500/20",
    },
    {
      label: "إخفاء كل الطلاب",
      sublabel: "مرة ضغط المدرس",
      value: counters.deleteAllCount,
      icon: Trash2,
      color: "red",
      bg: "bg-red-500/10",
      border: "border-red-500/20",
      text: "text-red-400",
      iconBg: "bg-red-500/20",
    },
    {
      label: "السؤال التالي",
      sublabel: "مرة انتقل للسؤال التالي",
      value: counters.nextQuestionCount,
      icon: ChevronRight,
      color: "emerald",
      bg: "bg-emerald-500/10",
      border: "border-emerald-500/20",
      text: "text-emerald-400",
      iconBg: "bg-emerald-500/20",
    },
  ];

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-white">
        <AnimatedBackground />
        <div className="text-center" dir="rtl">
          <ShieldCheck className="w-10 h-10 mx-auto mb-4 text-[#ff9f0a] animate-pulse" />
          <p className="font-bold">جاري التحقق من جلسة المضيف...</p>
        </div>
      </div>
    );
  }

  const answered = students.filter((s) => s.lastAnswer).length;

  return (
    <div className="min-h-screen p-3 sm:p-4 md:p-8 relative" dir="rtl">
      <AnimatedBackground />

      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-6">
        {/* Compact sticky header with section tabs */}
        <header className="glass-panel !rounded-[1.4rem] !bg-[rgba(20,20,26,0.94)] sticky sticky-safe z-50 p-3 sm:p-4 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 shrink-0 rounded-[0.9rem] bg-gradient-to-b from-[#ffb340] to-[#ff7a0a] border border-white/20 flex items-center justify-center text-white">
              <ShieldCheck className="w-6 h-6" strokeWidth={2.2} />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg sm:text-xl font-black tracking-tight text-white truncate">Host Dashboard</h1>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border",
                    isAccepting
                      ? "bg-[#30d158]/15 border-[#30d158]/40 text-[#30d158]"
                      : "bg-[#ff453a]/15 border-[#ff453a]/40 text-[#ff6961]",
                  )}
                >
                  <span className={cn("w-1.5 h-1.5 rounded-full", isAccepting ? "bg-[#30d158] animate-pulse" : "bg-[#ff453a]")} />
                  {isAccepting ? "LIVE" : "PAUSED"}
                </span>
                <span className="text-[11px] font-semibold text-secondary-apple tabular-nums">
                  {answered}/{students.length} أجابوا
                </span>
                <span className="text-[11px] font-semibold text-secondary-apple inline-flex max-w-[60vw] sm:max-w-xs items-center gap-1">
                  {questionMode === "complete" ? "Complete:" : "الإجابة:"}
                  <span className="text-white truncate" dir="auto" title={correctAnswer ?? ""}>{correctAnswer || "—"}</span>
                </span>
              </div>
            </div>
          </div>

          <nav className="segmented" aria-label="أقسام لوحة المضيف">
            {(Object.keys(tabLabels) as HostTab[]).map((key) => (
              <button key={key} data-active={tab === key} onClick={() => setTab(key)} className="!text-sm sm:!text-base">
                {tabLabels[key]}
              </button>
            ))}
          </nav>
        </header>

        {tab === "live" && (
          <>
            {/* Session counters */}
            <div className="grid grid-cols-3 gap-2 sm:gap-4">
              {counterCards.map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.label} className="glass rounded-[1.2rem] p-3 sm:p-5 flex flex-col sm:flex-row items-center sm:items-center gap-2 sm:gap-4 text-center sm:text-right">
                    <div className={cn("w-9 h-9 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center shrink-0", card.iconBg)}>
                      <Icon className={cn("w-5 h-5 sm:w-6 sm:h-6", card.text)} />
                    </div>
                    <div className="min-w-0">
                      <div className={cn("text-2xl sm:text-4xl font-black tracking-tight", card.text)}>
                        <AnimatedCounter value={card.value} />
                      </div>
                      <div className="text-white font-bold text-[11px] sm:text-sm leading-tight">{card.label}</div>
                      <div className="hidden sm:block text-tertiary-apple text-xs">{card.sublabel}</div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Android app adoption */}
            <div className="glass rounded-[1.2rem] p-3 sm:p-5 flex items-center gap-3 sm:gap-4">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center shrink-0 bg-[#30d158]/20">
                <Smartphone className="w-6 h-6 text-[#30d158]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <span className="text-3xl sm:text-4xl font-black tracking-tight text-[#30d158]">
                    <AnimatedCounter value={counters.app?.students ?? 0} />
                  </span>
                  <span className="text-white font-bold text-sm sm:text-base">طالب نزّلوا التطبيق</span>
                </div>
                <p className="text-[11px] sm:text-xs text-tertiary-apple mt-0.5 leading-relaxed">
                  {counters.app?.downloadedStudents ?? 0} حمّلوه من الموقع · {counters.app?.appUsers ?? 0} فتحوه من التطبيق · {counters.app?.totalDownloads ?? 0} مرة تحميل إجمالاً
                </p>
              </div>
            </div>

            <section className="glass-panel p-4 sm:p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg sm:text-xl font-bold text-white">الطلاب في الحصة</h2>
                <span className="text-sm text-secondary-apple tabular-nums">{answered} / {students.length}</span>
              </div>

              {students.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-tertiary-apple">
                  <Users className="w-12 h-12 mb-3 opacity-40" />
                  <p>لا يوجد طلاب في الحصة بعد</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {students.map((student) => (
                    <div
                      key={student.id}
                      className={cn(
                        "flex items-center gap-3 rounded-2xl border px-3 py-2.5",
                        student.isCorrect === true ? "border-[#30d158]/40 bg-[#30d158]/10"
                          : student.isCorrect === false ? "border-[#ff453a]/40 bg-[#ff453a]/10"
                          : student.lastAnswer ? "border-[#ffd60a]/30 bg-[#ffd60a]/[0.07]"
                          : "border-white/[0.07] bg-white/[0.04]",
                      )}
                    >
                      <div
                        className={cn(
                          "w-10 h-10 shrink-0 rounded-full flex items-center justify-center font-black",
                          student.isCorrect === true ? "bg-[#30d158] text-black"
                            : student.isCorrect === false ? "bg-[#ff453a] text-white"
                            : student.lastAnswer ? "bg-[#ffd60a] text-black"
                            : "bg-white/10 text-white/40",
                        )}
                      >
                        {answerBadge(student.lastAnswer, student.isCorrect)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-white truncate">{student.name}</p>
                        {isTypedAnswer(student.lastAnswer) ? (
                          <p className="text-xs text-white/80 truncate" dir="auto">"{student.lastAnswer}"</p>
                        ) : (
                          <p className="text-xs text-secondary-apple truncate" dir="ltr">{student.email || " "}</p>
                        )}
                      </div>
                      <span className="font-black text-white tabular-nums shrink-0">{student.score}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        {tab === "students" && <StudentDatabasePanel section="students" />}
        {tab === "audit" && <StudentDatabasePanel section="audit" />}

        {tab === "emails" && (
          <section className="glass-panel p-4 sm:p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-white font-bold text-lg">
                  <Mail className="w-5 h-5 text-[#bf5af2]" />
                  الإيميلات المحفوظة
                </div>
                <p className="text-xs text-secondary-apple mt-0.5">{allEmailsList.length} إيميل — محفوظة دايماً · اضغط على أي إيميل لنسخه</p>
              </div>
              {allEmailsList.length > 0 && (
                <button onClick={copyAllEmails} className="btn-glass h-10 px-4 shrink-0 text-sm">
                  {copiedAll ? <Check className="w-4 h-4 text-[#30d158]" /> : <Copy className="w-4 h-4" />}
                  {copiedAll ? "تم النسخ!" : "نسخ الكل"}
                </button>
              )}
            </div>
            {allEmailsList.length === 0 ? (
              <p className="text-tertiary-apple text-sm text-center py-6">لا يوجد إيميلات محفوظة حتى الآن</p>
            ) : (
              <div className="sheet-group">
                {allEmailsList.map((entry) => (
                  <button
                    key={entry.email}
                    onClick={() => copyOneEmail(entry.email)}
                    title={entry.firstSeen ? `انضم: ${new Date(entry.firstSeen).toLocaleDateString("ar-EG")}` : "انقر للنسخ"}
                    className="sheet-row !min-h-[3rem] !text-sm !font-medium justify-between"
                  >
                    <span className="truncate" dir="ltr">{entry.email}</span>
                    {copiedEmail === entry.email ? <Check className="w-4 h-4 text-[#30d158] shrink-0" /> : <Copy className="w-4 h-4 text-white/30 shrink-0" />}
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === "settings" && (
          <section className="glass-panel p-4 sm:p-6 space-y-4">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-white">إعدادات كلمات المرور</h2>
              <p className="text-xs text-secondary-apple mt-0.5">
                تغيير كلمة مرور الدخول للوحة المعلم أو لوحة المضيف (يُحفظ فوراً في السيرفر)
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <PasswordChangeForm
                role="teacher"
                title="كلمة مرور المعلم"
                description="تُستخدم لتسجيل الدخول إلى لوحة تحكم المعلم (/teacher/login)"
              />
              <PasswordChangeForm
                role="host"
                title="كلمة مرور المضيف"
                description="تُستخدم لتسجيل الدخول إلى لوحة المضيف (/host/login)"
              />
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
