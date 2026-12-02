import { useState } from "react";
import { motion } from "framer-motion";
import { useLocation } from "wouter";
import { AnimatedBackground } from "@/components/AnimatedBackground";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";

export default function HostLogin() {
  const [password, setPassword] = useState("");
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || isLoggingIn) return;
    setIsLoggingIn(true);
    try {
      const response = await fetch("/api/host/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ password }),
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message);
      }
      sessionStorage.setItem("host_auth", "true");
      setLocation("/host/dashboard");
    } catch (error) {
      toast({
        variant: "destructive",
        title: "خطأ في الدخول",
        description: error instanceof Error ? error.message : "تعذر تسجيل الدخول",
      });
    } finally {
      setIsLoggingIn(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative">
      <AnimatedBackground />
      
      <Link href="/" className="back-btn" aria-label="رجوع">
        <ArrowLeft className="w-5 h-5" />
      </Link>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="glass-panel w-full max-w-md p-8"
      >
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-[1.2rem] bg-gradient-to-b from-[#ffb340] to-[#ff7a0a] border border-white/20 flex items-center justify-center mx-auto mb-5 text-white">
            <ShieldCheck className="w-8 h-8" strokeWidth={2.2} />
          </div>
          <h2 className="text-3xl font-black tracking-tight text-white">Host Access</h2>
          <p className="text-secondary-apple mt-2">ادخل كلمة مرور المضيف لإدارة الطلاب والنتائج</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            placeholder="Host Passcode"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field text-center text-2xl tracking-[0.3em]"
            autoFocus
          />

          <button
            type="submit"
            disabled={isLoggingIn || !password}
            className="btn-primary w-full"
          >
            {isLoggingIn ? "جاري الدخول..." : "دخول لوحة المضيف"}
          </button>
        </form>
      </motion.div>
    </div>
  );
}
