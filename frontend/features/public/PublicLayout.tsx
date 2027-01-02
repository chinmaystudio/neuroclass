import React from 'react';
import { Link } from 'react-router-dom';
import { SITE } from '../../config/site';
import { Breadcrumbs, type Crumb } from '../../components/ui';

const FOOTER_LINKS = [
  { to: '/download', label: 'Mobile app' },
  { to: '/release-notes', label: 'Release notes' },
  { to: '/help', label: 'Help and guides' },
  { to: '/about', label: 'About' },
  { to: '/contact', label: 'Contact' },
  { to: '/privacy', label: 'Privacy policy' },
  { to: '/terms', label: 'Terms of service' },
];

export const SiteFooter: React.FC = () => (
  <footer data-ui="footer" className="border-t border-line bg-surface">
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
      <p className="text-support text-ink-2">© {new Date().getFullYear()} {SITE.name}</p>
      <nav aria-label="Footer">
        <ul className="flex flex-wrap gap-x-5 gap-y-2 text-support">
          {FOOTER_LINKS.map((l) => (
            <li key={l.to}><Link to={l.to} className="focus-ring rounded-control text-ink-2 hover:text-primary hover:underline">{l.label}</Link></li>
          ))}
        </ul>
      </nav>
    </div>
  </footer>
);

/** Frame for public content pages: header space, readable column, footer. */
export const PublicPage: React.FC<{ title: string; intro?: React.ReactNode; crumbs?: Crumb[]; meta?: React.ReactNode; children: React.ReactNode; wide?: boolean }> = ({ title, intro, crumbs, meta, children, wide }) => (
  <div data-ui="public-page" className="flex min-h-screen flex-col bg-canvas text-ink">
    <main id="main-content" tabIndex={-1} className={`mx-auto w-full flex-1 outline-none px-4 pb-16 pt-24 sm:px-6 lg:px-8 ${wide ? 'max-w-6xl' : 'max-w-3xl'}`}>
      {crumbs && <Breadcrumbs className="mb-4" items={crumbs} />}
      <h1 className="text-[2rem] font-semibold leading-10 tracking-tight text-ink">{title}</h1>
      {meta && <p className="mt-2 text-support text-ink-2">{meta}</p>}
      {intro && <p className="mt-4 text-[1.0625rem] leading-7 text-ink-2">{intro}</p>}
      <div className="mt-8">{children}</div>
    </main>
    <SiteFooter />
  </div>
);

/** Long-form text styles for policy and guide pages. */
export const Prose: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex flex-col gap-4 text-body leading-7 text-ink-2 [&_a]:text-primary [&_a:hover]:underline [&_h2]:mt-6 [&_h2]:text-section [&_h2]:text-ink [&_h3]:mt-2 [&_h3]:text-card [&_h3]:text-ink [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:pl-6">
    {children}
  </div>
);

/** No ad request or script is emitted. Do not enable ads by setting a publisher id alone. */
export const AdSlot: React.FC<{ className?: string }> = () => null;
