import React, { useEffect, useRef, useState } from 'react';
import { Button, ErrorNote } from '../lms/ui';
import type { LanguageId, TestCase } from '../lms/types';
import { suggestLocalCodingGrade, type LocalGradeSuggestion } from './localCodingGrade';

export function LocalCodingGradePanel({ language, source, cases, maxMarks, timeLimitMs, disabled, claimSlot, onUse }: {
  language: LanguageId; source: string; cases: TestCase[]; maxMarks: number; timeLimitMs: number;
  disabled: boolean; claimSlot: () => (() => void) | null; onUse: (score: number) => void;
}) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [suggestion, setSuggestion] = useState<LocalGradeSuggestion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => { controller.current?.abort(); controller.current = null; }, []);

  const run = async () => {
    if (disabled || controller.current) return;
    const release = claimSlot();
    if (!release) return;
    const current = new AbortController();
    controller.current = current;
    setError(null); setSuggestion(null);
    setProgress({ done: 0, total: cases.length });
    try {
      const result = await suggestLocalCodingGrade(language, source, cases, maxMarks, timeLimitMs, current.signal,
        (done, total) => { if (controller.current === current) setProgress({ done, total }); });
      if (controller.current === current) setSuggestion(result);
    } catch {
      if (controller.current === current && !current.signal.aborted) setError('Local diagnostic unavailable. No marks inferred. Retry or grade manually.');
    } finally {
      if (controller.current === current) { controller.current = null; setProgress(null); }
      release();
    }
  };
  return (
    <div className="space-y-2 rounded-button border border-line bg-surface p-3 text-xs">
      <p className="font-bold">Teacher-assisted local grading</p>
      <p className="text-ink-2">Runs submitted code locally against teacher-only test cases. Browser language support and resource limits differ from the trusted judge; results are suggestions, not verified marks. Review the code and your exam rules before accepting. Hidden case details are not sent to students.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="secondary" disabled={disabled || !!progress} onClick={() => void run()}>Suggest marks locally</Button>
        {progress && <>
          <span role="status" aria-live="polite">{progress.done} / {progress.total} cases checked</span>
          <Button size="sm" variant="ghost" onClick={() => controller.current?.abort()}>Cancel</Button>
        </>}
      </div>
      <ErrorNote message={error} />
      {suggestion && (
        <div className="space-y-2">
          <p role="status" className="font-semibold">{suggestion.marks === null ? 'Inconclusive: ' + suggestion.reason : 'Suggested marks: ' + suggestion.marks + ' / ' + maxMarks + ' (weighted; ' + suggestion.passed + '/' + suggestion.total + ' cases passed)'}</p>
          <ul className="grid gap-1">
            {suggestion.results.map((result, index) => <li key={index}>Case {index + 1}{result.hidden ? ' (hidden)' : ''}: {result.status.replaceAll('_', ' ')}</li>)}
          </ul>
          {suggestion.marks !== null && <Button size="sm" variant="secondary" disabled={disabled || !!progress} onClick={() => onUse(suggestion.marks!)}>Use suggested marks</Button>}
          <p className="text-ink-2">Nothing is saved by this diagnostic. Use suggested marks only after review, then choose Save grades to submit them.</p>
        </div>
      )}
    </div>
  );
}
