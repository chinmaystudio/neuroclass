import { SITE } from '../../config/site';

// Only a single explicitly approved public operator address is used. Never
// add user identity, message contents, class IDs or URL data to a mail draft.
export const contactMailbox = SITE.contactEmail && /^[^\s@,;?&#<>]+@[^\s@,;?&#<>]+\.[^\s@,;?&#<>]+$/.test(SITE.contactEmail) ? SITE.contactEmail : null;
export type ReportCategory = 'AI content' | 'Classroom content or user';
export function reportMailto(category: ReportCategory): string | null {
  if (!contactMailbox || !['AI content','Classroom content or user'].includes(category)) return null;
  return 'mailto:' + contactMailbox + '?subject=' + encodeURIComponent('NeuroClass: Safety report - ' + category);
}
