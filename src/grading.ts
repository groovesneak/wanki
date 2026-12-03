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

// ── Dual diff: colours for typed string AND error flags for correct string ──

export type CharColor = 'correct' | 'incorrect' | 'missing';

export interface DiffResult {
  typedChars: { char: string; color: CharColor }[];
  /** For each normalised char in the correct answer: true = error zone */
  correctErrors: boolean[];
}

export function dualDiff(typed: string, correct: string, hardMode = false): DiffResult {
  const best = bestAlternative(typed, correct, hardMode);
  const nt = normalize(typed, hardMode);
  const nc = normalize(best, hardMode);
  const m = nt.length;
  const n = nc.length;

  // Build DP table
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (nt[i - 1] === nc[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Backtrace → build aligned sequence with colors and missing char placeholders
  const typedNormColors: CharColor[] = Array(m).fill('incorrect');
  const correctNormErrors: boolean[] = Array(n).fill(false);
  // Track where missing chars should be inserted (keyed by typed norm index)
  // missingAfter[i] = chars missing after typed norm index i (-1 = before start)
  const missingAfter = new Map<number, string[]>();

  let i = m, j = n;
  while (i > 0 && j > 0) {
    if (nt[i - 1] === nc[j - 1]) {
      typedNormColors[i - 1] = 'correct';
      i--; j--;
    } else if (dp[i - 1][j - 1] <= dp[i - 1][j] && dp[i - 1][j - 1] <= dp[i][j - 1]) {
      typedNormColors[i - 1] = 'incorrect';
      correctNormErrors[j - 1] = true;
      i--; j--;
    } else if (dp[i - 1][j] <= dp[i][j - 1]) {
      typedNormColors[i - 1] = 'incorrect';
      i--;
    } else {
      // Missing char in typed — record it to insert as "-" placeholder
      correctNormErrors[j - 1] = true;
      const insertPos = i - 1; // insert after this typed norm index (-1 if at start)
      if (!missingAfter.has(insertPos)) missingAfter.set(insertPos, []);
      missingAfter.get(insertPos)!.unshift(nc[j - 1]);
      j--;
    }
  }
  while (i > 0) { typedNormColors[--i] = 'incorrect'; }
  while (j > 0) {
    correctNormErrors[j - 1] = true;
    const insertPos = -1;
    if (!missingAfter.has(insertPos)) missingAfter.set(insertPos, []);
    missingAfter.get(insertPos)!.unshift(nc[j - 1]);
    j--;
  }

  // Map typed colours back to original typed string, inserting "-" for missing chars
  const typedChars: { char: string; color: CharColor }[] = [];

  // Insert any missing chars before the first character
  if (missingAfter.has(-1)) {
    for (const _ of missingAfter.get(-1)!) {
      typedChars.push({ char: '-', color: 'missing' as CharColor });
    }
  }

  if (hardMode) {
    for (let idx = 0; idx < typed.length; idx++) {
      typedChars.push({ char: typed[idx], color: typedNormColors[idx] || 'incorrect' });
      if (missingAfter.has(idx)) {
        for (const _ of missingAfter.get(idx)!) {
          typedChars.push({ char: '-', color: 'missing' as CharColor });
        }
      }
    }
  } else {
    let ni = 0;
    for (const ch of typed) {
      const isAlpha = ch.toLowerCase().replace(/[^a-zA-Z0-9\u00C0-\u024F]/g, '') !== '';
      if (!isAlpha) {
        typedChars.push({ char: ch, color: 'correct' });
      } else {
        typedChars.push({ char: ch, color: typedNormColors[ni] });
        if (missingAfter.has(ni)) {
          for (const _ of missingAfter.get(ni)!) {
            typedChars.push({ char: '-', color: 'missing' as CharColor });
          }
        }
        ni++;
      }
    }
  }

  return { typedChars, correctErrors: correctNormErrors };
}

/**
 * Map normalised error flags → word-level highlights on the original correct string.
 * A word is highlighted if ANY of its normalised letters are in an error zone.
 */
export function highlightCorrectAnswer(
  correct: string,
  normErrors: boolean[],
  hardMode = false,
): { char: string; highlight: boolean }[] {
  // First, map each original char to its normalised index (or -1 for non-alpha)
  const charToNormIdx: number[] = [];
  if (hardMode) {
    // In hard mode every char is significant — 1:1 mapping
    for (let i = 0; i < correct.length; i++) charToNormIdx.push(i);
  } else {
    let ni = 0;
    for (const ch of correct) {
      const isAlpha = ch.toLowerCase().replace(/[^a-zA-Z0-9\u00C0-\u024F]/g, '') !== '';
      charToNormIdx.push(isAlpha ? ni++ : -1);
    }
  }

  // Split into words (sequences of chars separated by spaces)
  // Determine which words have errors
  const chars = [...correct];
  const wordIndices: number[] = new Array(chars.length).fill(0);
  let wordIdx = 0;
  for (let c = 0; c < chars.length; c++) {
    if (chars[c] === ' ' && c > 0 && chars[c - 1] !== ' ') wordIdx++;
    wordIndices[c] = wordIdx;
  }

  const wordHasError = new Set<number>();
  for (let c = 0; c < chars.length; c++) {
    const nIdx = charToNormIdx[c];
    if (nIdx >= 0 && normErrors[nIdx]) {
      wordHasError.add(wordIndices[c]);
    }
  }

  // Highlight non-space chars in error words; spaces are never highlighted
  return chars.map((ch, c) => ({
    char: ch,
    highlight: ch !== ' ' && wordHasError.has(wordIndices[c]),
  }));
}

/** Extract the highlighted (missed) words from the correct answer */
export function extractHighlightedWords(chars: { char: string; highlight: boolean }[]): string[] {
  const words: string[] = [];
  let currentWord = '';
  let inHighlight = false;

  for (const c of chars) {
    if (c.char === ' ') {
      if (inHighlight && currentWord.trim()) {
        words.push(currentWord.trim());
        currentWord = '';
      }
      inHighlight = false;
    } else if (c.highlight) {
      inHighlight = true;
      currentWord += c.char;
    } else {
      if (inHighlight && currentWord.trim()) {
        words.push(currentWord.trim());
        currentWord = '';
      }
      inHighlight = false;
    }
  }
  if (inHighlight && currentWord.trim()) {
    words.push(currentWord.trim());
  }
  return words;
}

/** Group consecutive chars with the same highlight state into runs */
export function groupHighlighted(
  chars: { char: string; highlight: boolean }[],
): { text: string; highlight: boolean }[] {
  const groups: { text: string; highlight: boolean }[] = [];
  for (const c of chars) {
    const last = groups[groups.length - 1];
    if (last && last.highlight === c.highlight) {
      last.text += c.char;
    } else {
      groups.push({ text: c.char, highlight: c.highlight });
    }
  }
  return groups;
}
