// Static "aurora" backdrop. One element with stacked CSS gradients (not four
// separate full-screen layers), promoted to its own compositor layer and
// isolated with `contain`, so it is painted once and simply reused while the
// page scrolls. No animation, no blur filters: free on low-end phones.
const AURORA = [
  // vignette keeps edges deep and text readable (top-most layer first)
  "radial-gradient(120% 90% at 50% 40%, transparent 40%, rgba(5,5,7,0.75) 100%)",
  // warm glow, bottom
  "radial-gradient(70% 45% at 60% 110%, rgba(255,94,98,0.32) 0%, rgba(255,159,10,0.1) 50%, transparent 80%)",
  // purple glow, left
  "radial-gradient(55% 55% at 0% 35%, rgba(191,90,242,0.38) 0%, rgba(191,90,242,0.1) 50%, transparent 78%)",
  // blue glow, top right
  "radial-gradient(60% 50% at 88% 0%, rgba(10,132,255,0.55) 0%, rgba(10,132,255,0.16) 45%, transparent 75%)",
].join(",");

export function AnimatedBackground() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 pointer-events-none"
      style={{
        backgroundColor: "#050507",
        backgroundImage: AURORA,
        contain: "strict",
        transform: "translateZ(0)",
      }}
    />
  );
}
