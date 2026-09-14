export function AnimatedBackground() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden bg-[#080a13] pointer-events-none"
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_0%_100%,rgba(255,117,98,0.62)_0%,rgba(192,76,125,0.38)_25%,transparent_58%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_100%_0%,rgba(52,92,255,0.78)_0%,rgba(88,67,191,0.42)_31%,transparent_64%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_22%,rgba(121,61,148,0.25),transparent_54%)]" />
      <div className="absolute inset-0 bg-[linear-gradient(120deg,rgba(8,10,19,0.12),rgba(8,10,19,0.74)_70%)]" />
      <div className="absolute inset-0 opacity-20 [background-image:linear-gradient(rgba(255,255,255,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:72px_72px] [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
    </div>
  );
}
