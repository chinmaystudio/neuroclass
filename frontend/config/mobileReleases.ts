/**
 * Reviewed, public distribution metadata. Never read from user storage, URL
 * parameters, CI or a mutable "latest" tag. Null means no public installer.
 * See docs/MOBILE_DOWNLOAD.md before populating either entry.
 */
export const mobileReleaseManifest: { android: unknown; ios: unknown } = {
  android: {
    channel: 'beta',
    verified: true,
    nonDebuggable: true,
    deviceQaPassed: false,
    packageName: 'com.app.neuroclassmobile',
    version: '2.0.0',
    build: 20,
    bytes: 59975443,
    sha256: 'ebaeb8b2ee597f4ad580076da873ed54c70c777efa6b05ab6d8ad84d9ca6031e',
    signerSha256: '25084d14043afae5e6dfd40d67ca4bbf1b6c7157d15fc9eb56d229b060fac669',
    sourceCommit: 'f94eadd84f0cd4a3d14061ed0527c6264ccd264f',
    tag: 'android-v2.0.0-20-beta',
    asset: 'NeuroClass-2.0.0-20-beta-release.apk',
  },
  ios: null,
};

const versionPattern = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const digestPattern = /^[a-f0-9]{64}$/i;
const record = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;

export interface AndroidRelease {
  channel: 'beta' | 'stable'; deviceQaPassed: boolean;
  version: string; build: number; url: string; bytes: number; sha256: string; signerSha256: string;
}
export function androidRelease(input: unknown): AndroidRelease | null {
  const m = record(input);
  if (!m || m.verified !== true || m.nonDebuggable !== true || m.packageName !== 'com.app.neuroclassmobile') return null;
  const { channel, deviceQaPassed, version: v, build, bytes, sha256: hash, signerSha256: signer, sourceCommit: commit } = m;
  if ((channel !== 'beta' && channel !== 'stable') || typeof deviceQaPassed !== 'boolean' ||
      (channel === 'stable' && !deviceQaPassed) ||
      typeof v !== 'string' || !versionPattern.test(v) || Number(v.split('.')[0]) < 2 ||
      typeof build !== 'number' || !Number.isSafeInteger(build) || build < 1 ||
      typeof bytes !== 'number' || !Number.isSafeInteger(bytes) || bytes < 1 ||
      typeof hash !== 'string' || !digestPattern.test(hash) || typeof signer !== 'string' || !digestPattern.test(signer) ||
      typeof commit !== 'string' || !/^[a-f0-9]{40}$/i.test(commit)) return null;
  const versionBuild = v + '-' + build + (channel === 'beta' ? '-beta' : '');
  const tag = 'android-v' + versionBuild;
  const asset = 'NeuroClass-' + versionBuild + '-release.apk';
  if (m.tag !== tag || m.asset !== asset || 'url' in m) return null;
  return {
    channel, deviceQaPassed, version: v, build, bytes, sha256: hash.toLowerCase(), signerSha256: signer.toLowerCase(),
    url: 'https://github.com/chinmaystudio/neuroclass_app/releases/download/' + tag + '/' + asset,
  };
}
export function iosRelease(input: unknown): {version: string; url:string} | null {
  const m=record(input);
  if (!m || m.verified!==true || typeof m.appStoreId!=='string' || !/^[1-9]\d{6,11}$/.test(m.appStoreId) ||
      typeof m.version!=='string'||!versionPattern.test(m.version)||'url' in m) return null;
  return {version:m.version,url:'https://apps.apple.com/app/id'+m.appStoreId};
}
export const mobileDownloads = {
  android:androidRelease(mobileReleaseManifest.android),
  ios:iosRelease(mobileReleaseManifest.ios),
};
