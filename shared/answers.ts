// Answer matching shared by server (grading) and client (hints).
//
// "choose" questions compare the option letter exactly.
// "complete" questions are typed by the student, so they are compared
// forgivingly: case, extra spaces, Arabic diacritics/tatweel, alef/ya/ta-marbuta
// variants, Arabic-Indic digits, subscript digits (CO₂ = CO2) and trailing
// punctuation are all ignored. The teacher may accept several answers by
// separating them with "|" (e.g. "حمض الكبريتيك | H2SO4").

export type QuestionMode = "choose" | "complete";

export const MAX_COMPLETE_ANSWER_LENGTH = 200;

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const SUBSCRIPT_DIGITS = "₀₁₂₃₄₅₆₇₈₉";
const SUPERSCRIPT_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

export function normalizeAnswer(input: string): string {
  let s = String(input ?? "").normalize("NFKC");
  // NFKC already folds sub/superscripts on most engines; map explicitly too.
  s = s.replace(/[٠-٩۰-۹₀-₉⁰-⁹]/g, (ch) => {
    for (const set of [ARABIC_INDIC, PERSIAN_DIGITS, SUBSCRIPT_DIGITS, SUPERSCRIPT_DIGITS]) {
      const i = set.indexOf(ch);
      if (i >= 0) return String(i);
    }
    return ch;
  });
  s = s
    .replace(/[ً-ٰٟۖ-ۭ]/g, "") // tashkeel / Quranic marks
    .replace(/ـ/g, "") // tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase()
    .replace(/[\s‌‍‎‏]+/g, " ")
    .trim()
    // Sentence punctuation around the answer only. Signs and brackets are kept
    // on purpose: in chemistry OH- is not OH, and "(aq)" is part of the answer.
    .replace(/^[\s.,،؛;:!؟?"'«»]+|[\s.,،؛;:!؟?"'«»]+$/g, "");
  return s;
}

/** All accepted forms of the teacher's answer, already normalized. */
export function acceptedAnswers(correct: string): string[] {
  return String(correct ?? "")
    .split("|")
    .map(normalizeAnswer)
    .filter(Boolean);
}

export function isAnswerCorrect(answer: string, correct: string | null, mode: QuestionMode): boolean {
  if (!correct) return false;
  if (mode === "choose") return answer === correct;
  const given = normalizeAnswer(answer);
  if (!given) return false;
  return acceptedAnswers(correct).includes(given);
}
