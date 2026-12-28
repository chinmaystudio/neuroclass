/** Build only. Never import application sessions, rosters, student records or credentials here. */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StaticRouter, Routes, Route, Link } from 'react-router-dom';
import { Landing } from '../frontend/features/landing/Landing';
import { AboutPage, ContactPage, NotFoundPage, PrivacyPage, TermsPage } from '../frontend/features/public/InfoPages';
import { DownloadPage } from '../frontend/features/public/DownloadPage';
import { HelpIndexPage, GuidePage } from '../frontend/features/public/HelpPages';

// The same route components supply HTML to visitors and crawlers. The browser
// mounts the normal application over this markup to enable account actions.
export function renderPublicPage(url: string) {
  return renderToStaticMarkup(
    <StaticRouter location={url}>
      <a href="#main-content" className="focus-ring sr-only z-[400] rounded-button bg-primary px-4 py-2 text-on-primary focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
      <header className="border-b border-line bg-surface px-6 py-3">
        <nav aria-label="Main navigation" className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2">
          <Link to="/">NeuroClass</Link><Link to="/help">Help and guides</Link><Link to="/download">Mobile app</Link><Link to="/about">About</Link>
        </nav>
      </header>
      <noscript><p>Public guides are available without JavaScript. Enable JavaScript to sign in or use classroom tools.</p></noscript>
      <Routes>
        <Route path="/" element={<Landing onSignIn={() => {}} onSignUp={() => {}} />} />
        <Route path="/help" element={<HelpIndexPage />} /><Route path="/help/:slug" element={<GuidePage />} />
        <Route path="/download" element={<DownloadPage />} />
        <Route path="/about" element={<AboutPage />} /><Route path="/contact" element={<ContactPage />} />
        <Route path="/privacy" element={<PrivacyPage />} /><Route path="/terms" element={<TermsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </StaticRouter>
  );
}
