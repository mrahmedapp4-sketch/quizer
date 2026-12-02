import { useState } from "react";
import { motion } from "framer-motion";
import { useTeacherLogin } from "@/hooks/use-teacher";
import { AnimatedBackground } from "@/components/AnimatedBackground";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { Link } from "wouter";

export default function TeacherLogin() {
  const [password, setPassword] = useState("");
  const login = useTeacherLogin();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    login.mutate(password);
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative">
      <AnimatedBackground />

      <Link href="/" className="back-btn" aria-label="Back">
        <ArrowLeft className="w-5 h-5" />
      </Link>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="glass-panel w-full max-w-md p-8"
      >
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-[1.2rem] bg-gradient-to-b from-[#40a9ff] to-[#0a6cff] border border-white/20 flex items-center justify-center mx-auto mb-5 text-white">
            <LockKeyhole className="w-8 h-8" strokeWidth={2.2} />
          </div>
          <h2 className="text-3xl font-black tracking-tight text-white">Teacher Access</h2>
          <p className="text-secondary-apple mt-2">Enter the secret passcode to continue</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            type="password"
            placeholder="Passcode"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field text-center text-2xl tracking-[0.3em]"
            autoFocus
          />

          <button
            type="submit"
            disabled={login.isPending || !password}
            className="btn-primary w-full"
          >
            {login.isPending ? "Unlocking..." : "Enter Dashboard"}
          </button>
        </form>
      </motion.div>
    </div>
  );
}
