import { SITE } from '../../config/site';

// Accept one conventional ASCII operator mailbox only. Disallow percent escapes,
// recipient separators, whitespace, headers and malformed domain labels.
export function approvedMailbox(value: string | undefined | null): string | null {
  if (!value || value.length > 254) return null;
  const parts = value.split('@');
  if (parts.length !== 2) return null;
  const [local, domain] = parts;
  if (local.length > 64 || !/^[A-Za-z0-9_+.-]+$/.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null;
  const labels = domain.split('.');
  if (labels.length < 2 || !labels.every(label => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label))) return null;
  return value;
}
export const contactMailbox = approvedMailbox(SITE.contactEmail);
export type ReportCategory = 'AI content' | 'Classroom content or user';
export const reportSubject = (category: ReportCategory) => 'NeuroClass: Safety report - ' + category;
export function reportMailto(category: ReportCategory): string | null {
  if (!contactMailbox || !['AI content','Classroom content or user'].includes(category)) return null;
  return 'mailto:' + contactMailbox + '?subject=' + encodeURIComponent(reportSubject(category));
}
