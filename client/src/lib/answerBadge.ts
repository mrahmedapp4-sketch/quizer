// What to put inside the small round answer badge next to a student.
// Option letters (A/B/…) fit; typed "complete" answers don't, so those show
// ✓ / ✗ / … and the full text is shown next to the name instead.
export function answerBadge(lastAnswer: string | null | undefined, isCorrect: boolean | null | undefined): string {
  if (!lastAnswer) return "–";
  if (lastAnswer.length <= 2) return lastAnswer;
  return isCorrect === true ? "✓" : isCorrect === false ? "✗" : "…";
}

export function isTypedAnswer(lastAnswer: string | null | undefined): boolean {
  return !!lastAnswer && lastAnswer.length > 2;
}
