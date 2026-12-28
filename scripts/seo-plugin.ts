/** Generate actual public pages at build time, not crawler-only content or a client-only shell. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import type { Plugin } from 'vite';
import { PUBLIC_ROUTES } from '../frontend/features/public/content';
import { publicStructuredData } from '../frontend/features/public/structuredData';

const esc = (s: string) => s.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const structured = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

// Build a tiny, server-only renderer from the actual public route components.
// Dependencies resolve from the application's node_modules. No renderer source,
// credentials, UI sessions or server-side bundle is copied to the public site.
function renderer(env: Record<string, string>) {
  const cache = path.resolve('node_modules/.cache');
  fs.mkdirSync(cache, { recursive: true });
  const dir = fs.mkdtempSync(path.join(cache, 'nc-public-'));
  const out = path.join(dir, 'render.cjs');
  const requireLocal = createRequire(path.resolve('package.json'));
  try {
    const keys = ['VITE_SITE_URL', 'VITE_SITE_OPERATOR', 'VITE_CONTACT_EMAIL', 'VITE_ADSENSE_CLIENT', 'VITE_ADSENSE_SLOT'];
    const publicEnv = Object.fromEntries(keys.filter(k => env[k] !== undefined).map(k => [k, env[k]]));
    buildSync({ entryPoints: ['scripts/prerender-public.tsx'], outfile: out, bundle: true,
      platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic', logLevel: 'silent',
      define: { 'import.meta.env': JSON.stringify(publicEnv) } });
    return requireLocal(out).renderPublicPage as (route: string) => string;
  } finally {
    delete requireLocal.cache[out];
    if (fs.existsSync(out)) fs.unlinkSync(out);
    fs.rmdirSync(dir);
  }
}

export function seoPlugin(env: Record<string, string>): Plugin {
  const baseUrl = new URL(env.VITE_SITE_URL?.trim() || 'https://neuroclass.pages.dev');
  if (baseUrl.protocol !== 'https:' || baseUrl.username || baseUrl.password || baseUrl.pathname !== '/' || baseUrl.search || baseUrl.hash) {
    throw new Error('VITE_SITE_URL must be the public HTTPS origin, without a path, credentials or query.');
  }
  const site = baseUrl.origin;
  const client = env.VITE_ADSENSE_CLIENT?.trim();
  const gsv = env.VITE_GOOGLE_SITE_VERIFICATION?.trim() || (site === 'https://neuroclass.pages.dev' ? 'EzD_hJGV3hk9frfDz6lbtkrBfye64m8t4R0bAhMcU50' : undefined);
  return {
    name: 'neuroclass-seo', apply: 'build',
    writeBundle(opts) {
      const dir = opts.dir ?? 'dist';
      const shell = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
      if (!shell.includes('<div id="root"></div>') || !/<title>[\s\S]*?<\/title>/.test(shell)) throw new Error('Public HTML template is missing its root or title');
      const render = renderer(env);
      const emit = (name:string, content:string) => {
        const dest = path.join(dir, name); fs.mkdirSync(path.dirname(dest), { recursive:true }); fs.writeFileSync(dest,content);
      };
      for (const r of PUBLIC_ROUTES) {
        const url = site + r.path;
        const title = r.title.startsWith('NeuroClass') ? r.title : r.title + ' | NeuroClass';
        const graph = publicStructuredData(site, r.path, env.VITE_SITE_OPERATOR);
        const head = [
          '<title>' + esc(title) + '</title>',
          '<meta name="description" content="' + esc(r.description) + '">',
          '<meta name="robots" content="index, follow">',
          '<meta name="theme-color" content="#1a73e8">',
          '<link rel="canonical" href="' + esc(url) + '">',
          '<meta property="og:site_name" content="NeuroClass">',
          '<meta property="og:title" content="' + esc(title) + '">',
          '<meta property="og:description" content="' + esc(r.description) + '">',
          '<meta property="og:type" content="' + (r.path.startsWith('/help/') ? 'article' : 'website') + '">',
          '<meta property="og:url" content="' + esc(url) + '">',
          '<meta property="og:image" content="' + esc(site + '/logo.png') + '">',
          '<meta name="twitter:card" content="summary">',
          gsv ? '<meta name="google-site-verification" content="' + esc(gsv) + '">' : '',
          client ? '<meta name="google-adsense-account" content="' + esc(client) + '">' : '',
          graph ? '<script id="neuroclass-public-structured-data" type="application/ld+json">' + structured(graph) + '</script>' : '',
        ].filter(Boolean).join('\n    ');
        const markup = render(r.path);
        if (!markup.includes('<h1')) throw new Error('Missing public page content at '+r.path);
        emit(r.path === '/' ? 'index.html' : r.path.slice(1)+'.html',
          shell.replace(/<title>[\s\S]*?<\/title>/, () => head).replace('<div id="root"></div>', () => '<div id="root">'+markup+'</div>'));
      }
      const privateHead = '<title>NeuroClass portal</title><meta name="robots" content="noindex, nofollow">';
      emit('portal.html', shell.replace(/<title>[\s\S]*?<\/title>/,privateHead));
      emit('404.html', '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, follow"><title>Page not found | NeuroClass</title></head><body><main><h1>Page not found</h1><p>This address does not point to a NeuroClass page.</p><a href="/">NeuroClass home</a> · <a href="/help">Help and guides</a></main></body></html>');
      emit('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+PUBLIC_ROUTES.map(r => '  <url><loc>'+esc(site+r.path)+'</loc></url>').join('\n')+'\n</urlset>\n');
      // A robots disallow would prevent Google from observing a portal's
      // noindex. Authorization protects the real records, not crawler rules.
      // Public content is crawlable for search and agent discovery. Hold
      // private routes with authorization and explicit noindex, not robots.
      // No provider-specific model-training preference is implied by this build.
      emit('robots.txt', 'User-agent: *\nAllow: /\n\nSitemap: '+site+'/sitemap.xml\n');
      // Optional human-readable documentation index; Google Search does not
      // require or use llms.txt as a ranking signal. No private route or token.
      emit('llms.txt', '# NeuroClass\n\n> NeuroClass is a classroom learning management web application for teachers and students.\n\nThis is an index to public product information. Classroom tools require sign-in and role permissions. Python and JavaScript local previews are not authoritative grades. Automatic hidden-case grading and other execution languages depend on an available configured trusted runner.\n\n## Product and documentation\n\n' + PUBLIC_ROUTES.map(r => '- [' + r.title + '](' + site + r.path + '): ' + r.description).join('\n') + '\n');
      if (client && /^ca-pub-\d{10,20}$/.test(client)) emit('ads.txt', 'google.com, '+client.slice(3)+', DIRECT, f08c47fec0942fa0\n');
    },
  };
}
