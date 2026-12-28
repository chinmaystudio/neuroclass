import React from 'react';
import { Link } from 'react-router-dom';
import { Badge, buttonClasses, Card } from '../../components/ui';
import type { AndroidRelease } from '../../config/mobileReleases';

export function AndroidDownloadCard({ release }: { release: AndroidRelease | null }) {
  const beta = release?.channel === 'beta';
  return <Card as="section" className="flex min-w-0 flex-col items-start gap-3" aria-labelledby="android-app">
    <Badge tone={beta ? 'warning' : release ? 'success' : 'neutral'}>
      {beta ? 'Android early-access beta' : release ? 'Stable release available' : 'Public release pending'}
    </Badge>
    <h2 id="android-app" className="text-section text-ink">Android</h2>
    {release ? <>
      <p className="text-body text-ink-2">Version {release.version} (build {release.build}), {(release.bytes/1048576).toFixed(1)} MiB. This APK is hosted in the official NeuroClass app repository.</p>
      {beta && <div id="android-beta-notice" className="rounded-card border border-warning/40 bg-warning-bg px-4 py-3 text-support text-warning-ink">
        <p className="font-semibold">For testing, not for protected exams.</p>
        <p className="mt-1">{!release.deviceQaPassed && 'Physical-device testing is not complete. '}Try the beta with practice work only. For a graded or proctored exam, use the setup your teacher or institution has approved.</p>
      </div>}
      <a href={release.url} rel="noopener noreferrer" aria-describedby={beta ? 'android-beta-notice' : undefined}
        className={buttonClasses('primary','lg','h-auto min-h-11 max-w-full whitespace-normal py-2 text-center')}>{beta ? 'Download Android beta APK' : 'Download Android APK'}</a>
      <Link to="/" className="focus-ring rounded-control text-support text-primary underline">Use NeuroClass on the web instead</Link>
      <p className="text-support text-ink-2"><strong>Already have an older app?</strong> Android cannot update an installation signed with a different key. If an update fails, keep the installed app and use the website. Uninstalling can remove drafts or other data stored only on your device.</p>
      <details className="max-w-full text-support text-ink-2"><summary className="focus-ring cursor-pointer text-primary">File verification details</summary>
        <dl className="mt-3 space-y-2"><dt>APK SHA-256</dt><dd className="break-all font-mono">{release.sha256}</dd><dt>Signing certificate SHA-256</dt><dd className="break-all font-mono">{release.signerSha256}</dd></dl>
      </details>
    </> : <><p className="text-body text-ink-2">The new Android app is in testing. There is no verified public release download here yet. When a release is ready, this page will show its version, file size and download link.</p>
      <Link to="/" className={buttonClasses('primary','lg')}>Use NeuroClass on the web</Link></>}
  </Card>;
}
