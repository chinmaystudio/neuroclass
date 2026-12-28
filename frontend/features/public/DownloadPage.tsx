import React from 'react';
import { Link } from 'react-router-dom';
import { Badge, buttonClasses, Card } from '../../components/ui';
import { mobileDownloads } from '../../config/mobileReleases';
import { PublicPage } from './PublicLayout';
import { usePageMeta } from './usePageMeta';

export const DownloadPage: React.FC = () => {
  const {android,ios}=mobileDownloads;
  usePageMeta({title:'Download the NeuroClass mobile app',description:'Check official NeuroClass app availability for Android and iPhone, or use the classroom website on your phone.',path:'/download'});
  return <PublicPage wide title="Download the NeuroClass mobile app" intro="Check availability for your device. You can use the NeuroClass website on your phone without installing an app.">
    <div className="grid gap-5 md:grid-cols-2">
      <Card as="section" className="flex min-w-0 flex-col items-start gap-3" aria-labelledby="android-app">
        <Badge tone={android?'success':'neutral'}>{android?'Release available':'Public release pending'}</Badge>
        <h2 id="android-app" className="text-section text-ink">Android</h2>
        {android ? <>
          <p className="text-body text-ink-2">Version {android.version} (build {android.build}). The link opens this exact APK on the official NeuroClass app repository.</p>
          <a href={android.url} rel="noopener noreferrer" className={buttonClasses('primary','lg')}>Download Android APK ({(android.bytes/1048576).toFixed(1)} MiB)</a>
          <details className="max-w-full text-support text-ink-2"><summary className="focus-ring cursor-pointer text-primary">File verification details</summary>
            <dl className="mt-3 space-y-2"><dt>APK SHA-256</dt><dd className="break-all font-mono">{android.sha256}</dd><dt>Signing certificate SHA-256</dt><dd className="break-all font-mono">{android.signerSha256}</dd></dl>
          </details>
        </> : <><p className="text-body text-ink-2">The new Android app is in testing. There is no verified public release download here yet. When a release is ready, this page will show its version, file size and download link.</p>
          <Link to="/" className={buttonClasses('primary','lg')}>Use NeuroClass on the web</Link></>}
      </Card>
      <Card as="section" className="flex min-w-0 flex-col items-start gap-3" aria-labelledby="ios-app">
        <Badge tone={ios?'success':'neutral'}>{ios?'App Store release available':'Use the web version'}</Badge>
        <h2 id="ios-app" className="text-section text-ink">iPhone and iPad</h2>
        {ios ? <><p className="text-body text-ink-2">Version {ios.version} is available through the official Apple App Store listing.</p><a href={ios.url} rel="noopener noreferrer" className={buttonClasses('primary','lg')}>View on the App Store</a></> :
        <><p className="text-body text-ink-2">No verified App Store release is listed here. Open the web version in your mobile browser and sign in with your usual NeuroClass account.</p><Link to="/" className={buttonClasses('outline','lg')}>Open the web version</Link></>}
      </Card>
    </div>
    <section className="mt-7 rounded-card border border-line bg-surface p-5" aria-labelledby="download-help"><h2 id="download-help" className="text-card text-ink">Before you install</h2>
      <p className="mt-2 text-body text-ink-2">Use this page for official release links, not forwarded APKs or test builds. Do not disable device security protections to install an unverified file. For classroom access questions, start with the <Link to="/help" className="focus-ring text-primary underline">help guides</Link>.</p>
    </section>
  </PublicPage>;
};
