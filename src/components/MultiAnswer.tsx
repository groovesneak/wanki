import { useEffect, useRef, type ReactNode } from 'react';
import type { AnswerPair, MultiGrade } from '../multiAnswer';
import { bestAlternative, dualDiff, groupHighlighted, highlightCorrectAnswer, type CharColor } from '../grading';

/** One input per answer. Enter moves to the next box; Enter in the last box submits. */
export function MultiInputs({
  values,
  onChange,
  onSubmit,
  showHint = true,
  autoFocus = true,
  className = 'w-full bg-surface-light rounded-2xl px-5 py-3 text-text text-center text-lg outline-none focus:ring-2 focus:ring-primary/50 placeholder:text-text-muted/50 shadow-sm',
}: {
  values: string[];
  onChange: (values: string[]) => void;
  onSubmit: () => void;
  /** Show the "N answers - type them in any order" caption */
  showHint?: boolean;
  /** Focus the first box when it appears */
  autoFocus?: boolean;
  className?: string;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
  }, [autoFocus]);

  return (
    <div className="w-full flex flex-col gap-2">
      {showHint && (
        <p className="text-xs text-text-muted text-center">
          {values.length} answers - type them in any order
        </p>
      )}
      {values.map((value, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          type="text"
          placeholder={`Answer ${i + 1}`}
          value={value}
          onChange={(e) => {
            const next = [...values];
            next[i] = e.target.value;
            onChange(next);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            if (e.metaKey || e.ctrlKey || i === values.length - 1) onSubmit();
            else refs.current[i + 1]?.focus();
          }}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          className={className}
        />
      ))}
    </div>
  );
}

/** Result of a multi-answer card: one row per field, plus an overall label. */
export function MultiResult({
  grade,
  renderWrong,
}: {
  grade: MultiGrade;
  /** Optional custom display for a wrong/blank field (e.g. with a letter-by-letter diff) */
  renderWrong?: (pair: AnswerPair) => ReactNode;
}) {
  const { pairs, allCorrect, correctCount, recommended } = grade;
  const labelStyle = allCorrect
    ? 'bg-success text-white'
    : recommended === 'hard'
      ? 'bg-surface-light border border-primary text-primary'
      : 'bg-primary text-white';

  return (
    <div className="w-full flex flex-col items-center gap-3">
      {pairs.map((pair, i) =>
        pair.correct ? (
          <p key={i} className="text-xl text-center leading-relaxed whitespace-pre-wrap text-success">
            {pair.typed}
          </p>
        ) : renderWrong ? (
          <div key={i} className="w-full flex flex-col items-center gap-1">{renderWrong(pair)}</div>
        ) : (
          <div key={i} className="w-full flex flex-col items-center gap-1">
            <p className="text-xl text-center">
              <span className="bg-primary text-white rounded px-1 py-0.5">{pair.typed.trim() ? pair.typed : '-'}</span>
            </p>
            <p className="text-sm text-text-muted">
              Answer: <span className="text-primary font-medium">{pair.expected}</span>
            </p>
          </div>
        ),
      )}
      <div className={`mt-1 px-6 py-3 rounded-full text-xl font-bold ${labelStyle}`}>
        {allCorrect ? 'Correct!' : `${correctCount} of ${pairs.length} correct`}
      </div>
    </div>
  );
}

/** Shows every answer of a card (used by Reveal / Show answer). */
export function AnswerList({ answers }: { answers: string[] }) {
  return (
    <div className="w-full flex flex-col items-center gap-1">
      {answers.map((a, i) => (
        <p key={i} className="text-xl text-center leading-relaxed whitespace-pre-wrap">{a}</p>
      ))}
    </div>
  );
}

/** What a wrong (or blank) answer looks like: the correct answer with the missed parts highlighted, then your attempt with errors marked. */
export function WrongAnswerDisplay({
  typed,
  expected,
  hardMode,
  compact = false,
}: {
  typed: string;
  expected: string;
  hardMode: boolean;
  /** Smaller, left-aligned text for use inside tables */
  compact?: boolean;
}) {
  const big = compact ? 'text-base text-left' : 'text-xl text-center';
  const small = compact ? 'text-sm text-left' : 'text-lg text-center';
  const diff = dualDiff(typed, expected, hardMode);
  const best = bestAlternative(typed, expected, hardMode);
  const highlighted = highlightCorrectAnswer(best, diff.correctErrors, hardMode);
  const typedGroups: { text: string; color: CharColor }[] = [];
  for (const c of diff.typedChars) {
    const last = typedGroups[typedGroups.length - 1];
    if (last && last.color === c.color) last.text += c.char;
    else typedGroups.push({ text: c.char, color: c.color });
  }
  return (
    <>
      <p className={`${big} leading-relaxed whitespace-pre-wrap`}>
        {groupHighlighted(highlighted).map((g, i) =>
          g.highlight ? (
            <span key={i} className="bg-surface-light border border-primary text-primary rounded px-1 py-0.5 mx-[1px]">{g.text}</span>
          ) : (
            <span key={i}>{g.text}</span>
          ),
        )}
      </p>
      {typed.trim() !== '' && (
        <p className={`${small} leading-relaxed whitespace-pre-wrap`}>
          {typedGroups.map((g, i) => (
            <span key={i} className={g.color === 'correct' ? 'text-success' : 'bg-primary text-white rounded px-1 py-0.5 mx-[1px]'}>{g.text}</span>
          ))}
        </p>
      )}
    </>
  );
}
