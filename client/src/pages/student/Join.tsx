import { FormEvent, useEffect, useState } from "react";
import { ArrowLeft, Eye, EyeOff, FlaskConical, GraduationCap, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { Link, useLocation } from "wouter";
import { motion } from "framer-motion";
import { AnimatedBackground } from "@/components/AnimatedBackground";
import { useToast } from "@/hooks/use-toast";

type Grade = "second_secondary" | "third_secondary";
type Mode = "login" | "register";

const gradeLabels: Record<Grade, string> = {
  second_secondary: "تانية ثانوي",
  third_secondary: "تالتة ثانوي",
};

export default function StudentJoin() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [grade, setGrade] = useState<Grade>("second_secondary");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    fetch("/api/student/me", { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json();
      })
      .then((student) => {
        if (!student) return;
        localStorage.setItem("studentId", String(student.id));
        localStorage.setItem("studentName", student.name);
        setLocation("/student/dashboard");
      })
      .catch(() => {});
  }, [setLocation]);

  const switchMode = (nextMode: Mode) => {
    setMode(nextMode);
    setPassword("");
    setConfirmPassword("");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!username.trim() || !password) {
      toast({ variant: "destructive", title: "بيانات ناقصة", description: "اكتب اسم المستخدم وكلمة المرور" });
      return;
    }
    if (mode === "register") {
      if (!name.trim()) {
        toast({ variant: "destructive", title: "بيانات ناقصة", description: "اكتب اسمك بالكامل" });
        return;
      }
      if (password !== confirmPassword) {
        toast({ variant: "destructive", title: "كلمة المرور غير متطابقة", description: "اكتب نفس كلمة المرور في الخانتين" });
        return;
      }
    }

    setIsLoading(true);
    try {
      const response = await fetch(mode === "register" ? "/api/student/register" : "/api/student/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "register"
            ? { username: username.trim(), password, name: name.trim(), grade }
            : { username: username.trim(), password },
        ),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "تعذر تسجيل الدخول");

      localStorage.setItem("studentId", String(data.id));
      localStorage.setItem("studentName", data.name);
      toast({
        title: mode === "register" ? "تم إنشاء الحساب" : "أهلاً بعودتك",
        description: `أهلاً يا ${data.name} — ${gradeLabels[data.grade as Grade] || ""}`,
      });
      setLocation("/student/dashboard");
    } catch (error) {
      toast({
        variant: "destructive",
        title: mode === "register" ? "تعذر إنشاء الحساب" : "تعذر تسجيل الدخول",
        description: error instanceof Error ? error.message : "حاول مرة أخرى",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden" dir="rtl">
      <AnimatedBackground />
      <Link href="/" className="back-btn" aria-label="رجوع">
        <ArrowLeft className="w-5 h-5" />
      </Link>

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="glass-panel relative z-10 w-full max-w-md p-6 sm:p-8"
      >
        <div className="text-center mb-7">
          <div className="w-16 h-16 rounded-[1.2rem] bg-gradient-to-b from-[#bf5af2] to-[#7d3cff] border border-white/20 flex items-center justify-center mx-auto text-white mb-5">
            <FlaskConical className="w-8 h-8" strokeWidth={2.2} />
          </div>
          <h1 className="text-3xl font-black tracking-tight text-white">حساب الطالب</h1>
          <p className="text-secondary-apple mt-2">نقطك بتفضل محفوظة وتكمل من أي جهاز</p>
        </div>

        <div className="segmented mb-6">
          <button
            type="button"
            data-active={mode === "login"}
            onClick={() => switchMode("login")}
            className="flex items-center justify-center gap-2"
          >
            <LogIn className="w-4 h-4" /> تسجيل الدخول
          </button>
          <button
            type="button"
            data-active={mode === "register"}
            onClick={() => switchMode("register")}
            className="flex items-center justify-center gap-2"
          >
            <UserPlus className="w-4 h-4" /> إنشاء حساب
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === "register" && (
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="الاسم الظاهر للطلاب"
              className="field text-right"
              maxLength={80}
            />
          )}

          <input
            value={username}
            onChange={(event) => setUsername(event.target.value.replace(/\s/g, ""))}
            placeholder="اسم المستخدم بالإنجليزية"
            className="field text-left"
            dir="ltr"
            maxLength={30}
            autoComplete="username"
          />

          {mode === "register" && (
            <div className="pt-1">
              <label className="text-sm text-secondary-apple mb-2 block">أنت في الصف</label>
              <div className="segmented">
                {(Object.keys(gradeLabels) as Grade[]).map((option) => (
                  <button
                    type="button"
                    key={option}
                    data-active={grade === option}
                    onClick={() => setGrade(option)}
                    className="flex items-center justify-center gap-2 !py-3"
                  >
                    <GraduationCap className="w-4 h-4" />
                    {gradeLabels[option]}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="relative">
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="كلمة المرور (6 أحرف على الأقل)"
              type={showPassword ? "text" : "password"}
              className="field text-left pl-12"
              dir="ltr"
              autoComplete={mode === "register" ? "new-password" : "current-password"}
            />
            <button
              type="button"
              onClick={() => setShowPassword((value) => !value)}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-white/40 hover:text-white"
              aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
            >
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>

          {mode === "register" && (
            <input
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="تأكيد كلمة المرور"
              type={showPassword ? "text" : "password"}
              className="field text-left"
              dir="ltr"
              autoComplete="new-password"
            />
          )}

          <button type="submit" disabled={isLoading} className="btn-primary w-full !mt-5">
            {isLoading ? "جاري التحميل..." : mode === "register" ? "إنشاء الحساب والبدء" : "دخول إلى الكويز"}
          </button>
        </form>

        <div className="mt-6 flex gap-2 items-start text-xs text-secondary-apple glass-subtle rounded-2xl p-3 leading-relaxed">
          <ShieldCheck className="w-5 h-5 text-[#0a84ff] shrink-0" />
          <span>تسجيل الدخول يفضل محفوظاً على هذا الجهاز، وتقدر تستخدم نفس الحساب على أجهزة تانية في نفس الوقت.</span>
        </div>
      </motion.div>
    </div>
  );
}