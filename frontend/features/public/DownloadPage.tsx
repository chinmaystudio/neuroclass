import React from 'react';
import { Link } from 'react-router-dom';
import { Badge, buttonClasses, Card } from '../../components/ui';
import { mobileDownloads } from '../../config/mobileReleases';
import { AndroidDownloadCard } from './AndroidDownloadCard';
import { PublicPage } from './PublicLayout';
import { usePageMeta } from './usePageMeta';

export const DownloadPage: React.FC = () => {
  const {android,ios}=mobileDownloads;
  usePageMeta({title:'Download the NeuroClass mobile app',description:'Check official NeuroClass app availability for Android and iPhone, or use the classroom website on your phone.',path:'/download'});
  return <PublicPage wide title="Download the NeuroClass mobile app" intro="Check availability for your device. You can use the NeuroClass website on your phone without installing an app.">
    <div className="grid gap-5 md:grid-cols-2">
      <AndroidDownloadCard release={android} />
      <Card as="section" className="flex min-w-0 flex-col items-start gap-3" aria-labelledby="ios-app">
        <Badge tone={ios?'success':'neutral'}>{ios?'App Store release available':'Use the web version'}</Badge>
        <h2 id="ios-app" className="text-section text-ink">iPhone and iPad</h2>
        {ios ? <><p className="text-body text-ink-2">Version {ios.version} is available through the official Apple App Store listing.</p><a href={ios.url} rel="noopener noreferrer" className={buttonClasses('primary','lg')}>View on the App Store</a></> :
        <><p className="text-body text-ink-2">No verified App Store release is listed here. Open the web version in your mobile browser and sign in with your usual NeuroClass account.</p><Link to="/" className={buttonClasses('outline','lg')}>Open the web version</Link></>}
      </Card>
    </div>
    <section className="mt-7 rounded-card border border-line bg-surface p-5" aria-labelledby="download-help"><h2 id="download-help" className="text-card text-ink">Before you install</h2>
      <p className="mt-2 text-body text-ink-2">Use the release links on this page, not forwarded APKs or developer debug builds. Keep device security protections on. If Android blocks installation, use the website instead. For classroom access questions, start with the <Link to="/help" className="focus-ring text-primary underline">help guides</Link>.</p>
    </section>
  </PublicPage>;
};
