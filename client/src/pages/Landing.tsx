import { Link } from "wouter";
import { motion } from "framer-motion";
import { GraduationCap, FlaskConical, ShieldCheck, Trophy } from "lucide-react";
import { AnimatedBackground } from "@/components/AnimatedBackground";
import { BigButton } from "@/components/BigButton";

export default function Landing() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-3 sm:p-5 md:p-8 relative overflow-hidden" dir="rtl">
      <AnimatedBackground />

      <main className="relative z-10 w-full max-w-[1440px] overflow-hidden rounded-[2rem] border border-white/15 bg-[#090b14]/75 px-4 py-5 sm:px-7 sm:py-7 md:px-12 md:py-8">
        <div className="mb-10 flex items-center justify-between gap-4 border-b border-white/10 pb-5" dir="rtl">
          <Link href="/" className="flex items-center gap-3">
            <img src="/logo.png" alt="مستر أحمد" className="h-12 w-12 rounded-2xl border border-white/20 object-cover" />
            <div className="text-right">
              <p className="text-lg font-black tracking-tight text-white">Mr. Ahmed</p>
              <p className="text-xs font-medium text-white/50">منصة الكويز التفاعلية</p>
            </div>
          </Link>
          <span className="hidden rounded-full border border-white/10 bg-white/5 px-4 py-2 text-xs font-bold text-white/60 sm:block">
            تجربة تعليمية ممتعة
          </span>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="mb-10 text-center"
        >
          <p className="mb-4 text-sm font-bold tracking-[0.22em] text-[#ff9277]">LIVE CLASSROOM EXPERIENCE</p>
          <h1 className="mx-auto mb-4 max-w-4xl text-4xl font-black leading-tight tracking-tight text-white sm:text-6xl md:text-7xl">
            مرحباً بكم في
            <span className="block bg-gradient-to-l from-[#7f8cff] via-[#d47ba4] to-[#ff9b78] bg-clip-text text-transparent">
              كويز مستر أحمد
            </span>
          </h1>
          <p className="mx-auto max-w-2xl text-base font-medium leading-relaxed text-white/60 sm:text-xl">
            تجربة كويز ممتعة وتفاعلية في الفصل للجميع!
          </p>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.2, duration: 0.6, ease: "easeOut" }}
          className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4 md:gap-5"
        >
        <Link href="/student/join" className="contents">
          <motion.div 
            whileHover={{ scale: 1.05, y: -5 }} 
            whileTap={{ scale: 0.95 }}
            transition={{ type: "spring", stiffness: 400, damping: 17 }}
            className="order-1 flex w-full h-full"
          >
            <BigButton
              label="أنا طالب"
              sublabel="سجل دخولك وانضم للمتعة!"
              variant="secondary"
              size="xl"
              icon={<FlaskConical className="w-16 h-16 mb-2" />}
            className="h-full min-h-[13rem] rounded-[1.6rem] border-b-8 border-white/20 !bg-gradient-to-br !from-[#c95376] !via-[#8d4da8] !to-[#4b5cdd] !text-white text-2xl transition-all active:border-b-0 md:h-64 md:text-3xl"
            />
          </motion.div>
        </Link>

        <Link href="/teacher/login" className="contents">
          <motion.div 
            whileHover={{ scale: 1.05, y: -5 }} 
            whileTap={{ scale: 0.95 }}
            transition={{ type: "spring", stiffness: 400, damping: 17 }}
            className="order-2 flex w-full h-full"
          >
            <BigButton
              label="أنا معلم"
              sublabel="أنشئ كويزات وتابع الدرجات"
              variant="primary"
              size="xl"
              icon={<GraduationCap className="w-16 h-16 mb-2" />}
            className="h-full min-h-[13rem] rounded-[1.6rem] border-b-8 border-white/20 !bg-gradient-to-br !from-[#3565e6] !via-[#5545c7] !to-[#8e42b8] !text-white text-2xl transition-all active:border-b-0 md:h-64 md:text-3xl"
            />
          </motion.div>
        </Link>
        
        <Link href="/host/login" className="contents">
          <motion.div 
            whileHover={{ scale: 1.05, y: -5 }} 
            whileTap={{ scale: 0.95 }}
            transition={{ type: "spring", stiffness: 400, damping: 17 }}
            className="order-3 flex w-full h-full"
          >
            <BigButton
              label="أنا المضيف"
              sublabel="راقب حالة الكويز مباشرة"
              variant="accent"
              size="xl"
              icon={<ShieldCheck className="w-16 h-16 mb-2" />}
            className="h-full min-h-[13rem] rounded-[1.6rem] border-b-8 border-white/20 !bg-gradient-to-br !from-[#ff9a76] !via-[#db668d] !to-[#7650c7] !text-white text-2xl transition-all active:border-b-0 md:h-64 md:text-3xl"
              data-testid="link-host-login"
            />
          </motion.div>
        </Link>

        <Link href="/leaderboard" className="contents">
          <motion.div
            whileHover={{ scale: 1.05, y: -5 }}
            whileTap={{ scale: 0.95 }}
            transition={{ type: "spring", stiffness: 400, damping: 17 }}
            className="order-4 flex w-full h-full"
          >
            <BigButton
              label="لوحة المتصدرين"
              sublabel="شوف ترتيب الطلاب والنقاط"
              variant="accent"
              size="xl"
              icon={<Trophy className="w-16 h-16 mb-2" />}
              className="h-full min-h-[13rem] rounded-[1.6rem] border-b-8 border-white/20 !bg-gradient-to-br !from-[#363a76] !via-[#39326d] !to-[#171c38] !text-white text-2xl transition-all active:border-b-0 md:h-64 md:text-3xl"
            />
          </motion.div>
        </Link>
        </motion.div>
        <p className="mt-8 text-center text-xs font-medium text-white/35">
          اختر نوع الدخول للبدء
        </p>
      </main>

      <motion.footer 
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        className="absolute bottom-2 text-xs text-white/35"
      >
      </motion.footer>
    </div>
  );
}
