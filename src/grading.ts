// Pure answer-matching helpers shared by the review screen and multi-answer grading.

/** Strip everything except letters and digits, then lowercase (easy mode) or keep as-is (hard mode) */
export function normalize(s: string, hardMode = false): string {
  if (hardMode) return s;
  return s.toLowerCase().replace(/[^a-zA-Z0-9\u00C0-\u024F]/g, '');
}

/**
 * Expand alternatives in correct answer. "deg/dere" means either "deg" or "dere".
 * Returns all possible correct answer strings.
 * E.g. "å spare deg/dere for tid" → ["å spare deg for tid", "å spare dere for tid"]
 */
export function expandAlternatives(correct: string): string[] {
  // Find all word/word patterns (supports chaining like a/b/c)
  const altPattern = /(\S+(?:\/\S+)+)/g;
  const matches = correct.match(altPattern);
  if (!matches) return [correct];

  let results = [correct];
  for (const match of matches) {
    const options = match.split('/');
    const expanded: string[] = [];
    for (const result of results) {
      for (const option of options) {
        expanded.push(result.replace(match, option));
      }
    }
    results = expanded;
  }
  return [...new Set(results)];
}

/** Find the best matching alternative (lowest edit distance) */
export function bestAlternative(typed: string, correct: string, hardMode = false): string {
  const alts = expandAlternatives(correct);
  if (alts.length === 1) return correct;
  const nt = normalize(typed, hardMode);
  let best = alts[0];
  let bestDist = Infinity;
  for (const alt of alts) {
    const dist = editDistance(nt, normalize(alt, hardMode));
    if (dist < bestDist) {
      bestDist = dist;
      best = alt;
    }
  }
  return best;
}

export function checkAnswer(typed: string, correct: string, hardMode = false): boolean {
  const alts = expandAlternatives(correct);
  const nt = normalize(typed, hardMode);
  return alts.some((alt) => normalize(alt, hardMode) === nt);
}

export function editDistance(a: string, b: string): number {
  const m = a.length, n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
    }
  }
  return dp[m][n];
}

export function getAccuracyPercent(typed: string, correct: string, hardMode = false): number {
  if (checkAnswer(typed, correct, hardMode)) return 100;
  const best = bestAlternative(typed, correct, hardMode);
  const nt = normalize(typed, hardMode);
  const nc = normalize(best, hardMode);
  const dist = editDistance(nt, nc);
  const maxLen = Math.max(nt.length, nc.length, 1);
  return Math.max(0, Math.round(((maxLen - dist) / maxLen) * 100));
}

