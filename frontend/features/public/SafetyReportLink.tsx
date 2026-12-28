import React from 'react';
import { contactMailbox, reportMailto, reportSubject, type ReportCategory } from './reportContact';

/** The manual fallback also works inside desktop shells that block mailto.
 * Keep the current classroom/teacher draft undisturbed; no private text or IDs.
 */
export function SafetyReportLink({ category = 'AI content' }: { category?: ReportCategory }) {
  const href = reportMailto(category);
  if (!href || !contactMailbox) return null;
  return <details className="mt-3 text-support text-ink-2">
    <summary className="focus-ring cursor-pointer font-medium text-primary underline">Report unsafe content</summary>
    <div className="mt-2 space-y-1 rounded-control border border-line p-2 bg-surface">
      <a href={href} className="focus-ring text-primary underline">Open an empty email draft</a>
      <p>If your mail app does not open, manually use the address and subject below. Your current work stays open.</p>
      <p className="break-all select-text"><strong>To:</strong> {contactMailbox}</p>
      <p className="select-text"><strong>Subject:</strong> {reportSubject(category)}</p>
      <p>Describe the concern briefly; do not include student data, exam answers, passwords or location. Nothing is sent automatically.</p>
    </div>
  </details>;
}
