import type { Card, Rating } from './types';
import { checkAnswer, getAccuracyPercent } from './grading';

/**
 * Cards can have several answers (e.g. the colours of a flag). Each answer gets its own input,
 * and the answers can be typed into ANY of the inputs.
 */

/** Separates the input fields when they are stored in one string (never typed by a person). */
export const FIELD_SEP = '\u001f';

type AnswerSource = Pick<Card, 'back' | 'answers'>;

export function getAnswers(card: AnswerSource): string[] {
  return card.answers && card.answers.length > 0 ? card.answers : [card.back];
}

export function isMultiAnswer(card: AnswerSource): boolean {
  return (card.answers?.length ?? 0) > 1;
}

export function splitFields(joined: string, count: number): string[] {
  const parts = joined.split(FIELD_SEP);
  while (parts.length < count) parts.push('');
  return parts.slice(0, count);
}

export function joinFields(values: string[]): string {
  return values.join(FIELD_SEP);
}

/** "red | yellow | green" -> ["red", "yellow", "green"] (empty parts are dropped) */
export function parseAnswerInput(text: string): string[] {
  return text.split('|').map((s) => s.trim()).filter((s) => s !== '');
}

/** The text shown in an edit box: answers separated by " | " */
export function formatAnswersForEdit(card: AnswerSource): string {
  return getAnswers(card).join(' | ');
}

export interface AnswerPair {
  /** What was typed in this field */
  typed: string;
  /** The correct answer this field was matched with */
  expected: string;
  correct: boolean;
  /** 0-100 */
  accuracy: number;
}

export interface MultiGrade {
  /** One entry per input field, in field order */
  pairs: AnswerPair[];
  correctCount: number;
  allCorrect: boolean;
  /** Average accuracy across all answers, 0-100 */
  accuracy: number;
  recommended: Rating;
}

/** Try every way of pairing the remaining fields with the remaining answers; keep the best total. */
function bestPairing(fields: number[], answers: number[], score: (f: number, a: number) => number): number[] {
  let best: number[] = [];
  let bestScore = -1;
  const used = new Array(answers.length).fill(false);
  const current: number[] = [];

  function walk(i: number, total: number) {
    if (i === fields.length) {
      if (total > bestScore) {
        bestScore = total;
        best = [...current];
      }
      return;
    }
    for (let k = 0; k < answers.length; k++) {
      if (used[k]) continue;
      used[k] = true;
      current.push(answers[k]);
      walk(i + 1, total + score(fields[i], answers[k]));
      current.pop();
      used[k] = false;
    }
  }

  // Exhaustive search is fine for the handful of answers a card has; fall back to greedy if huge.
  if (fields.length <= 7) {
    walk(0, 0);
    return best;
  }
  const left = new Set(answers);
  return fields.map((f) => {
    let pick = -1;
    let pickScore = -1;
    for (const a of left) {
      const sc = score(f, a);
      if (sc > pickScore) { pickScore = sc; pick = a; }
    }
    left.delete(pick);
    return pick;
  });
}

/**
 * Match typed fields to the correct answers one-to-one, in any order, then grade.
 * 1. Fields that exactly match an answer are paired first (maximum matching, so e.g. two
 *    fields can't both claim the same answer).
 * 2. Anything left over is paired with the closest remaining answer, to show what was missed.
 */
export function gradeMulti(typedFields: string[], answers: string[], hardMode = false): MultiGrade {
  const n = answers.length;
  const typed = Array.from({ length: n }, (_, i) => typedFields[i] ?? '');

  // Step 1: maximum matching between fields and the answers they exactly match
  const matchOfAnswer: number[] = new Array(n).fill(-1); // answer index -> field index
  const matches = (f: number, a: number) => typed[f].trim() !== '' && checkAnswer(typed[f], answers[a], hardMode);

  function augment(f: number, seen: boolean[]): boolean {
    for (let a = 0; a < n; a++) {
      if (!matches(f, a) || seen[a]) continue;
      seen[a] = true;
      if (matchOfAnswer[a] === -1 || augment(matchOfAnswer[a], seen)) {
        matchOfAnswer[a] = f;
        return true;
      }
    }
    return false;
  }
  for (let f = 0; f < n; f++) augment(f, new Array(n).fill(false));

  const answerOfField: number[] = new Array(n).fill(-1);
  const exact = new Set<number>();
  matchOfAnswer.forEach((f, a) => {
    if (f !== -1) { answerOfField[f] = a; exact.add(f); }
  });

  // Step 2: pair what's left as sensibly as possible
  const freeFields = [];
  for (let f = 0; f < n; f++) if (answerOfField[f] === -1) freeFields.push(f);
  const freeAnswers = [];
  for (let a = 0; a < n; a++) if (matchOfAnswer[a] === -1) freeAnswers.push(a);
  const pairing = bestPairing(freeFields, freeAnswers, (f, a) => getAccuracyPercent(typed[f], answers[a], hardMode));
  freeFields.forEach((f, i) => { answerOfField[f] = pairing[i]; });

  const pairs: AnswerPair[] = typed.map((t, f) => {
    const expected = answers[answerOfField[f]];
    const correct = exact.has(f);
    return { typed: t, expected, correct, accuracy: correct ? 100 : getAccuracyPercent(t, expected, hardMode) };
  });

  const correctCount = pairs.filter((p) => p.correct).length;
  const allCorrect = correctCount === n;
  const accuracy = Math.round(pairs.reduce((sum, p) => sum + p.accuracy, 0) / Math.max(n, 1));
  const recommended: Rating = allCorrect ? 'good' : accuracy >= 80 ? 'hard' : 'again';

  return { pairs, correctCount, allCorrect, accuracy, recommended };
}
