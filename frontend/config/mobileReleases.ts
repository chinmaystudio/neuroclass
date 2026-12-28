/**
 * Public distribution metadata, reviewed at release time. This is NOT linked to
 * mutable "latest", a branch, GitHub Actions, query parameters or user storage.
 * Null means the website does not offer a public installer for that platform.
 * See docs/MOBILE_DOWNLOAD.md before populating either entry.
 */
export const mobileReleaseManifest: { android: unknown; ios: unknown } = {
  android: null,
  ios: null,
};

const versionPattern = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
const digestPattern = /^[a-f0-9]{64}$/i;
const record = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;

export interface AndroidRelease {
  version: string; build: number; url: string; bytes: number; sha256: string; signerSha256: string;
}
export function androidRelease(input: unknown): AndroidRelease | null {
  const m = record(input);
  if (!m || m.verified !== true || m.packageName !== 'com.app.neuroclassmobile') return null;
  const v=m.version, build=m.build, bytes=m.bytes, hash=m.sha256, signer=m.signerSha256, commit=m.sourceCommit;
  if (typeof v!=='string'||!versionPattern.test(v)||Number(v.split('.')[0])<2||
      typeof build!=='number'||!Number.isSafeInteger(build)||build<1||
      typeof bytes!=='number'||!Number.isSafeInteger(bytes)||bytes<1||
      typeof hash!=='string'||!digestPattern.test(hash)||typeof signer!=='string'||!digestPattern.test(signer)||
      typeof commit!=='string'||!/^[a-f0-9]{40}$/i.test(commit)) return null;
  const tag='android-v'+v+'-'+build;
  const asset='NeuroClass-'+v+'-'+build+'-release.apk';
  if (m.tag!==tag || m.asset!==asset || 'url' in m) return null;
  return {
    version:v,build,bytes,sha256:hash.toLowerCase(),signerSha256:signer.toLowerCase(),
    url:'https://github.com/chinmaystudio/neuroclass_app/releases/download/'+tag+'/'+asset,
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
