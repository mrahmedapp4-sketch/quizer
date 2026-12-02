import { cn } from "@/lib/utils";
import { ButtonHTMLAttributes } from "react";
import { Check } from "lucide-react";

interface BigButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onDrag' | 'onDragStart' | 'onDragEnd' | 'onAnimationStart' | 'style'> {
  variant?: "primary" | "secondary" | "accent" | "outline" | "destructive";
  size?: "lg" | "xl";
  label: string;
  sublabel?: string;
  icon?: React.ReactNode;
  selected?: boolean;
}

export function BigButton({
  className,
  variant = "primary",
  size = "lg",
  label,
  sublabel,
  icon,
  selected = false,
  ...props
}: BigButtonProps) {
  // Press feedback is a CSS transform (compositor-only), not framer-motion,
  // so tapping an answer stays instant on slow phones.
  const baseStyles =
    "relative overflow-hidden rounded-3xl font-bold flex flex-col items-center justify-center gap-3 group text-white border border-white/10 ![box-shadow:inset_0_1px_0_rgba(255,255,255,0.18)] disabled:cursor-not-allowed [transition:transform_150ms_ease,opacity_300ms,filter_300ms,background-color_300ms,border-color_300ms] enabled:active:scale-[0.97] [@media(hover:hover)]:enabled:hover:scale-[1.02]";

  // Glass tinted with the Apple system colours.
  const variants = {
    primary: "bg-[linear-gradient(180deg,rgba(10,132,255,0.55),rgba(10,132,255,0.28))]",
    secondary: "bg-[linear-gradient(180deg,rgba(191,90,242,0.5),rgba(191,90,242,0.24))]",
    accent: "bg-[linear-gradient(180deg,rgba(255,159,10,0.5),rgba(255,159,10,0.24))]",
    destructive: "bg-[linear-gradient(180deg,rgba(255,69,58,0.55),rgba(255,69,58,0.26))]",
    outline: "bg-[linear-gradient(180deg,rgba(255,255,255,0.1),rgba(255,255,255,0.04))] hover:bg-[linear-gradient(180deg,rgba(255,255,255,0.14),rgba(255,255,255,0.06))]",
  };

  const sizes = {
    lg: "p-8 w-full min-w-[120px]",
    xl: "p-6 sm:p-10 md:p-14 w-full",
  };

  return (
    <button
      className={cn(baseStyles, variants[variant as keyof typeof variants], sizes[size as keyof typeof sizes], className)}
      {...props}
    >
      {selected && (
        <span className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#0a84ff]">
          <Check className="h-4 w-4" strokeWidth={3.5} />
        </span>
      )}
      {icon && <span className="text-3xl mb-1 opacity-95">{icon}</span>}
      <span className={cn("font-black tracking-tight", size === "xl" ? "text-3xl md:text-4xl" : "text-xl")}>
        {label}
      </span>
      {sublabel && (
        <span className="text-sm font-medium text-white/65">{sublabel}</span>
      )}
    </button>
  );
}
