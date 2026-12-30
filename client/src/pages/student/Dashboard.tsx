import { useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { useSocket } from "@/hooks/use-socket";
import { useStudentSubmit } from "@/hooks/use-students";
import { useAntiCheat } from "@/hooks/use-anti-cheat";
import { AnimatedBackground } from "@/components/AnimatedBackground";
import { BigButton } from "@/components/BigButton";
import { AppDownloadCard } from "@/components/AppDownloadCard";
import { motion, AnimatePresence } from "framer-motion";
import { FlaskConical, Beaker, Atom, Microscope, Star, Check, X, Clock, Trophy, AlertCircle, RefreshCw, LogOut, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { fireConfetti, vibrate } from "@/lib/confetti";
import { initSounds, unlockAudio, playCorrect, playWrong, playStreak, playFirstPlace } from "@/lib/sounds";

export default function StudentDashboard() {
  useEffect(() => {
    // Hidden style to remove Replit badge
    const style = document.createElement('style');
    style.innerHTML = `
      iframe[src*="replit.com"], 
      .replit-badge, 
      [title="Built with Replit"] { 
        display: none !important; 
        visibility: hidden !important; 
        opacity: 0 !important;
        pointer-events: none !important;
      }
    `;
    document.head.appendChild(style);
    return () => { document.head.removeChild(style); };
  }, []);

  const [, setLocation] = useLocation();
  const { onMessage } = useSocket();
  const submit = useStudentSubmit();
  const { toast } = useToast();
  
  const [studentId, setStudentId] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [grade, setGrade] = useState<string | null>(null);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [isAccepting, setIsAccepting] = useState(false);
  const [customChoices, setCustomChoices] = useState<string[] | null>(null);
  const [result, setResult] = useState<{ correct: boolean; message: string; doublePoints?: boolean; newScore?: number; newSessionScore?: number } | null>(null);
  const [score, setScore] = useState(0);
  const [sessionScore, setSessionScore] = useState(0);
  const [totalAnswers, setTotalAnswers] = useState(0);
  const [correctAnswersCount, setCorrectAnswersCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [showAccuracy, setShowAccuracy] = useState(true);
  const [isRetry, setIsRetry] = useState(false);
  const [hasRetried, setHasRetried] = useState(false);
  const [questionId, setQuestionId] = useState(0);
  const [questionMode, setQuestionMode] = useState<"choose" | "complete">("choose");
  const [typedAnswer, setTypedAnswer] = useState("");
  const [guardActive, setGuardActive] = useState(false);
  const { leave: reportLeave } = useAntiCheat(guardActive, () => {
    toast({
      variant: "destructive",
      title: "🚨 خرجت من صفحة الكويز",
      description: "اسمك ظهر عند المدرس. خليك في الصفحة لحد ما الحصة تخلص.",
    });
  });
  const isRetryRef = useRef(isRetry);
  const resultRef = useRef(result);
  const lastResultSyncKey = useRef<string | null>(null);

  const resetRefresh = () => {};
  const [teacherHasAnswer, setTeacherHasAnswer] = useState(false);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  // The leaderboard arrives every 2s (poll) and on every WebSocket update.
  // Only replace state when something visible changed; otherwise the whole
  // dashboard re-rendered every couple of seconds for nothing.
  const leaderboardSig = useRef("");
  const setLeaderboardIfChanged = (students: any[]) => {
    const sorted = [...students].sort((a, b) => b.score - a.score);
    const sig = sorted.map((s) => `${s.id}:${s.score}:${s.name}:${s.archivedAt ? 1 : 0}`).join("|");
    if (sig === leaderboardSig.current) return;
    leaderboardSig.current = sig;
    setLeaderboard(sorted);
  };
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [startTime, setStartTime] = useState<number | null>(null);

  useEffect(() => {
    isRetryRef.current = isRetry;
    resultRef.current = result;
  }, [isRetry, result]);

  useEffect(() => {
    if (isAccepting && !selectedAnswer && !result) {
      setStartTime(performance.now());
    }
  }, [isAccepting, selectedAnswer, result]);

  // Restore quickly from local storage, then verify/sync the durable account
  // from the HttpOnly cookie. This also works after a server restart.
  useEffect(() => {
    const storedId = localStorage.getItem("studentId");
    const storedName = localStorage.getItem("studentName");

    if (storedId && storedName) {
      setStudentId(storedId);
      setName(storedName);
    }

    let firstSync = true;
    const syncStudent = async () => {
      try {
        const response = await fetch("/api/student/me", {
          credentials: "include",
          cache: "no-store",
        });
        if (!response.ok) throw new Error("not signed in");
        const student = await response.json();
        setStudentId(String(student.id));
        setName(student.name);
        setGrade(student.grade ?? null);
        setScore(student.score ?? 0);
        setSessionScore(student.sessionScore ?? 0);
        localStorage.setItem("studentId", String(student.id));
        localStorage.setItem("studentName", student.name);
      } catch {
        if (firstSync && (!storedId || !storedName)) setLocation("/student/join");
      } finally {
        firstSync = false;
      }
    };
    syncStudent();
    // Skip polling while the phone screen is off / app in background.
    const syncInterval = window.setInterval(() => {
      if (!document.hidden) syncStudent();
    }, 2000);
    return () => window.clearInterval(syncInterval);
  }, [setLocation]);

  useEffect(() => {
    let mounted = true;
    const syncLeaderboard = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/students/leaderboard", {
          credentials: "include",
          cache: "no-store",
        });
        if (!response.ok) return;
        const students = await response.json();
        if (mounted) setLeaderboardIfChanged(students);
      } catch {
        // WebSocket updates continue to provide the live leaderboard.
      }
    };
    syncLeaderboard();
    const leaderboardInterval = window.setInterval(syncLeaderboard, 2000);
    return () => {
      mounted = false;
      window.clearInterval(leaderboardInterval);
    };
  }, []);

  const logout = async () => {
    // Before the request below: afterwards the server no longer knows who left.
    reportLeave("logout");
    await fetch("/api/student/logout", { method: "POST", credentials: "include" }).catch(() => {});
    localStorage.removeItem("studentId");
    localStorage.removeItem("studentName");
    setLocation("/student/join");
  };

  const correctMessages = [
    "برافو عليك 👏 دماغك دي محتاجة تتأمن عليها!",
    "إجابة صح 100%… واضح إنك مذاكر مش هزار 😎",
    "عاش يا نجم 🌟 كمل كده!",
    "الله ينور عليك 👌 إجابة مظبوطة!",
    "أنت كده بتجمع درجات مش بتهزر 💪",
    "إيه العظمة دي! صح يا بطل 🏆",
    "دماغ شغالة فل الفل 🔥",
    "حلو الكلام… الإجابة زي الفل!",
    "واضح إنك مركز ومصحي بدري 😄",
    "إجابة تقيلة 👌 ربنا يزيدك",
    "إنت كده داخل المنافسة بقوة 💥",
    "مظبوط يا معلم 👨‍🏫",
    "كده انت فهمان مش حافظ بس 👌",
    "الإجابة صح… وده مش صدفة 😉",
    "عاش التفكير 👏",
    "مستوى عالي النهارده 😎",
    "إيه التركيز ده!",
    "كده أنا أفرح بيك بقى 😄",
    "صح صح صح ✔️",
    "لو كل الإجابات كده… هتخلص المنهج بدري 😁",
    "الله عليك يا وحش 😎",
    "أيوه كده… ده الكلام الكبير!",
    "ده أنت طلعت تقيل أوي 💪",
    "إيه الثبات الانفعالي ده 👏",
    "عاش… كده اللعب على المكشوف!",
    "ده أنت جاي تلعب كبير بقى 🎬",
    "يا سلام على العظمة!",
    "كده انت بتقول أنا هنا أهو 😏",
    "ده شغل عالي أوي",
    "حلو أوي… أنا بحب الثقة دي",
    "ده أنت فاجئتني بصراحة 😄",
    "ياااه… ده انت فاهم اللعبة صح",
    "إحنا كده هنكسب البطولة 🏆",
    "تقفل ملف وتفتح التاني 👌",
    "أنت بتقول للمنهج أنا قدك",
    "ده أنت نجم الشباك النهارده 🌟",
    "كده أنت بتكتب التاريخ",
    "كبير يا كبير",
    "ده لعب عيال بالنسبة لك 😎",
    "أقف احتراما للعب التقيل 👏"
  ];

  const wrongMessages = [
    "لا يا بطل… حاول تاني بس المرة دي شغل دماغك شوية 😅",
    "قريب… بس مش للدرجة دي 😄",
    "الإجابة دي عايزة إعادة نظر 👀",
    "لأ خالص 😂 بس حلو إنك حاولت",
    "شكلك كنت سرحان ثانية كده",
    "لأ… دي محتاجة مراجعة سريعة",
    "إحنا مش بعيدين… بس لسه مجتش",
    "المحاولة جميلة بس الإجابة لأ 😅",
    "ركز بس وهتوصل",
    "لا يا عم مش كده خالص 😄",
    "دي إجابة من كوكب تاني 👽",
    "لأ… بس عندك فرصة تعوض",
    "حاول تفكر فيها تاني بهدوء",
    "الإجابة دي شكلها اتلخبطت منك",
    "كنت ماشي صح… وبعدين لفّيت فجأة 😂",
    "لأ… بس واضح إنك بتجرب",
    "ركز معايا كده شوية",
    "الإجابة دي محتاجة إنعاش",
    "لأ… بس المرة الجاية هتيجي صح",
    "متزعلش… الغلط بيعلّم 😉",
    "إيه يا عم الكلام ده 😅",
    "لا يا نجم… مش كده خالص",
    "أنت كنت داخل بثقة زيادة شوية 😂",
    "إيه التخبيص ده؟",
    "لأ لأ… كده الموضوع خرج عن السيطرة",
    "هو إحنا بنهزر ولا إيه 😄",
    "شكلك سمعت السؤال غلط",
    "دي إجابة محتاجة لجنة تقصي حقائق",
    "مين ضحك عليك وقالك كده؟ 😂",
    "أنت قلبت السيناريو خالص",
    "إيه الجرأة دي بس!",
    "لأ… دي طلعت حركة فيلم هندي",
    "كده إحنا محتاجين نرجع للمذاكرة",
    "أنت روحت بعيد أوي",
    "ده مش التويست اللي كنا مستنينه",
    "لأ يا معلم… رجعنا لنقطة الصفر",
    "كنت ماشي صح… وبوظتها في الآخر 😅",
    "ده مش مشهد النهاية اللي عايزينه",
    "لأ… دي محتاجة إعادة تصوير",
    "استنى بس… نعيد اللقطة تاني 🎬"
  ];

  // WebSocket Listeners
  useEffect(() => {
    onMessage("STATE_UPDATE", (state) => {
      // Students never receive the answer itself, only whether one is set.
      const hasAnswer = !!(state.hasAnswer ?? state.correctAnswer);
      setIsAccepting(state.isAcceptingAnswers);
      setTeacherHasAnswer(hasAnswer);
      setGuardActive(!!state.guardActive);
      setCustomChoices(state.customChoices);
      setQuestionMode(state.questionMode === "complete" ? "complete" : "choose");
      if (typeof state.questionId === "number") setQuestionId(state.questionId);
      if (typeof state.showAccuracy === "boolean") setShowAccuracy(state.showAccuracy);
      if (hasAnswer && !selectedAnswer && !result) {
        setStartTime(Date.now());
      }
      // Reset local state if quiz resets or new question starts
      if (state.isAcceptingAnswers && !hasAnswer) {
        setTypedAnswer("");
        setResult(null);
        resultRef.current = null;
        setSelectedAnswer(null);
        setShowLeaderboard(false);
        setIsRetry(false);
        isRetryRef.current = false;
        setHasRetried(false);
        lastResultSyncKey.current = null;
      }
    });

    onMessage("KICK_STUDENT", (payload: any) => {
      const myId = localStorage.getItem("studentId");
      if (payload && String(payload.studentId) === myId) {
        localStorage.removeItem("studentId");
        localStorage.removeItem("studentName");
        window.location.href = "/student/join";
      }
    });

    onMessage("KICK_ALL", () => {
      localStorage.removeItem("studentId");
      localStorage.removeItem("studentName");
      window.location.href = "/student/join";
    });

    onMessage("STUDENT_RESULT", (payload) => {
      // Sounds/confetti are played by the result effect, not here.
      setResult(payload);

       const resultPayload = payload as typeof payload & { doublePoints?: boolean; newScore?: number; newSessionScore?: number };
      if (resultPayload.doublePoints) {
        toast({
          title: "🎉 مبروك!",
          description: `لقد حصلت على ضعف النقاط! رصيدك الآن: ${resultPayload.newScore}`,
          variant: "default",
        });
      }
    });

    onMessage("TEACHER_ALERT", (payload: any) => {
      if (payload && payload.message) {
        toast({
          title: "تنبيه من المعلم",
          description: payload.message,
        });
      }
    });

    // We can also listen to general student updates to catch our own score updates
    onMessage("LEADERBOARD_UPDATE", (students) => {
      setLeaderboardIfChanged(students);
    });

    onMessage("STUDENTS_UPDATE", (students) => {
      const me = students.find(s => String(s.id) === localStorage.getItem("studentId"));
      if (me) {
        setScore(me.score);
         setSessionScore(me.sessionScore ?? 0);
        setTotalAnswers(me.totalAnswers ?? 0);
        setCorrectAnswersCount(me.correctAnswersCount ?? 0);
        setStreak(me.consecutiveCorrect ?? 0);
        // Show rank if student has answered
        if (me.lastAnswer) {
          setShowLeaderboard(true);
        }
        
        // Also sync result state if we reconnected
        if (me.lastAnswer && me.isCorrect !== null && !isRetryRef.current) {
          const resultKey = `${me.id}:${me.updatedAt ?? ""}:${me.lastAnswer}:${me.isCorrect}`;
          if (lastResultSyncKey.current === resultKey || resultRef.current) return;
          lastResultSyncKey.current = resultKey;
          const randomMessage = me.isCorrect 
            ? correctMessages[Math.floor(Math.random() * correctMessages.length)]
            : wrongMessages[Math.floor(Math.random() * wrongMessages.length)];
            
          setResult({
            correct: me.isCorrect,
            message: randomMessage
          });
          setSelectedAnswer(me.lastAnswer);
        } else if (!me.lastAnswer) {
          lastResultSyncKey.current = null;
          setSelectedAnswer(null);
          setResult(null);
          resultRef.current = null;
        }
      }
    });
  }, [onMessage]);

  const handleAnswer = (answer: string) => {
    resetRefresh();
    if (!isAccepting || (result?.correct) || submit.isPending) return;
    
    if (!teacherHasAnswer) {
      toast({
        variant: "destructive",
        title: "انتظر قليلاً",
        description: "WAITING FOR MR AHMED TO SET THE RIGHT ANSWER",
      });
      return;
    }
    
    setSelectedAnswer(answer);
  };

  const confirmAnswer = () => {
    unlockAudio();
    resetRefresh();
    const currentStudentId = studentId ?? localStorage.getItem("studentId");
    // "complete": the typed text; "choose": the selected option letter.
    const answerToSend = questionMode === "complete" ? typedAnswer.trim() : selectedAnswer;
    if (questionMode === "complete" && answerToSend && !teacherHasAnswer) {
      toast({ variant: "destructive", title: "انتظر قليلاً", description: "WAITING FOR MR AHMED TO SET THE RIGHT ANSWER" });
      return;
    }
    if (!currentStudentId || !answerToSend) {
      toast({
        title: "تعذر إرسال الإجابة",
        description: questionMode === "complete" ? "اكتب إجابتك ثم حاول مرة أخرى" : "اختر إجابة ثم حاول مرة أخرى",
        variant: "destructive",
      });
      return;
    }
    const parsedStudentId = Number.parseInt(currentStudentId, 10);
    if (!Number.isFinite(parsedStudentId)) {
      toast({
        title: "تعذر إرسال الإجابة",
        description: "جلسة الطالب غير صالحة، أعد تسجيل الدخول",
        variant: "destructive",
      });
      return;
    }
    const timeTaken = ((Date.now() - (startTime || Date.now())) / 1000).toFixed(3);
    submit.mutate({ id: parsedStudentId, answer: answerToSend, responseTime: timeTaken, isRetry });
  };

  const handleRetry = () => {
    if (!isAccepting) {
      toast({
        variant: "destructive",
        title: "المحاولة الثانية غير متاحة الآن",
        description: "انتظر حتى يفتح المدرس استقبال الإجابات",
      });
      return;
    }
    setResult(null);
    resultRef.current = null;
    setSelectedAnswer(null);
    setTypedAnswer("");
    setIsRetry(true);
    isRetryRef.current = true;
    setHasRetried(true);
    if (questionId > 0) localStorage.setItem(`hasRetried:${questionId}`, "true");
  };

  useEffect(() => {
    if (questionId <= 0) return;
    setHasRetried(localStorage.getItem(`hasRetried:${questionId}`) === "true");
  }, [questionId]);

  useEffect(() => {
    const response = submit.data as {
      correct?: boolean;
      message?: string;
      doublePoints?: boolean;
      newScore?: number;
      newSessionScore?: number;
    } | undefined;
    if (!response) return;
    if (typeof response.newScore === "number") setScore(response.newScore);
    if (typeof response.newSessionScore === "number") setSessionScore(response.newSessionScore);
    if (typeof response.correct === "boolean" && typeof response.message === "string") {
      setResult({
        correct: response.correct,
        message: response.message,
        doublePoints: response.doublePoints,
        newScore: response.newScore,
        newSessionScore: response.newSessionScore,
      });
    }
  }, [submit.data]);

  useEffect(() => {
    void initSounds();
    // Browsers only allow audio after a user gesture. Unlock on the first tap
    // anywhere, so sounds also work after a page reload / reconnect.
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Sound + confetti + vibration for every result, whichever path delivered it
  // (the answer's HTTP response or the STUDENTS_UPDATE sync). Once per
  // question; if the double-points info arrives after a plain result for the
  // same answer, only the extra double celebration plays.
  const celebrated = useRef<{ key: string; double: boolean } | null>(null);
  useEffect(() => {
    if (!result) return;
    const key = `${questionId}:${result.correct}`;
    const double = !!result.doublePoints;
    const prev = celebrated.current;
    if (prev && prev.key === key && (prev.double || !double)) return;
    const upgradeOnly = prev?.key === key;
    celebrated.current = { key, double };

    if (result.correct) {
      if (!upgradeOnly) playCorrect();
      if (double) playStreak();
      fireConfetti(double);
      vibrate(double ? [30, 40, 30, 40, 60] : 40);
    } else {
      playWrong();
      vibrate([60, 40, 60]);
    }
  }, [result, questionId]);

  // Fanfare when this student *moves into* sole 1st place. Not on first load
  // (prevRank starts null), and not on a tie, so equal scores reshuffling
  // between leaderboard polls can't make it fire repeatedly.
  const prevRankRef = useRef<number | null>(null);
  useEffect(() => {
    const idx = leaderboard.findIndex(s => String(s.id) === studentId);
    if (idx < 0) return;
    const rank = idx + 1;
    const prev = prevRankRef.current;
    prevRankRef.current = rank;
    const me = leaderboard[0];
    const soleLeader =
      rank === 1 && me.score > 0 && (leaderboard.length < 2 || me.score > leaderboard[1].score);
    if (prev !== null && prev !== 1 && soleLeader) {
      playFirstPlace();
      vibrate([40, 30, 40, 30, 120]);
    }
  }, [leaderboard, studentId]);

  if (!name) return null;

  const myRank = leaderboard.findIndex(s => String(s.id) === studentId) + 1;

  const currentChoices = customChoices || ["A", "B", "C", "D"];
  const variants: Record<string, "primary" | "secondary" | "accent" | "destructive" | "outline"> = {
    A: "outline",
    B: "outline", 
    C: "outline",
    D: "outline"
  };

  return (
    <div className="min-h-screen flex flex-col p-3 sm:p-4 relative overflow-hidden">
      <AnimatedBackground />

      {/* Header */}
      <header className="glass rounded-[1.4rem] px-3 py-3 mb-4 z-10 max-w-2xl mx-auto w-full">
        {/* Row 1: identity + score */}
        <div className="flex items-center justify-between gap-2">
          {/* Left: photo + name */}
          <div className="flex items-center gap-3 min-w-0">
            {(() => {
              const photo = localStorage.getItem("studentPhoto");
              return photo ? (
                <img
                  src={photo}
                  alt="selfie"
                  className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 rounded-full object-cover border border-white/20"
                />
              ) : (
                <div className="w-11 h-11 shrink-0 rounded-full bg-gradient-to-b from-[#bf5af2] to-[#7d3cff] text-white border border-white/20 flex items-center justify-center">
                  <FlaskConical className="w-5 h-5" />
                </div>
              );
            })()}
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-base text-white truncate leading-tight">{name}</span>
              <span className="text-xs text-secondary-apple truncate">
                {grade ? (grade === "third_secondary" ? "تالتة ثانوي" : "تانية ثانوي") : "Mr. Ahmed's Students"}
              </span>
            </div>
          </div>
          <div className="shrink-0 flex items-center gap-2">
            <img src="/logo.png" className="w-8 h-8 rounded-[0.6rem] object-cover border border-white/15" alt="Logo" />
            <button onClick={logout} title="تسجيل الخروج" className="btn-glass w-9 h-9">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Row 2: secondary stats — only shown when there's something to show */}
        {(streak > 0 || (showAccuracy && totalAnswers > 0) || myRank > 0) && (
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            {streak > 0 && (
              <motion.div
                key={streak}
                initial={{ scale: 1.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className={cn(
                  "glass-pill flex items-center gap-1 px-3 py-1 font-bold text-xs",
                  streak === 3 ? "!bg-[#ff9f0a]/25 !border-[#ff9f0a]/50 text-[#ffb340] animate-pulse" : "text-[#ffb340]"
                )}
              >
                <span>🔥</span>
                <span>{streak}</span>
              </motion.div>
            )}
            {showAccuracy && totalAnswers > 0 && (
              <div
                className="glass-pill flex items-center gap-1 px-3 py-1 font-bold text-xs"
                style={{ color: (() => {
                  const acc = Math.round((correctAnswersCount / totalAnswers) * 100);
                  return acc >= 80 ? '#4ade80' : acc >= 50 ? '#facc15' : '#f87171';
                })() }}
              >
                <Star className="w-3 h-3" />
                <span>{Math.round((correctAnswersCount / totalAnswers) * 100)}%</span>
              </div>
            )}
            {myRank > 0 && (
              <div className="glass-pill flex items-center gap-1 px-3 py-1 text-[#64d2ff] font-bold text-xs">
                <Atom className="w-3 h-3" />
                <span>#{myRank}</span>
              </div>
            )}
          </div>
        )}
      </header>

      {guardActive && (
        <div
          dir="rtl"
          className="z-10 mx-auto mb-4 flex w-full max-w-2xl items-center gap-2 rounded-2xl border border-[#ff453a]/35 bg-[#ff453a]/10 px-4 py-2.5 text-sm font-semibold text-white/90"
        >
          <ShieldAlert className="w-5 h-5 shrink-0 text-[#ff6961]" />
          <span>ماتخرجش من الصفحة: السرينة هتشتغل واسمك هيظهر عند المدرس.</span>
        </div>
      )}

      <AppDownloadCard />

      <section className="grid grid-cols-2 gap-3 max-w-2xl mx-auto w-full mb-5 z-10" dir="rtl">
        <div className="glass rounded-[1.4rem] px-4 py-4 text-center">
          <div className="text-xs sm:text-sm font-semibold text-secondary-apple">إجمالي النقاط</div>
          <div className="text-4xl sm:text-5xl font-black tracking-tight text-white mt-1 tabular-nums">{score}</div>
          <div className="mt-2 mx-auto h-1 w-10 rounded-full bg-[#0a84ff]" />
        </div>
        <div className="glass rounded-[1.4rem] px-4 py-4 text-center">
          <div className="text-xs sm:text-sm font-semibold text-secondary-apple">نقاط الحصة</div>
          <div className="text-4xl sm:text-5xl font-black tracking-tight text-white mt-1 tabular-nums">{sessionScore}</div>
          <div className="mt-2 mx-auto h-1 w-10 rounded-full bg-[#ffd60a]" />
        </div>
      </section>

      {/* Main Game Area */}
      <main className="flex-1 flex flex-col items-center justify-center max-w-2xl mx-auto w-full z-10 px-0 sm:px-4">
        
        {/* Status Message */}
        <div className="mb-4 sm:mb-8 w-full text-center min-h-[48px] sm:min-h-[80px]">
          <AnimatePresence mode="wait">
            {!isAccepting && !result && !selectedAnswer && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="glass-pill text-white px-6 py-3 inline-flex items-center gap-3"
              >
                <Clock className="w-5 h-5 animate-pulse text-[#ffd60a]" />
                <span className="text-lg font-bold">Waiting for teacher...</span>
              </motion.div>
            )}

            {isAccepting && !result && !selectedAnswer && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                className="mx-auto text-lg sm:text-xl font-bold tracking-tight text-white/80 animate-pulse text-center max-w-xs"
              >
                {!teacherHasAnswer
                  ? "WAITING FOR MR AHMED TO SET THE RIGHT ANSWER"
                  : questionMode === "complete" ? "اكتب إجابتك!" : "Choose an Answer!"}
              </motion.div>
            )}

            {result && (
              <div className="flex flex-col items-center gap-4">
                {result.doublePoints ? (
                   <div
                     className="anim-pop w-full p-8 rounded-[2rem] border border-white/30 text-white text-center bg-[linear-gradient(160deg,rgba(255,214,10,0.85),rgba(255,159,10,0.75)_55%,rgba(255,94,98,0.7))] ![box-shadow:inset_0_1px_0_rgba(255,255,255,0.45)]"
                   >
                     <Trophy className="w-16 h-16 mx-auto mb-4" strokeWidth={2} />
                     <h2 className="text-4xl font-black mb-1 tracking-tight">Congratulations!</h2>
                     <p className="text-xl font-bold mb-5 text-white/85">YOU GOT THE DOUBLE!</p>
                     <div className="text-6xl font-black tracking-tight bg-white/20 py-4 rounded-2xl border border-white/30 tabular-nums">
                        {result.newScore} <span className="text-2xl">pts</span>
                     </div>
                   </div>
                ) : (
                  // Outer element shakes (wrong answers), inner pops in: two
                  // separate CSS transforms, both compositor-driven. The key
                  // remounts it per question so the animation replays.
                  <div key={`${questionId}:${result.correct}`} className={cn("w-full", !result.correct && "anim-shake")}>
                    <div
                      className={cn(
                        "anim-pop w-full px-8 py-7 rounded-[2rem] flex flex-col items-center gap-3 border text-white ![box-shadow:inset_0_1px_0_rgba(255,255,255,0.3)]",
                        result.correct
                          ? "bg-[linear-gradient(180deg,rgba(48,209,88,0.55),rgba(48,209,88,0.25))] border-[#30d158]/50"
                          : "bg-[linear-gradient(180deg,rgba(255,69,58,0.55),rgba(255,69,58,0.25))] border-[#ff453a]/50"
                      )}
                    >
                      <div className="w-16 h-16 rounded-full bg-white flex items-center justify-center">
                        {result.correct ? (
                          <Check className="w-9 h-9 text-[#30d158]" strokeWidth={3.5} />
                        ) : (
                          <X className="w-9 h-9 text-[#ff453a]" strokeWidth={3.5} />
                        )}
                      </div>
                      <span className="text-2xl sm:text-3xl font-black tracking-tight text-center">{result.message}</span>
                      {questionMode === "complete" && (selectedAnswer || typedAnswer) && (
                        <span className="mt-1 max-w-full truncate rounded-full bg-black/20 px-4 py-1 text-sm font-semibold text-white/85" dir="auto">
                          إجابتك: {selectedAnswer || typedAnswer}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {!result.correct && !hasRetried && isAccepting && (
                  <button
                    onClick={handleRetry}
                    className="anim-fade-up btn-primary mt-1 px-8 text-lg"
                  >
                    <RefreshCw className="w-5 h-5" />
                    اديني فرصة تانية
                  </button>
                )}

                {showLeaderboard && (
                  <div className="anim-fade-up glass-panel p-4 sm:p-5 w-full">
                    <div className="flex items-center justify-center gap-2 mb-3">
                      <Trophy className="w-5 h-5 text-[#ffd60a]" />
                      <h3 className="text-white text-lg font-black tracking-tight">Class Leaderboard</h3>
                    </div>
                    <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-1 custom-scrollbar">
                      {leaderboard.map((student, idx) => (
                        <div
                          key={student.id}
                          className={cn(
                            "flex justify-between items-center px-3 py-2.5 rounded-xl border",
                            String(student.id) === studentId
                              ? "bg-[#0a84ff]/25 text-white font-bold border-[#0a84ff]/50"
                              : "bg-white/[0.04] border-transparent text-white/75"
                          )}
                        >
                          <div className="flex items-center gap-3">
                            <span className="w-6 text-center text-xs font-bold text-white/45 tabular-nums">{idx + 1}</span>
                           <div className="flex items-center gap-2">
                             <span>{student.name}</span>
                             {student.archivedAt && (
                               <span className="text-[10px] text-amber-300/80 border border-amber-300/30 rounded-full px-2 py-0.5">
                                 مؤرشف
                               </span>
                             )}
                           </div>
                          </div>
                          <span className="font-bold tabular-nums text-white">{student.score} <span className="text-xs text-tertiary-apple">pts</span></span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </AnimatePresence>
        </div>

        {/* "complete" mode: the student types the answer */}
        {questionMode === "complete" && !result && (
          <div className="w-full max-w-2xl mx-auto px-0.5 sm:px-8 mb-2">
            <form
              className="glass rounded-[1.6rem] p-3 sm:p-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (typedAnswer.trim() && !submit.isPending) confirmAnswer();
              }}
            >
              <label htmlFor="typed-answer" className="block text-sm font-semibold text-secondary-apple mb-2 px-1">
                Complete — اكتب الإجابة
              </label>
              <input
                id="typed-answer"
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                disabled={!isAccepting || submit.isPending}
                maxLength={200}
                dir="auto"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
                placeholder={isAccepting ? "إجابتك هنا…" : "استقبال الإجابات متوقف"}
                className="field !h-16 !text-2xl text-center font-bold !rounded-2xl disabled:opacity-50"
              />
            </form>
          </div>
        )}

        {/* Answer Grid */}
        {questionMode === "choose" && (
        <div className="grid grid-cols-2 gap-3 sm:gap-6 w-full px-0.5 sm:px-8 lg:px-12 mb-2 sm:mb-8 max-w-2xl mx-auto">
          {currentChoices.map((opt) => {
            const isSelected = selectedAnswer === opt;
            const isDisabled = !isAccepting || (!!result && !isSelected);
            const variant = variants[opt] || "outline";

            return (
              <BigButton
                key={opt}
                label={opt}
                variant={variant as any}
                selected={isSelected}
                size="xl"
                disabled={isDisabled}
                onClick={() => handleAnswer(opt)}
                className={cn(
                  "h-28 sm:h-32 !p-0 text-4xl sm:text-5xl w-full rounded-[1.6rem] sm:rounded-[2rem] transition-[opacity,filter,background-color,border-color] duration-300",
                  isSelected && "!bg-[linear-gradient(180deg,rgba(10,132,255,0.75),rgba(10,132,255,0.45))] !border-white/60 border-2 z-20",
                  isDisabled && !isSelected && "opacity-30 grayscale",
                  isDisabled && isSelected && "opacity-100 grayscale-0"
                )}
              />
            );
          })}
        </div>
        )}

        {/* Submit Button - Always Visible */}
        {/* Pinned above the home bar on phones so it is always under the thumb */}
        <div className="sticky bottom-0 z-20 w-full px-0.5 sm:px-2 mt-2 pt-2 pb-safe">
          <AnimatePresence>
            {(questionMode === "complete" ? typedAnswer.trim() !== "" : !!selectedAnswer) && !result && (
              <motion.button
                type="button"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                onClick={confirmAnswer}
                disabled={submit.isPending}
                className="btn-light w-full text-base sm:text-xl"
              >
                {submit.isPending ? "Sending..." : "Check your answer"} 
                <Check className="w-5 h-5 sm:w-6 sm:h-6" />
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
