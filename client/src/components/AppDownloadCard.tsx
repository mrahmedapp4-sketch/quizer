import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

type AppInfo = {
  show: boolean;
  size: string | null;
  android: { min: string; max: string };
  downloadUrl: string;
};

const DISMISS_KEY = "appCardDismissed";

/**
 * "Download the Mr. Ahmed app" card.
 * Whether it appears is decided by the SERVER from the User-Agent
 * (/api/app/info): Android browsers only — never iOS, never inside the app,
 * never on Android versions the APK can't install on, never once this
 * student has downloaded it. "Not now" hides it until the next login.
 */
export function AppDownloadCard() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [hidden, setHidden] = useState(() => sessionStorage.getItem(DISMISS_KEY) === "1");

  useEffect(() => {
    if (hidden) return;
    let alive = true;
    fetch("/api/app/info", { credentials: "include", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => alive && data && setInfo(data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [hidden]);

  if (hidden || !info?.show) return null;

  const dismiss = () => {
    sessionStorage.setItem(DISMISS_KEY, "1");
    setHidden(true);
  };

  return (
    <section
      dir="rtl"
      aria-label="تحميل تطبيق مستر أحمد"
      className="anim-fade-up relative z-10 mx-auto mb-4 w-full max-w-2xl overflow-hidden rounded-[1.4rem] border border-white/10 bg-[linear-gradient(135deg,rgba(48,209,88,0.16),rgba(10,132,255,0.10)_60%,rgba(255,255,255,0.03))] p-4"
    >
      <button
        type="button"
        onClick={dismiss}
        aria-label="إخفاء"
        className="absolute left-2 top-2 flex h-8 w-8 items-center justify-center rounded-full text-white/45 hover:bg-white/10 hover:text-white"
      >
        <X className="h-4 w-4" />
      </button>

      <div className="flex items-center gap-3 pl-8">
        <img src="/logo.png" alt="" className="h-14 w-14 shrink-0 rounded-[1rem] border border-white/15 object-cover" />
        <div className="min-w-0">
          <p className="text-[17px] font-black leading-snug text-white">نزّل أبلكيشن مستر أحمد دلوقتي</p>
          <p className="mt-0.5 text-xs text-secondary-apple">أسرع وأسهل في الحصة، من غير ما تفتح المتصفح</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
        {info.size && (
          <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-white/80" dir="ltr">
            {info.size}
          </span>
        )}
        <span className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-white/80">
          أندرويد <span dir="ltr">{info.android.min}</span> – <span dir="ltr">{info.android.max}</span>
        </span>
      </div>

      <div className="mt-3 flex gap-2">
        <a
          href={info.downloadUrl}
          download
          onClick={() => {
            // The server records the download; hide the card on this device.
            setTimeout(dismiss, 400);
          }}
          className="btn-primary !min-h-[2.9rem] h-12 flex-1 !text-base !bg-[linear-gradient(180deg,#34d662,#28b04f)]"
        >
          <Download className="h-5 w-5" />
          تحميل التطبيق
        </a>
        <button type="button" onClick={dismiss} className="btn-glass h-12 px-4 text-sm">
          مش دلوقتي
        </button>
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-tertiary-apple">
        بعد التحميل افتح الملف واضغط تثبيت. لو ظهرلك تنبيه، اسمح بالتثبيت من المتصفح.
      </p>
    </section>
  );
}
