// Static "aurora" backdrop. Pure CSS gradients painted once: no animation, no
// blur filters, so it is free on low-end phones while giving the glass
// surfaces something soft and colourful to sit on.
export function AnimatedBackground() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden bg-[#050507] pointer-events-none"
    >
      {/* blue glow, top right */}
      <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_88%_0%,rgba(10,132,255,0.55)_0%,rgba(10,132,255,0.16)_45%,transparent_75%)]" />
      {/* purple glow, left */}
      <div className="absolute inset-0 bg-[radial-gradient(55%_55%_at_0%_35%,rgba(191,90,242,0.38)_0%,rgba(191,90,242,0.1)_50%,transparent_78%)]" />
      {/* warm glow, bottom */}
      <div className="absolute inset-0 bg-[radial-gradient(70%_45%_at_60%_110%,rgba(255,94,98,0.32)_0%,rgba(255,159,10,0.1)_50%,transparent_80%)]" />
      {/* vignette keeps edges deep and text readable */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_40%,transparent_40%,rgba(5,5,7,0.75)_100%)]" />
    </div>
  );
}
