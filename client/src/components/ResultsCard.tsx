import { forwardRef } from "react";
import type { Student } from "@shared/schema";

// Calm, image-safe results card.
// Used both on screen (report dialog) and as the source for "copy as image".
// Everything is inline styles with plain hex/rgba colours and NO letter-spacing:
// html2canvas splits text into single glyphs when letter-spacing is set, which
// breaks Arabic letter joining, and it is unreliable with newer CSS colour
// syntax. No animations either, so a capture never catches a half-faded row.

type Props = {
  students: Student[];
  photos: Record<number, string>;
  showAccuracy: boolean;
  columns?: 1 | 2;
  width?: number | string;
  rounded?: boolean;
};

const C = {
  bg: "#141417",
  row: "#1c1c1f",
  line: "#2a2a2e",
  text: "#f5f5f7",
  muted: "#8e8e93",
  faint: "#5a5a60",
  gold: "#e3c46a",
  silver: "#c7c7cc",
  bronze: "#d4a27c",
};

const rankStyle = (rank: number) =>
  rank === 1
    ? { color: C.gold, background: "rgba(227,196,106,0.12)", border: "1px solid rgba(227,196,106,0.35)" }
    : rank === 2
      ? { color: C.silver, background: "rgba(199,199,204,0.10)", border: "1px solid rgba(199,199,204,0.28)" }
      : rank === 3
        ? { color: C.bronze, background: "rgba(212,162,124,0.10)", border: "1px solid rgba(212,162,124,0.30)" }
        : { color: C.muted, background: "transparent", border: "1px solid transparent" };

export const ResultsCard = forwardRef<HTMLDivElement, Props>(function ResultsCard(
  { students, photos, showAccuracy, columns = 1, width = "100%", rounded = true },
  ref,
) {
  const sorted = [...students].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const date = new Intl.DateTimeFormat("ar-EG", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  return (
    <div
      ref={ref}
      dir="rtl"
      style={{
        width,
        boxSizing: "border-box",
        background: C.bg,
        color: C.text,
        padding: 28,
        borderRadius: rounded ? 24 : 0,
        fontFamily: "'IBM Plex Sans Arabic', sans-serif",
        letterSpacing: 0,
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 13, lineHeight: "20px", color: C.muted, marginBottom: 4 }}>مستر أحمد · الكيمياء</div>
          <div style={{ fontSize: 26, fontWeight: 700, lineHeight: "36px" }}>نتائج الحصة</div>
        </div>
        <div style={{ textAlign: "left", fontSize: 13, color: C.muted, lineHeight: "21px" }}>
          <div>{date}</div>
          <div>{sorted.length} طالب</div>
        </div>
      </div>

      <div style={{ height: 1, background: C.line, marginBottom: 14 }} />

      {sorted.length === 0 ? (
        <div style={{ padding: "40px 0", textAlign: "center", color: C.muted, lineHeight: "24px" }}>لا يوجد طلاب حالياً</div>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: columns === 2 ? "1fr 1fr" : "1fr",
            columnGap: 12,
            rowGap: 6,
          }}
        >
          {sorted.map((s, i) => {
            const rank = i + 1;
            const acc = s.totalAnswers > 0 ? Math.round((s.correctAnswersCount / s.totalAnswers) * 100) : null;
            const rs = rankStyle(rank);
            return (
              <div
                key={s.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "9px 12px",
                  borderRadius: 14,
                  background: rank <= 3 ? C.row : "transparent",
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    flexShrink: 0,
                    borderRadius: 14,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 13,
                    lineHeight: "26px",
                    fontWeight: 700,
                    boxSizing: "border-box",
                    ...rs,
                  }}
                >
                  {rank}
                </div>

                {/* Avatar: initial underneath, photo on top (if it loads) */}
                <div
                  style={{
                    position: "relative",
                    width: 34,
                    height: 34,
                    flexShrink: 0,
                    borderRadius: 17,
                    overflow: "hidden",
                    background: "#2c2c2e",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 14,
                    lineHeight: "34px",
                    fontWeight: 700,
                    color: C.silver,
                  }}
                >
                  {s.name.charAt(0).toUpperCase()}
                  {photos[s.id] && (
                    <img
                      src={photos[s.id]}
                      alt=""
                      crossOrigin="anonymous"
                      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  )}
                </div>

                <div
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 16,
                    lineHeight: "26px",
                    height: 26,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {s.name}
                </div>

                {showAccuracy && acc !== null && (
                  <div style={{ fontSize: 13, lineHeight: "20px", color: C.muted, flexShrink: 0 }}>{acc}%</div>
                )}

                <div
                  style={{
                    minWidth: 44,
                    textAlign: "left",
                    fontSize: 17,
                    lineHeight: "26px",
                    fontWeight: 700,
                    color: rank === 1 ? C.gold : C.text,
                    flexShrink: 0,
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {s.score}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ marginTop: 18, paddingTop: 12, borderTop: `1px solid ${C.line}`, fontSize: 11, lineHeight: "16px", color: C.faint, textAlign: "center" }}>
        Mr. Ahmed Quiz
      </div>
    </div>
  );
});
