type AnswerValue = string | string[] | number | boolean;

/** `moving`: still being dragged, so a final value follows. `typed`: text from a text field. */
export type AnswerInput = 'moving' | 'typed';

/**
 * What analytics gets for an answer, or null for nothing.
 *
 * Typed text can hold names or health details, so it never leaves the phone: only the fact that
 * someone filled in the field does, once. `typedKeys` remembers which fields were counted.
 */
export function answerEventProperties(
  key: string,
  value: AnswerValue,
  input: AnswerInput | undefined,
  typedKeys: Set<string>,
): Record<string, unknown> | null {
  if (input === 'moving') return null;
  if (input !== 'typed') return { key, value };
  if (value === '' || typedKeys.has(key)) return null;
  typedKeys.add(key);
  return { key, typed: true };
}
