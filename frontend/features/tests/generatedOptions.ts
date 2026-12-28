/** AI output is untrusted. Preserve visible distinct candidates, but never
 * infer a correct answer from index, answer letter, duplicate or invalid key.
 */
export function generatedOptions(raw: unknown, rawAnswer: unknown): { text: string; isCorrect: boolean }[] {
  if (!Array.isArray(raw)) return [];
  const options = raw.filter((value): value is string => typeof value === 'string' && Boolean(value.trim())).map(value => value.trim());
  const key = typeof rawAnswer === 'string' ? rawAnswer.trim().toLowerCase() : '';
  const normalized = options.map(value => value.toLowerCase());
  const hasDuplicate = new Set(normalized).size !== normalized.length;
  const matches = key ? normalized.map((value, i) => value === key ? i : -1).filter(i => i >= 0) : [];
  return options.map((text, i) => ({ text, isCorrect: !hasDuplicate && matches.length === 1 && matches[0] === i }));
}
