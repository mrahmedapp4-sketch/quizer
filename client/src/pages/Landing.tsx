import { Link } from "wouter";
import { motion } from "framer-motion";
import { ChevronLeft, FlaskConical, GraduationCap, ShieldCheck, Trophy } from "lucide-react";
import { AnimatedBackground } from "@/components/AnimatedBackground";

const entries = [
  {
    href: "/student/join",
    title: "أنا طالب",
    subtitle: "سجّل دخولك وانضم للكويز",
    icon: FlaskConical,
    tile: "from-[#bf5af2] to-[#7d3cff]",
  },
  {
    href: "/teacher/login",
    title: "أنا معلم",
    subtitle: "ابدأ الأسئلة وتابع الإجابات",
    icon: GraduationCap,
    tile: "from-[#40a9ff] to-[#0a6cff]",
  },
  {
    href: "/host/login",
    title: "أنا المضيف",
    subtitle: "راقب حالة الكويز مباشرة",
    icon: ShieldCheck,
    tile: "from-[#ffb340] to-[#ff7a0a]",
    testId: "link-host-login",
  },
  {
    href: "/leaderboard",
    title: "لوحة المتصدرين",
    subtitle: "ترتيب الطلاب والنقاط",
    icon: Trophy,
    tile: "from-[#ffd60a] to-[#ff9f0a]",
  },
];

export default function Landing() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-5 py-10 relative overflow-hidden" dir="rtl">
      <AnimatedBackground />

      <main className="relative z-10 w-full max-w-5xl">
        <motion.header
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="mb-12 sm:mb-16 text-center"
        >
          <img
            src="/logo.png"
            alt="مستر أحمد"
            className="mx-auto mb-7 h-20 w-20 sm:h-24 sm:w-24 rounded-[1.6rem] object-cover border border-white/15"
          />
          <p className="mb-3 text-sm sm:text-base font-semibold text-secondary-apple">Mr. Ahmed · منصة الكويز التفاعلية</p>
          <h1 className="text-[2.6rem] leading-[1.15] sm:text-7xl font-black tracking-tight text-white">
            كويز مستر أحمد
            <span className="block mt-1 bg-gradient-to-l from-[#64d2ff] via-[#bf5af2] to-[#ff8a65] bg-clip-text text-transparent">
              تعلّم. نافس. اكسب.
            </span>
          </h1>
        </motion.header>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          {entries.map(({ href, title, subtitle, icon: Icon, tile, testId }, i) => (
            <motion.div
              key={href}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 + i * 0.06, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            >
              <Link href={href} data-testid={testId}>
                <motion.div
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 450, damping: 28 }}
                  className="glass group flex cursor-pointer items-center gap-4 rounded-[1.6rem] p-4 sm:p-5 hover:border-white/20"
                >
                  <div className={`flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-[1.1rem] bg-gradient-to-b ${tile} text-white border border-white/20`}>
                    <Icon className="h-7 w-7 sm:h-8 sm:w-8" strokeWidth={2.2} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-lg sm:text-xl font-black tracking-tight text-white">{title}</p>
                    <p className="text-sm text-secondary-apple truncate">{subtitle}</p>
                  </div>
                  <ChevronLeft className="h-5 w-5 shrink-0 text-white/30 transition-transform group-hover:-translate-x-1 group-hover:text-white/60" />
                </motion.div>
              </Link>
            </motion.div>
          ))}
        </div>

        <p className="mt-10 text-center text-xs font-medium text-tertiary-apple">اختر نوع الدخول للبدء</p>
      </main>
    </div>
  );
}
