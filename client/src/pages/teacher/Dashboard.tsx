import { useEffect, useState, useRef } from "react";
import { useSocket } from "@/hooks/use-socket";
import { useTeacherActions } from "@/hooks/use-teacher";
import { useStudentsList } from "@/hooks/use-students";
import { AnimatedBackground } from "@/components/AnimatedBackground";
import { BigButton } from "@/components/BigButton";
import { motion, AnimatePresence } from "framer-motion";
import { FlaskConical, Beaker, Microscope, Atom, Plus, Copy, LogOut, Trophy, Users, RefreshCw, Play, Pause, Trash2, CheckCircle, MoreHorizontal, Image as ImageIcon } from "lucide-react";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Student } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { useLocation } from "wouter";

export default function TeacherDashboard() {
  const [, setLocation] = useLocation();
  const { socket, onMessage } = useSocket();
  const { setAnswer, toggleAccepting, reset } = useTeacherActions();
  const { data: initialStudents, refetch } = useStudentsList();
  const { toast } = useToast();
  
  const [students, setStudents] = useState<Student[]>([]);
  const [isAccepting, setIsAccepting] = useState(false);
  const [correctAnswer, setCorrectAnswer] = useState<string | null>(null);
  const [customChoices, setCustomChoices] = useState<string[] | null>(null);
  const [showAccuracy, setShowAccuracy] = useState(true);
  const [customInput, setCustomInput] = useState("");
  const [pointAdjustValue, setPointAdjustValue] = useState<string>("0");
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [photos, setPhotos] = useState<Record<number, string>>({});
  const resultsRef = useRef<HTMLDivElement>(null);

  const resetRefresh = () => {};

  useEffect(() => {
    let cancelled = false;
    fetch("/api/teacher/session", { credentials: "include" })
      .then((response) => {
        if (cancelled) return;
        if (!response.ok) {
          setLocation("/teacher/login");
        }
      })
      .catch(() => setLocation("/teacher/login"));
    return () => {
      cancelled = true;
    };
  }, [setLocation]);

  const handlePointAdjustment = async () => {
    if (selectedStudentId === null) return;
    try {
      await apiRequest("POST", `/api/students/${selectedStudentId}/points`, { points: pointAdjustValue });
      toast({ title: "تم التحديث", description: "تم تعديل النقاط بنجاح" });
      setPointAdjustValue("0");
      setSelectedStudentId(null);
    } catch (err) {
      toast({ title: "خطأ", description: "فشل تعديل النقاط", variant: "destructive" });
    }
  };

  const copyResults = () => {
    const text = students
      .sort((a, b) => b.score - a.score)
      .map((s, idx) => {
        const acc = s.totalAnswers > 0
          ? Math.round((s.correctAnswersCount / s.totalAnswers) * 100) + "%"
          : "-";
        return `${idx + 1}. ${s.name} | ${s.score} pts | دقة: ${acc}`;
      })
      .join("\n");
    navigator.clipboard.writeText(text);
    toast({
      title: "تم النسخ!",
      description: "تم نسخ نتائج الطلاب بنجاح",
    });
  };

  const copyResultsImage = async () => {
    if (!resultsRef.current) return;
    try {
      const { default: html2canvas } = await import("html2canvas");
      const canvas = await html2canvas(resultsRef.current, {
        backgroundColor: "#000000",
        scale: 3,
        useCORS: true,
        logging: false,
        allowTaint: true,
        imageTimeout: 10000,
      });
      if (canvas) {
        canvas.toBlob((blob) => {
          if (!blob) return;
          navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
          toast({
            title: "تم نسخ الصورة!",
            description: "تم نسخ صورة النتائج بجودة عالية - الصقها في أي مكان",
          });
        }, "image/png");
      }
    } catch (e) {
      toast({
        title: "تحذير",
        description: "قم بحفظ الصورة بدلاً من النسخ (استخدم Print/Save PDF)",
        variant: "destructive",
      });
    }
  };

  const [showEndReport, setShowEndReport] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showMenu, setShowMenu] = useState(false);

  const nextQuestion = () => {
    apiRequest("POST", "/api/teacher/reset").then(() => refetch());
  };
  const resetAllPoints = () => {
    if (confirm("هل أنت متأكد؟ سيتم حذف جميع النقاط لكل الطلاب.")) reset.mutate();
  };
  const hideSessionStudents = () => {
    if (confirm("هل تريد إخفاء الطلاب من الحصة الحالية؟ الحسابات والنقاط ستظل محفوظة في قاعدة البيانات.")) {
      apiRequest("DELETE", "/api/students").then(() => refetch());
    }
  };
  // Close the mobile sheet first, then run the action (so dialogs/confirm()
  // don't open underneath a sheet that is still animating out).
  const fromMenu = (action: () => void) => () => {
    setShowMenu(false);
    setTimeout(action, 250);
  };

  const endSession = async () => {
    // Show report first
    setShowEndReport(true);
  };

  const confirmEndSession = async () => {
    resetRefresh();
    // Clear all answers first to reset state
    await apiRequest("POST", "/api/teacher/reset", { endSession: true });
    toast({
      title: "تم إنهاء الحصة",
      description: "تم إنهاء الحصة مع الاحتفاظ بحسابات الطلاب ونقاطهم",
    });
    setShowEndReport(false);
    refetch();
  };

  // Fetch initial photos
  useEffect(() => {
    fetch("/api/photos")
      .then((r) => r.json())
      .then((data) => setPhotos(data))
      .catch(() => {});
  }, []);

  // Sync initial data
  useEffect(() => {
    if (initialStudents) {
      setStudents(initialStudents);
    }
  }, [initialStudents]);

  // WebSocket listeners
  useEffect(() => {
    onMessage("STUDENTS_UPDATE", (updatedStudents) => {
      setStudents(updatedStudents);
    });

    onMessage("STATE_UPDATE", (state) => {
      setIsAccepting(state.isAcceptingAnswers);
      setCorrectAnswer(state.correctAnswer);
      setCustomChoices(state.customChoices);
      if (typeof state.showAccuracy === "boolean") setShowAccuracy(state.showAccuracy);
    });

    onMessage("PHOTO_ADDED", (payload: any) => {
      if (payload && payload.studentId && payload.photo) {
        setPhotos((prev) => ({ ...prev, [payload.studentId]: payload.photo }));
      }
    });
  }, [onMessage]);

  const handleSetCustomChoices = () => {
    const choices = customInput.split(",").map(c => c.trim()).filter(c => c.length > 0);
    if (choices.length < 2) {
      toast({ title: "خطأ", description: "يرجى إدخال خيارين على الأقل مفصولين بفاصلة", variant: "destructive" });
      return;
    }
    apiRequest("POST", "/api/teacher/answer", { answer: null, customChoices: choices });
    setCustomInput("");
  };

  const currentChoices = customChoices || ["A", "B", "C", "D"];
  return (
    <div className="min-h-screen p-3 sm:p-4 md:p-8 relative">
      <AnimatedBackground />

      <div className="max-w-7xl mx-auto space-y-4 sm:space-y-8">
        {/* Header Control Panel */}
        {/* Compact control bar: stays pinned to the top while the student list scrolls. */}
        <header className="glass-panel !rounded-[1.4rem] !bg-[rgba(20,20,26,0.94)] sticky sticky-safe z-50 p-3 sm:p-4 flex flex-col xl:flex-row xl:items-center gap-3 xl:gap-5">
          {/* Identity + live status */}
          <div className="flex items-center gap-3 min-w-0 xl:shrink-0">
            <div className="w-11 h-11 shrink-0 rounded-[0.9rem] bg-gradient-to-b from-[#40a9ff] to-[#0a6cff] border border-white/20 flex items-center justify-center text-white">
              <FlaskConical className="w-6 h-6" strokeWidth={2.2} />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-black tracking-tight text-white truncate">Chemistry Lab: Mr. Ahmed</h1>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold border",
                    isAccepting
                      ? "bg-[#30d158]/15 border-[#30d158]/40 text-[#30d158]"
                      : "bg-[#ff453a]/15 border-[#ff453a]/40 text-[#ff6961]"
                  )}
                >
                  <span className={cn("w-1.5 h-1.5 rounded-full", isAccepting ? "bg-[#30d158] animate-pulse" : "bg-[#ff453a]")} />
                  {isAccepting ? "LIVE" : "PAUSED"}
                </span>
                <span className="text-[11px] font-semibold text-secondary-apple tabular-nums">
                  {students.filter(s => s.lastAnswer).length}/{students.length} أجابوا
                </span>
                {students.length > 0 && students.every(s => s.lastAnswer) && (
                  <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-[#30d158] text-black">
                    ALL ANSWERED ✓
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Actions. Phones: the two live controls + a "more" sheet.
              Desktop (xl): everything inline. */}
          <div className="flex items-center gap-2 xl:flex-wrap xl:justify-end flex-1">
              <button
                onClick={nextQuestion}
                className="btn-primary !min-h-[3rem] h-12 xl:h-11 xl:!min-h-[2.75rem] !px-5 !text-base flex-1 xl:flex-none whitespace-nowrap"
              >
                <RefreshCw className="w-5 h-5" />
                السؤال التالي
              </button>
              <button
                onClick={() => toggleAccepting.mutate(!isAccepting)}
                disabled={toggleAccepting.isPending}
                className={cn(
                  "btn-glass h-12 xl:h-11 px-4 shrink-0 whitespace-nowrap",
                  isAccepting
                    ? "!bg-[#ff9f0a]/15 !border-[#ff9f0a]/40 !text-[#ffb340] hover:!bg-[#ff9f0a]/25"
                    : "!bg-[#30d158]/15 !border-[#30d158]/40 !text-[#30d158] hover:!bg-[#30d158]/25"
                )}
              >
                {isAccepting ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span className="sm:hidden">{isAccepting ? "إيقاف" : "تشغيل"}</span>
                <span className="hidden sm:inline">{isAccepting ? "Stop Quiz" : "Start Quiz"}</span>
              </button>

              {/* Mobile: everything else lives in a bottom sheet */}
              <button
                onClick={() => setShowMenu(true)}
                className="btn-glass xl:hidden h-12 w-12 shrink-0"
                aria-label="المزيد من الإجراءات"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>

              <button
                onClick={copyResults}
                className="btn-glass hidden xl:inline-flex h-11 px-4 shrink-0 whitespace-nowrap"
              >
                <Copy className="w-4 h-4" />
                نسخ النتائج
              </button>

            <Dialog open={showReport} onOpenChange={setShowReport}>
              <DialogTrigger asChild>
                <button className="btn-glass hidden xl:inline-flex h-11 px-4 shrink-0 whitespace-nowrap">
                  <Trophy className="w-4 h-4 text-[#ffd60a]" />
                  تقرير النتائج
                </button>
              </DialogTrigger>
              <DialogContent className="bg-[#1c1c1e] border-white/10 text-white max-w-3xl w-[95vw] max-h-[90dvh] overflow-y-auto rounded-[2rem] p-0">

                {/* Printable / screenshot area */}
                <div ref={resultsRef} className="bg-[#0a0a0f]">
                  {/* Header */}
                  <div className="relative overflow-hidden px-8 pt-8 pb-4 text-center">
                    <div className="absolute inset-0 bg-gradient-to-b from-yellow-500/10 via-primary/5 to-transparent pointer-events-none" />
                    <div className="relative">
                      <div className="flex items-center justify-center gap-3 mb-1">
                        <Trophy className="w-8 h-8 text-yellow-400 drop-shadow-[0_0_12px_rgba(234,179,8,0.8)]" />
                        <h2 className="text-3xl font-black text-white tracking-tight">لوحة الشرف</h2>
                        <Trophy className="w-8 h-8 text-yellow-400 drop-shadow-[0_0_12px_rgba(234,179,8,0.8)]" />
                      </div>
                      <p className="text-zinc-500 text-sm font-medium">مختبر الكيمياء — مستر أحمد</p>
                    </div>
                  </div>

                  {students.length === 0 ? (
                    <div className="py-16 text-center text-zinc-600 italic">لا يوجد طلاب حالياً</div>
                  ) : (() => {
                    const sorted = [...students].sort((a, b) => b.score - a.score);
                    const top3 = sorted.slice(0, 3);
                    const rest = sorted.slice(3);
                    const podiumOrder = top3.length === 1 ? [top3[0]] :
                                       top3.length === 2 ? [top3[1], top3[0]] :
                                       [top3[1], top3[0], top3[2]];
                    const podiumConfig = top3.length === 1
                      ? [{ rank: 1, height: "h-28", label: "🥇", color: "from-yellow-400 to-yellow-600", ring: "ring-yellow-400", glow: "shadow-[0_0_30px_rgba(234,179,8,0.5)]", textColor: "text-yellow-400", barBg: "bg-yellow-400" }]
                      : top3.length === 2
                      ? [
                          { rank: 2, height: "h-20", label: "🥈", color: "from-zinc-300 to-zinc-500", ring: "ring-zinc-400", glow: "", textColor: "text-zinc-300", barBg: "bg-zinc-400" },
                          { rank: 1, height: "h-28", label: "🥇", color: "from-yellow-400 to-yellow-600", ring: "ring-yellow-400", glow: "shadow-[0_0_30px_rgba(234,179,8,0.5)]", textColor: "text-yellow-400", barBg: "bg-yellow-400" },
                        ]
                      : [
                          { rank: 2, height: "h-20", label: "🥈", color: "from-zinc-300 to-zinc-500", ring: "ring-zinc-400", glow: "", textColor: "text-zinc-300", barBg: "bg-zinc-400" },
                          { rank: 1, height: "h-28", label: "🥇", color: "from-yellow-400 to-yellow-600", ring: "ring-yellow-400", glow: "shadow-[0_0_30px_rgba(234,179,8,0.5)]", textColor: "text-yellow-400", barBg: "bg-yellow-400" },
                          { rank: 3, height: "h-14", label: "🥉", color: "from-orange-400 to-orange-600", ring: "ring-orange-400", glow: "", textColor: "text-orange-400", barBg: "bg-orange-400" },
                        ];

                    return (
                      <div dir="rtl">
                        {/* Podium */}
                        <div className="flex items-end justify-center gap-4 px-8 pt-4 pb-0">
                          {podiumOrder.map((student, i) => {
                            const cfg = podiumConfig[i];
                            const acc = student.totalAnswers > 0
                              ? Math.round((student.correctAnswersCount / student.totalAnswers) * 100)
                              : null;
                            return (
                              <motion.div
                                key={student.id}
                                initial={{ opacity: 0, y: 30 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: i * 0.12, type: "spring", stiffness: 200, damping: 20 }}
                                className="flex flex-col items-center flex-1 max-w-[160px]"
                              >
                                {/* Medal emoji */}
                                <span className="text-2xl mb-1">{cfg.label}</span>
                                {/* Photo */}
                                <div className={cn(
                                  "w-16 h-16 rounded-full overflow-hidden ring-2 mb-2 bg-zinc-800",
                                  cfg.ring,
                                  cfg.glow
                                )}>
                                  {photos[student.id] ? (
                                    <img src={photos[student.id]} alt={student.name} className="w-full h-full object-cover" />
                                  ) : (
                                    <div className={cn("w-full h-full flex items-center justify-center bg-gradient-to-br text-white font-black text-xl", cfg.color)}>
                                      {student.name.charAt(0).toUpperCase()}
                                    </div>
                                  )}
                                </div>
                                {/* Name */}
                                <span className="font-bold text-white text-center text-sm leading-tight mb-1 line-clamp-2 w-full text-center">{student.name}</span>
                                {/* Score */}
                                <span className={cn("text-2xl font-black mb-1", cfg.textColor)}>{student.score}</span>
                                <span className="text-[10px] text-zinc-500 uppercase mb-2">نقطة</span>
                                {showAccuracy && acc !== null && (
                                  <span className={cn(
                                    "text-[11px] font-bold px-2 py-0.5 rounded-full mb-2",
                                    acc >= 80 ? "bg-green-500/20 text-green-400" : acc >= 50 ? "bg-yellow-500/20 text-yellow-400" : "bg-red-500/20 text-red-400"
                                  )}>{acc}%</span>
                                )}
                                {/* Podium bar */}
                                <div className={cn("w-full rounded-t-xl opacity-30", cfg.barBg, cfg.height)} />
                              </motion.div>
                            );
                          })}
                        </div>

                        {/* Rest of students */}
                        {rest.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 px-6 pt-4 pb-2">
                            {rest.map((student, i) => {
                              const rank = i + 4;
                              const acc = student.totalAnswers > 0
                                ? Math.round((student.correctAnswersCount / student.totalAnswers) * 100)
                                : null;
                              return (
                                <motion.div
                                  key={student.id}
                                  initial={{ opacity: 0, x: 20 }}
                                  animate={{ opacity: 1, x: 0 }}
                                  transition={{ delay: 0.35 + i * 0.04 }}
                                  className="flex items-center gap-2 bg-white/5 hover:bg-white/10 rounded-xl px-3 py-2 border border-white/5 transition-colors"
                                >
                                  <span className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-xs font-bold text-white/60 shrink-0">
                                    {rank}
                                  </span>
                                  <div className="w-9 h-9 rounded-full overflow-hidden bg-zinc-700 shrink-0">
                                    {photos[student.id] ? (
                                      <img src={photos[student.id]} alt={student.name} className="w-full h-full object-cover" />
                                    ) : (
                                      <div className="w-full h-full flex items-center justify-center text-white font-bold text-sm bg-primary/30">
                                        {student.name.charAt(0).toUpperCase()}
                                      </div>
                                    )}
                                  </div>
                                  <span className="flex-1 font-bold text-white truncate">{student.name}</span>
                                  {showAccuracy && acc !== null && (
                                    <span className={cn(
                                      "text-xs font-bold px-2 py-0.5 rounded-full shrink-0",
                                      acc >= 80 ? "bg-green-500/20 text-green-400" : acc >= 50 ? "bg-yellow-500/20 text-yellow-400" : "bg-red-500/20 text-red-400"
                                    )}>{acc}%</span>
                                  )}
                                  <span className="font-black text-primary text-lg shrink-0">{student.score}</span>
                                </motion.div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Action bar */}
                <div className="p-5 bg-black/60 border-t border-white/5 flex gap-3">
                  <button
                    onClick={copyResultsImage}
                    className="flex-1 py-3 rounded-2xl font-bold bg-yellow-400 text-black flex items-center justify-center gap-2 hover:bg-yellow-300 transition-all active:scale-95 text-sm"
                  >
                    <ImageIcon className="w-4 h-4" />
                    نسخ كصورة
                  </button>
                  <button
                    onClick={copyResults}
                    className="flex-1 py-3 rounded-2xl font-bold bg-white/10 text-white border border-white/10 flex items-center justify-center gap-2 hover:bg-white/15 transition-all active:scale-95 text-sm"
                  >
                    <Copy className="w-4 h-4" />
                    نسخ نصاً
                  </button>
                  <Button
                    variant="outline"
                    className="flex-1 py-5 rounded-2xl font-bold border-white/10 text-white hover:bg-white/5 text-sm"
                    onClick={() => window.print()}
                  >
                    طباعة PDF
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            <AlertDialog open={showEndReport} onOpenChange={setShowEndReport}>
              <AlertDialogTrigger asChild>
                <button className="btn-glass hidden xl:inline-flex h-11 px-4 shrink-0 whitespace-nowrap">
                  <LogOut className="w-4 h-4" />
                  إنهاء الحصة
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent className="bg-[#1c1c1e] border-white/10 text-white rounded-3xl max-w-lg p-0 overflow-hidden">
                <div className="relative px-6 pt-6 pb-4 text-center border-b border-white/5">
                  <div className="absolute inset-0 bg-gradient-to-b from-red-500/10 to-transparent pointer-events-none" />
                  <AlertDialogTitle className="relative text-xl font-black text-white flex items-center justify-center gap-2">
                    <LogOut className="w-5 h-5 text-red-400" />
                    إنهاء الحصة
                  </AlertDialogTitle>
                  <AlertDialogDescription className="relative text-zinc-500 text-sm mt-1">
                     راجع النتائج قبل الإنهاء — الحسابات والنقاط ستظل محفوظة
                  </AlertDialogDescription>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 px-5 py-4 max-h-[45dvh] overflow-y-auto" dir="rtl">
                  {students.length > 0 ? (
                    [...students]
                      .sort((a, b) => b.score - a.score)
                      .map((s, idx) => {
                        const medals = ["🥇","🥈","🥉"];
                        const acc = s.totalAnswers > 0 ? Math.round((s.correctAnswersCount / s.totalAnswers) * 100) : null;
                        return (
                          <div key={s.id} className={cn(
                            "flex items-center gap-2 px-3 py-2 rounded-xl border",
                            idx === 0 ? "bg-yellow-400/10 border-yellow-400/30" :
                            idx === 1 ? "bg-zinc-400/10 border-zinc-400/20" :
                            idx === 2 ? "bg-orange-400/10 border-orange-400/20" :
                            "bg-white/5 border-white/5"
                          )}>
                            <span className="text-lg w-6 text-center shrink-0">{medals[idx] ?? idx + 1}</span>
                            <div className="w-8 h-8 rounded-full overflow-hidden bg-zinc-700 shrink-0">
                              {photos[s.id] ? (
                                <img src={photos[s.id]} alt={s.name} className="w-full h-full object-cover" />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-white font-bold text-xs bg-primary/30">
                                  {s.name.charAt(0).toUpperCase()}
                                </div>
                              )}
                            </div>
                            <span className="flex-1 font-bold text-white truncate">{s.name}</span>
                            {showAccuracy && acc !== null && (
                              <span className={cn(
                                "text-xs font-bold px-2 py-0.5 rounded-full",
                                acc >= 80 ? "bg-green-500/20 text-green-400" : acc >= 50 ? "bg-yellow-500/20 text-yellow-400" : "bg-red-500/20 text-red-400"
                              )}>{acc}%</span>
                            )}
                            <span className={cn(
                              "font-black text-base shrink-0",
                              idx === 0 ? "text-yellow-400" : idx === 1 ? "text-zinc-300" : idx === 2 ? "text-orange-400" : "text-primary"
                            )}>{s.score}</span>
                          </div>
                        );
                      })
                  ) : (
                    <p className="text-center text-zinc-600 italic py-6">لا يوجد طلاب</p>
                  )}
                </div>

                <div className="px-5 pb-2">
                  <Button onClick={copyResults} className="w-full bg-white/10 hover:bg-white/15 rounded-2xl h-11 font-bold">
                    <Copy className="w-4 h-4 mr-2" />
                    نسخ النتائج
                  </Button>
                </div>

                <AlertDialogFooter className="gap-2 px-5 pb-5 pt-2 flex flex-row">
                  <AlertDialogCancel className="flex-1 bg-white/10 border-white/10 hover:bg-white/15 text-white rounded-2xl h-11">إلغاء</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={confirmEndSession}
                    className="flex-1 bg-red-500 hover:bg-red-600 text-white rounded-2xl font-bold h-11"
                  >
                     تأكيد الإنهاء وحفظ النقاط
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

              {/* Destructive actions, visually separated */}
              <span className="hidden xl:block w-px h-7 bg-white/10 shrink-0 mx-1" aria-hidden="true" />
              <button
                onClick={resetAllPoints}
                disabled={reset.isPending}
                className="btn-glass hidden xl:inline-flex h-11 px-3 2xl:px-4 shrink-0 whitespace-nowrap !text-[#ff6961] hover:!bg-[#ff453a]/15 hover:!border-[#ff453a]/40"
                title="تصفير كل النقاط"
                aria-label="تصفير كل النقاط"
              >
                <RefreshCw className="w-4 h-4" />
                <span className="hidden 2xl:inline">تصفير كل النقاط</span>
              </button>
              <button
                onClick={hideSessionStudents}
                className="btn-glass hidden xl:inline-flex h-11 px-3 2xl:px-4 shrink-0 whitespace-nowrap !text-[#ff6961] hover:!bg-[#ff453a]/15 hover:!border-[#ff453a]/40"
                title="إخفاء طلاب الحصة"
                aria-label="إخفاء طلاب الحصة"
              >
                <Trash2 className="w-4 h-4" />
                <span className="hidden 2xl:inline">إخفاء طلاب الحصة</span>
              </button>
          </div>
        </header>

        {/* Mobile action sheet (iOS style) */}
        <Drawer open={showMenu} onOpenChange={setShowMenu}>
          <DrawerContent dir="rtl">
            <DrawerTitle className="px-5 pt-3 pb-1 text-center text-sm font-semibold text-secondary-apple">
              إجراءات الحصة
            </DrawerTitle>
            <DrawerDescription className="sr-only">نسخ النتائج، التقرير، إنهاء الحصة، وإدارة النقاط</DrawerDescription>
            <div className="px-4 pt-3 space-y-3 overflow-y-auto">
              <div className="sheet-group">
                <button className="sheet-row" onClick={fromMenu(copyResults)}>
                  <span className="sheet-icon bg-[#0a84ff]"><Copy className="w-4 h-4" /></span>
                  نسخ النتائج
                </button>
                <button className="sheet-row" onClick={fromMenu(() => setShowReport(true))}>
                  <span className="sheet-icon bg-[#ff9f0a]"><Trophy className="w-4 h-4" /></span>
                  تقرير النتائج
                </button>
                <button className="sheet-row" onClick={fromMenu(() => setShowEndReport(true))}>
                  <span className="sheet-icon bg-[#636366]"><LogOut className="w-4 h-4" /></span>
                  إنهاء الحصة
                </button>
              </div>
              <div className="sheet-group">
                <button className="sheet-row !text-[#ff6961]" onClick={fromMenu(resetAllPoints)} disabled={reset.isPending}>
                  <span className="sheet-icon bg-[#ff453a] text-white"><RefreshCw className="w-4 h-4" /></span>
                  تصفير كل النقاط
                </button>
                <button className="sheet-row !text-[#ff6961]" onClick={fromMenu(hideSessionStudents)}>
                  <span className="sheet-icon bg-[#ff453a] text-white"><Trash2 className="w-4 h-4" /></span>
                  إخفاء طلاب الحصة
                </button>
              </div>
              <button onClick={() => setShowMenu(false)} className="btn-glass w-full h-14 text-base !rounded-2xl">
                إلغاء
              </button>
            </div>
          </DrawerContent>
        </Drawer>

        <main className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-8">

          {/* Answer Key Section */}
          <div className="lg:col-span-4 space-y-6">
            <div className="glass-panel p-4 sm:p-6">
              <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-white">
                <CheckCircle className="w-5 h-5 text-[#0a84ff]" />
                Set Correct Answer
              </h2>
              <div className="grid grid-cols-2 gap-4 mb-6">
                {currentChoices.map((opt) => (
                  <BigButton
                    key={opt}
                    label={opt}
                    variant="outline"
                    selected={correctAnswer === opt}
                    className={cn(
                      "h-24 text-2xl transition-all",
                      correctAnswer === opt && "!bg-[linear-gradient(180deg,rgba(10,132,255,0.75),rgba(10,132,255,0.45))] !border-white/60 border-2"
                    )}
                    onClick={() => apiRequest("POST", "/api/teacher/answer", { answer: opt, customChoices })}
                  />
                ))}
              </div>

              <div className="space-y-4 pt-4 border-t border-white/10">
                <h3 className="text-sm font-bold text-secondary-apple mb-2">خيارات مخصصة (مثال: نعم,لا)</h3>
                <div className="flex gap-2">
                  <Input 
                    placeholder="فصل الخيارات بفاصلة..." 
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    className="field !h-11 !text-base"
                  />
                  <button onClick={handleSetCustomChoices} className="btn-primary !min-h-[2.75rem] h-11 !px-4 !text-base shrink-0">تحديث</button>
                </div>
              </div>
            </div>

            <div className="glass-panel p-4 sm:p-6">
              <h3 className="font-bold text-white mb-3 flex items-center gap-2">
                <Microscope className="w-5 h-5 text-[#64d2ff]" />
                Lab Stats
              </h3>
              <div className="space-y-2 text-sm font-medium text-foreground/80">
                <div className="flex justify-between">
                  <span className="text-secondary-apple">Total Students</span>
                  <span className="font-bold text-white">{students.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-secondary-apple">Responses</span>
                  <span className="font-bold text-white">
                    {students.filter(s => s.lastAnswer).length} / {students.length}
                  </span>
                </div>
                <div className="pt-3 border-t border-white/10">
                  <button
                    onClick={() => apiRequest("POST", "/api/teacher/toggle-accuracy", { show: !showAccuracy })}
                    className={cn(
                      "w-full flex items-center justify-between px-4 py-3 rounded-xl font-bold text-sm transition-all border-2",
                      showAccuracy
                        ? "bg-[#30d158]/15 border-[#30d158]/40 text-[#30d158] hover:bg-[#30d158]/20"
                        : "bg-white/5 border-white/10 text-white/50 hover:bg-white/10"
                    )}
                  >
                    <span>إظهار الدقة % للطلاب</span>
                    <span className={cn(
                      "w-10 h-5 rounded-full relative transition-all",
                      showAccuracy ? "bg-[#30d158]" : "bg-white/20"
                    )}>
                      <span className={cn(
                        "absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all",
                        showAccuracy ? "right-0.5" : "left-0.5"
                      )} />
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Students Grid */}
          <div className="lg:col-span-8">
            <div className="glass-panel p-4 sm:p-6 sm:min-h-[500px]">
              <h2 className="text-lg sm:text-xl font-bold mb-4 sm:mb-6 text-white text-right">قائمة الطلاب والنتائج</h2>

              {/* Phones: one row per student instead of a 6-column table */}
              <div className="md:hidden mb-6 space-y-2" dir="rtl">
                {students.length === 0 && (
                  <p className="py-6 text-center text-sm text-tertiary-apple">لا يوجد طلاب في الحصة بعد</p>
                )}
                {students.map((student) => {
                  const acc = student.totalAnswers > 0
                    ? Math.round((student.correctAnswersCount / student.totalAnswers) * 100)
                    : null;
                  const tone =
                    student.isCorrect === true ? "border-[#30d158]/40 bg-[#30d158]/10"
                    : student.isCorrect === false ? "border-[#ff453a]/40 bg-[#ff453a]/10"
                    : student.lastAnswer ? "border-[#ffd60a]/30 bg-[#ffd60a]/[0.07]"
                    : "border-white/[0.07] bg-white/[0.04]";
                  return (
                    <div key={student.id} className={cn("flex items-center gap-3 rounded-2xl border px-3 py-2.5", tone)}>
                      <div className={cn(
                        "w-10 h-10 shrink-0 rounded-full flex items-center justify-center font-black text-base",
                        student.isCorrect === true ? "bg-[#30d158] text-black"
                          : student.isCorrect === false ? "bg-[#ff453a] text-white"
                          : student.lastAnswer ? "bg-[#ffd60a] text-black"
                          : "bg-white/10 text-white/40"
                      )}>
                        {student.lastAnswer ?? "–"}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-white truncate">{student.name}</p>
                        <p className="text-xs text-secondary-apple tabular-nums">
                          {student.lastAnswer
                            ? <>{student.isCorrect === true ? "صح" : student.isCorrect === false ? "خطأ" : "قيد الانتظار"}{student.responseTime ? ` · ${student.responseTime}s` : ""}</>
                            : "في الانتظار"}
                          {showAccuracy && acc !== null && <> · دقة {acc}%</>}
                        </p>
                      </div>
                      <button
                        onClick={() => { setSelectedStudentId(student.id); setPointAdjustValue("1"); }}
                        className="btn-glass h-10 px-3 shrink-0 tabular-nums !text-white"
                        aria-label={`تعديل نقاط ${student.name}`}
                      >
                        {student.score}
                        <Plus className="w-3.5 h-3.5 text-[#0a84ff]" />
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`هل تريد إخفاء ${student.name} من الحصة؟ الحساب والنقاط سيظلان محفوظين.`)) {
                            apiRequest("DELETE", `/api/students/${student.id}`).then(() => refetch());
                          }
                        }}
                        className="w-10 h-10 shrink-0 flex items-center justify-center rounded-xl text-[#ff6961] hover:bg-[#ff453a]/15"
                        aria-label={`إخفاء ${student.name} من الحصة`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto mb-8">
                <table className="w-full text-right border-collapse">
                  <thead>
                    <tr className="border-b border-white/10">
                      <th className="p-3 text-xs font-semibold uppercase tracking-wide text-tertiary-apple">اسم الطالب</th>
                      <th className="p-3 text-xs font-semibold uppercase tracking-wide text-tertiary-apple">الحالة</th>
                      <th className="p-3 text-xs font-semibold uppercase tracking-wide text-tertiary-apple">النتيجة</th>
                      {showAccuracy && <th className="p-3 text-xs font-semibold uppercase tracking-wide text-tertiary-apple text-center">الدقة</th>}
                      <th className="p-3 text-xs font-semibold uppercase tracking-wide text-tertiary-apple text-center">النقاط</th>
                       <th className="p-3 text-xs font-semibold uppercase tracking-wide text-tertiary-apple text-center">إخفاء من الحصة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map((student) => {
                      const acc = student.totalAnswers > 0
                        ? Math.round((student.correctAnswersCount / student.totalAnswers) * 100)
                        : null;
                      return (
                      <tr key={student.id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                        <td className="p-3 font-bold text-white">{student.name}</td>
                        <td className="p-3">
                          {student.lastAnswer ? (
                            <div className="flex flex-col">
                              <span className="text-[#64d2ff] font-medium">تمت الإجابة ({student.lastAnswer})</span>
                              {student.responseTime && (
                                <span className="mt-0.5 w-fit text-[11px] text-[#ffd60a] tabular-nums bg-[#ffd60a]/10 px-1.5 rounded-md">Time: {student.responseTime}s</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground italic">في الانتظار</span>
                          )}
                        </td>
                        <td className="p-3">
                          {student.isCorrect === true && <span className="text-[#30d158] font-bold">✓ صح</span>}
                          {student.isCorrect === false && <span className="text-[#ff6961] font-bold">✗ خطأ</span>}
                          {student.isCorrect === null && student.lastAnswer && <span className="text-amber-400 font-medium">قيد الانتظار</span>}
                          {!student.lastAnswer && <span className="text-gray-300">-</span>}
                        </td>
                        {showAccuracy && (
                          <td className="p-3 text-center font-bold">
                            {acc !== null ? (
                              <span className={acc >= 80 ? "text-green-400" : acc >= 50 ? "text-yellow-400" : "text-red-400"}>
                                {acc}%
                              </span>
                            ) : (
                              <span className="text-gray-500">-</span>
                            )}
                          </td>
                        )}
                        <td className="p-3 text-center font-bold tabular-nums text-white cursor-pointer" onClick={() => {
                          setSelectedStudentId(student.id);
                          setPointAdjustValue("0");
                        }}>
                          <div className="flex items-center justify-center gap-2">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudentId(student.id);
                                setPointAdjustValue("1");
                              }}
                              className="p-1 text-[#0a84ff] hover:bg-[#0a84ff]/15 rounded-full"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                            <span 
                              className="cursor-pointer hover:underline underline-offset-4 text-white"
                              onClick={() => {
                                setSelectedStudentId(student.id);
                                setPointAdjustValue("0");
                              }}
                            >
                              {student.score}
                            </span>
                          </div>
                        </td>
                        <td className="p-3 text-center">
                          <button
                            onClick={() => {
                              if (confirm(`هل تريد إخفاء ${student.name} من الحصة؟ الحساب والنقاط سيظلان محفوظين.`)) {
                                apiRequest("DELETE", `/api/students/${student.id}`).then(() => refetch());
                              }
                            }}
                            className="p-2 text-[#ff6961] hover:bg-[#ff453a]/15 rounded-lg"
                            title="إخفاء الطالب من الحصة مع الاحتفاظ بالحساب والنقاط"
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <h3 className="text-lg font-bold mb-4 text-white">لوحة الصور</h3>
              {students.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-64 text-muted-foreground">
                  <Users className="w-16 h-16 mb-4 opacity-20" />
                  <p>Waiting for students to join...</p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
                  <AnimatePresence>
                    {students.map((student) => (
                      <motion.div
                        key={student.id}
                        initial={{ opacity: 0, scale: 0.8 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        className={cn(
                          "relative p-4 rounded-[1.2rem] border flex flex-col items-center text-center gap-2 bg-white/[0.05] border-white/10",
                          student.lastAnswer 
                            ? student.isCorrect === true
                              ? "!border-[#30d158]/60 !bg-[#30d158]/[0.12]" 
                              : student.isCorrect === false
                                ? "!border-[#ff453a]/60 !bg-[#ff453a]/[0.12]"
                                : "!border-[#ffd60a]/60 !bg-[#ffd60a]/10"
                            : "hover:border-white/20"
                        )}
                      >
                        <div className="w-14 h-14 rounded-full overflow-hidden bg-gradient-to-b from-white/20 to-white/5 flex items-center justify-center font-bold text-lg text-white mb-1 border border-white/15">
                          {photos[student.id] ? (
                            <img src={photos[student.id]} alt={student.name} className="w-full h-full object-cover" />
                          ) : (
                            <Atom className="w-6 h-6" />
                          )}
                        </div>
                        <div className="font-bold truncate w-full text-white" title={student.name}>
                          {student.name}
                        </div>
                        <div className="text-sm font-bold tabular-nums bg-white/10 text-white px-2 py-1 rounded-lg w-full">
                          Score: {student.score}
                        </div>
                        
                        {/* Status Badge */}
                        {student.lastAnswer && (
                          <div className={cn(
                            "absolute -top-2 -right-2 w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-sm border-2 border-[#1c1c1e]",
                            student.isCorrect === true ? "bg-[#30d158]" : 
                            student.isCorrect === false ? "bg-[#ff453a]" : "bg-[#ff9f0a]"
                          )}>
                            {student.lastAnswer}
                          </div>
                        )}
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </div>
          </div>
        </main>
        
        <Dialog open={selectedStudentId !== null} onOpenChange={(open) => !open && setSelectedStudentId(null)}>
          <DialogContent className="bg-[#1c1c1e] border-white/10 text-white max-w-sm rounded-3xl">
            <DialogHeader>
              <DialogTitle className="text-xl font-bold text-center text-white">تعديل النقاط للطالب</DialogTitle>
              <DialogDescription className="text-center text-gray-400">
                {students.find(s => s.id === selectedStudentId)?.name}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="flex gap-2">
                <Input 
                  type="number" 
                  value={pointAdjustValue} 
                  onChange={(e) => setPointAdjustValue(e.target.value)}
                  className="bg-white/5 border-white/10 text-white text-center text-xl h-14 rounded-xl"
                  placeholder="عدد النقاط"
                />
              </div>
              <p className="text-xs text-center text-gray-500">استخدم أرقام سالبة للخصم (مثال: -5)</p>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button 
                variant="outline" 
                onClick={() => setSelectedStudentId(null)}
                className="rounded-xl border-white/10 hover:bg-white/5 text-white h-12"
              >
                إلغاء
              </Button>
              <Button 
                onClick={handlePointAdjustment}
                className="rounded-xl bg-primary hover:opacity-90 text-primary-foreground font-bold h-12"
              >
                تأكيد التعديل
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

      </div>
    </div>
  );
}
