import { useEffect, useState, useRef } from "react";
import { useSocket } from "@/hooks/use-socket";
import { useTeacherActions } from "@/hooks/use-teacher";
import { useStudentsList } from "@/hooks/use-students";
import { AnimatedBackground } from "@/components/AnimatedBackground";
import { BigButton } from "@/components/BigButton";
import { motion, AnimatePresence } from "framer-motion";
import { FlaskConical, Beaker, Microscope, Atom, Plus, Copy, LogOut, Trophy, Users, RefreshCw, Play, Pause, Trash2, CheckCircle, Check, MoreHorizontal, Share2, Download, Image as ImageIcon } from "lucide-react";
import { ResultsCard } from "@/components/ResultsCard";
import { CheatCount, CheatPanel, CheatPopups } from "@/components/CheatAlerts";
import { drawResultsImage } from "@/lib/resultsImage";
import { answerBadge, isTypedAnswer } from "@/lib/answerBadge";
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
import type { CheatAlert } from "@shared/anti-cheat";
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
  const [cheatAlerts, setCheatAlerts] = useState<CheatAlert[] | null>(null);
  const [guard, setGuard] = useState({ enabled: true, active: false });
  const [customInput, setCustomInput] = useState("");
  const [pointAdjustValue, setPointAdjustValue] = useState<string>("0");
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(null);
  const [photos, setPhotos] = useState<Record<number, string>>({});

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

  // ---- Results image -------------------------------------------------------
  // The image is rendered from an off-screen, fixed-width <ResultsCard> (same
  // look on every device) and cached while the report is open, so copy/share
  // run instantly inside the tap. Browsers (Safari especially) refuse
  // clipboard/share calls that happen seconds after the tap.
  // Drawn directly with the canvas API (see lib/resultsImage.ts) instead of
  // html2canvas, which mis-positioned and clipped Arabic names.
  const renderResultsPng = (): Promise<Blob> =>
    drawResultsImage({ students, photos, showAccuracy });

  const [imageBusy, setImageBusy] = useState(false);
  const pngJob = useRef<{ version: number; promise: Promise<Blob> } | null>(null);
  // Bumped whenever the data changes, so a render of stale data is never reused.
  const pngVersion = useRef(0);
  const pngCache = useRef<{ version: number; blob: Blob } | null>(null);

  const getResultsPng = () => {
    const version = pngVersion.current;
    if (pngCache.current?.version === version) return Promise.resolve(pngCache.current.blob);
    if (!pngJob.current || pngJob.current.version !== version) {
      const promise = renderResultsPng().then((b) => {
        if (pngVersion.current === version) pngCache.current = { version, blob: b };
        return b;
      });
      pngJob.current = { version, promise };
      promise.finally(() => {
        if (pngJob.current?.promise === promise) pngJob.current = null;
      }).catch(() => {});
    }
    return pngJob.current.promise;
  };

  const resultsFileName = () => `نتائج-الحصة-${new Date().toISOString().slice(0, 10)}.png`;

  const downloadPng = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = resultsFileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const copyResultsImage = async () => {
    setImageBusy(true);
    // Start the clipboard write synchronously inside the tap, handing it a
    // promise for the PNG (supported by Chrome/Edge/Safari).
    const png = getResultsPng();
    try {
      if (!window.isSecureContext || !navigator.clipboard?.write || typeof ClipboardItem === "undefined") {
        throw new Error("clipboard unavailable");
      }
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      toast({ title: "تم نسخ الصورة", description: "الصقها في واتساب أو أي مكان" });
    } catch {
      // Clipboard not allowed here (e.g. http on the local network, or an
      // older browser): save the image instead of failing silently.
      try {
        downloadPng(await png);
        toast({ title: "تم حفظ الصورة", description: "المتصفح هنا مش بيسمح بنسخ الصور، فاتحفظت في التنزيلات" });
      } catch {
        toast({ title: "تعذر تجهيز الصورة", description: "جرّب تاني بعد ثانية", variant: "destructive" });
      }
    } finally {
      setImageBusy(false);
    }
  };

  const canShareFiles =
    typeof navigator !== "undefined" &&
    !!navigator.canShare &&
    (() => {
      try {
        return navigator.canShare({ files: [new File([""], "x.png", { type: "image/png" })] });
      } catch {
        return false;
      }
    })();

  const shareResultsImage = async () => {
    setImageBusy(true);
    try {
      const blob = await getResultsPng();
      const file = new File([blob], resultsFileName(), { type: "image/png" });
      try {
        await navigator.share({ files: [file], title: "نتائج الحصة" });
      } catch (e: any) {
        if (e?.name === "AbortError") return; // user closed the share sheet
        downloadPng(blob);
        toast({ title: "تم حفظ الصورة", description: "المشاركة مش متاحة، فاتحفظت في التنزيلات" });
      }
    } catch {
      toast({ title: "تعذر تجهيز الصورة", description: "جرّب تاني بعد ثانية", variant: "destructive" });
    } finally {
      setImageBusy(false);
    }
  };

  const downloadResultsImage = async () => {
    setImageBusy(true);
    try {
      downloadPng(await getResultsPng());
    } catch {
      toast({ title: "تعذر تجهيز الصورة", description: "جرّب تاني بعد ثانية", variant: "destructive" });
    } finally {
      setImageBusy(false);
    }
  };

  const [showEndReport, setShowEndReport] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showMenu, setShowMenu] = useState(false);

  // Pre-render the results image while the report is open (and re-render,
  // debounced, if scores/photos change), so copy/share are instant.
  useEffect(() => {
    pngVersion.current++;
    if (!showReport) return;
    const t = window.setTimeout(() => {
      getResultsPng().catch(() => {});
    }, 700);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showReport, students, photos, showAccuracy]);

  const nextQuestion = () => {
    setCompleteInput("");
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
      setQuestionMode(state.questionMode === "complete" ? "complete" : "choose");
      if (typeof state.showAccuracy === "boolean") setShowAccuracy(state.showAccuracy);
      setGuard({ enabled: !!state.guardEnabled, active: !!state.guardActive });
    });

    onMessage("CHEAT_UPDATE", setCheatAlerts);

    onMessage("PHOTO_ADDED", (payload: any) => {
      if (payload && payload.studentId && payload.photo) {
        setPhotos((prev) => ({ ...prev, [payload.studentId]: payload.photo }));
      }
    });
  }, [onMessage]);

  // ---- Question type: "choose" (A/B/C/D) or "complete" (typed answer) ----
  const [questionMode, setQuestionMode] = useState<"choose" | "complete">("choose");
  const [completeInput, setCompleteInput] = useState("");
  const [savingAnswer, setSavingAnswer] = useState(false);

  const switchMode = async (mode: "choose" | "complete") => {
    if (mode === questionMode) return;
    // Switching starts a fresh question. Only ask when it would throw away
    // answers students already sent; otherwise it's a single tap.
    const answered = students.filter((s) => s.lastAnswer).length;
    if (answered > 0 && !confirm(`${answered} طالب جاوبوا على السؤال الحالي. تغيير النوع هيبدأ سؤال جديد. تكمل؟`)) return;
    setQuestionMode(mode);
    setCompleteInput("");
    try {
      await apiRequest("POST", "/api/teacher/mode", { mode });
    } catch {
      toast({ title: "تعذر تغيير نوع السؤال", variant: "destructive" });
    }
  };

  // One tap confirms: no second "are you sure".
  const confirmCompleteAnswer = async () => {
    const answer = completeInput.trim();
    if (!answer || savingAnswer) return;
    setSavingAnswer(true);
    try {
      await apiRequest("POST", "/api/teacher/answer", { answer, mode: "complete" });
      toast({ title: "اتأكدت الإجابة ✓", description: "الطلبة يقدروا يكتبوا إجاباتهم دلوقتي" });
    } catch {
      toast({ title: "تعذر حفظ الإجابة", description: "جرّب تاني", variant: "destructive" });
    } finally {
      setSavingAnswer(false);
    }
  };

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
  const cheatCount = (studentId: number) => cheatAlerts?.filter((alert) => alert.studentId === studentId).length ?? 0;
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
              <DialogContent className="bg-[#141417] border-white/10 text-white w-[94vw] max-w-lg max-h-[90dvh] overflow-y-auto rounded-[1.75rem] p-0 gap-0">
                <DialogTitle className="sr-only">تقرير النتائج</DialogTitle>
                <DialogDescription className="sr-only">ترتيب الطلاب ونقاطهم، مع نسخ أو مشاركة الصورة</DialogDescription>

                {/* What the teacher sees */}
                <ResultsCard students={students} photos={photos} showAccuracy={showAccuracy} />

                {/* Calm action bar */}
                <div className="sticky bottom-0 bg-[#141417] border-t border-white/[0.08] p-4 pb-safe grid grid-cols-2 gap-2">
                  <button
                    onClick={copyResultsImage}
                    disabled={imageBusy}
                    className="btn-primary col-span-2 !min-h-[3rem] h-12 !text-base"
                  >
                    <ImageIcon className="w-5 h-5" />
                    {imageBusy ? "جاري تجهيز الصورة..." : "نسخ كصورة"}
                  </button>
                  {canShareFiles ? (
                    <button onClick={shareResultsImage} disabled={imageBusy} className="btn-glass h-11 text-sm">
                      <Share2 className="w-4 h-4" />
                      مشاركة
                    </button>
                  ) : (
                    <button onClick={downloadResultsImage} disabled={imageBusy} className="btn-glass h-11 text-sm">
                      <Download className="w-4 h-4" />
                      تحميل الصورة
                    </button>
                  )}
                  <button onClick={copyResults} className="btn-glass h-11 text-sm">
                    <Copy className="w-4 h-4" />
                    نسخ كنص
                  </button>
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

        <CheatPanel alerts={cheatAlerts ?? []} onClear={() => apiRequest("DELETE", "/api/teacher/cheat-alerts")} />

        <main className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-8">

          {/* Answer Key Section */}
          <div className="lg:col-span-4 space-y-6">
            <div className="glass-panel p-4 sm:p-6">
              <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-white">
                <CheckCircle className="w-5 h-5 text-[#0a84ff]" />
                Set Correct Answer
              </h2>

              {/* Question type */}
              <div className="segmented mb-4" role="tablist" aria-label="نوع السؤال">
                <button role="tab" data-active={questionMode === "choose"} aria-selected={questionMode === "choose"} onClick={() => switchMode("choose")}>
                  اختيارات
                </button>
                <button role="tab" data-active={questionMode === "complete"} aria-selected={questionMode === "complete"} onClick={() => switchMode("complete")}>
                  Complete
                </button>
              </div>

              {questionMode === "complete" ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    confirmCompleteAnswer();
                  }}
                  className="space-y-3"
                >
                  <input
                    value={completeInput}
                    onChange={(e) => setCompleteInput(e.target.value)}
                    placeholder="اكتب الإجابة الصحيحة"
                    maxLength={200}
                    dir="auto"
                    autoComplete="off"
                    enterKeyHint="done"
                    className="field !h-14 !text-xl text-center font-bold"
                  />
                  {/* One tap: sets the answer key AND switches students to typing. */}
                  <button
                    type="submit"
                    disabled={!completeInput.trim() || savingAnswer}
                    className="btn-primary w-full !text-lg"
                  >
                    <Check className="w-5 h-5" strokeWidth={3} />
                    {savingAnswer ? "جاري الحفظ..." : correctAnswer ? "تحديث الإجابة" : "تأكيد الإجابة"}
                  </button>
                  {correctAnswer ? (
                    <div className="flex items-center gap-2 rounded-2xl border border-[#30d158]/40 bg-[#30d158]/10 px-3 py-2.5">
                      <Check className="w-4 h-4 shrink-0 text-[#30d158]" strokeWidth={3} />
                      <span className="text-sm text-secondary-apple shrink-0">الإجابة المعتمدة:</span>
                      <span className="font-bold text-white truncate" dir="auto">{correctAnswer}</span>
                    </div>
                  ) : (
                    <p className="text-xs text-tertiary-apple text-center">الطلبة مش هيقدروا يجاوبوا قبل ما تأكد الإجابة</p>
                  )}
                  <p className="text-[11px] leading-relaxed text-tertiary-apple">
                    التصحيح بيتجاهل المسافات والتشكيل والهمزات وحالة الحروف. لو فيه أكتر من إجابة صح افصل بينهم بـ <span className="font-bold text-white/60">|</span>
                  </p>
                </form>
              ) : (
              <>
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
              </>
              )}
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
                <div>
                  <button
                    onClick={() => apiRequest("POST", "/api/teacher/anti-cheat", { enabled: !guard.enabled })}
                    role="switch"
                    aria-checked={guard.enabled}
                    className={cn(
                      "w-full flex items-center justify-between px-4 py-3 rounded-xl font-bold text-sm transition-all border-2",
                      guard.enabled
                        ? "bg-[#30d158]/15 border-[#30d158]/40 text-[#30d158] hover:bg-[#30d158]/20"
                        : "bg-white/5 border-white/10 text-white/50 hover:bg-white/10"
                    )}
                  >
                    <span>الحماية من الغش</span>
                    <span className={cn(
                      "w-10 h-5 rounded-full relative transition-all",
                      guard.enabled ? "bg-[#30d158]" : "bg-white/20"
                    )}>
                      <span className={cn(
                        "absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all",
                        guard.enabled ? "right-0.5" : "left-0.5"
                      )} />
                    </span>
                  </button>
                  <p className="mt-1.5 px-1 text-xs text-tertiary-apple" dir="rtl">
                    {!guard.enabled
                      ? "مقفولة: مفيش سرينة ولا تنبيهات"
                      : guard.active
                        ? "شغالة دلوقتي لحد ما تنهي الحصة"
                        : "هتشتغل لوحدها مع أول سؤال"}
                  </p>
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
                        {answerBadge(student.lastAnswer, student.isCorrect)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-white truncate">{student.name}<CheatCount count={cheatCount(student.id)} /></p>
                        {isTypedAnswer(student.lastAnswer) && (
                          <p className="text-sm text-white/85 truncate" dir="auto">"{student.lastAnswer}"</p>
                        )}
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
                        <td className="p-3 font-bold text-white">{student.name}<CheatCount count={cheatCount(student.id)} /></td>
                        <td className="p-3">
                          {student.lastAnswer ? (
                            <div className="flex flex-col">
                              <span className="text-[#64d2ff] font-medium block max-w-[260px] truncate" dir="auto" title={student.lastAnswer}>تمت الإجابة ({student.lastAnswer})</span>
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
                          )} title={student.lastAnswer}>
                            {answerBadge(student.lastAnswer, student.isCorrect)}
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
        
        <CheatPopups alerts={cheatAlerts} />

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
