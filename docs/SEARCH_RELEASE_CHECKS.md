# NeuroClass Google Search release checks

## Eligibility is not ranking

Only the public home, guide and information pages are candidates for search. They must be publicly reachable by Googlebot, serve a working HTTP 200 response, contain indexable content, and not have a noindex directive. These are [minimum eligibility requirements](https://developers.google.com/search/docs/essentials/technical), not a guarantee of crawling or inclusion. Do not remove authentication to make student or teacher records discoverable.

Google has no ordinary first-attempt approval or pass score for search. Ranking depends on relevance and usefulness for a particular search. Keep teacher and student guides specific to real workflows and consistent with the running product. Use descriptive headings, titles and ordinary HTML links. Avoid fabricated testimonials, efficacy claims, doorway pages, keyword stuffing, and paid ranking links. See Google's [people-first guidance](https://developers.google.com/search/docs/fundamentals/creating-helpful-content), [spam policies](https://developers.google.com/search/docs/essentials/spam-policies) and [SEO Starter Guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide).

## Implementation

The Vite build renders the actual public React content and navigation as HTML for everyone, including visitors without JavaScript. Each page has a unique title and canonical URL. The sitemap contains only public URLs and does not claim that all pages changed at every build. The root 404 file ensures unknown pages and missing assets do not pass as the homepage. Explicit Cloudflare Pages rewrites preserve private deep links. Their anonymous HTML shell carries noindex; the portal remains protected by authentication and server authorization. These flags are not access controls.

Keep VITE_SITE_URL set to the real canonical HTTPS origin. Do not index preview domains. Set VITE_GOOGLE_SITE_VERIFICATION only to the verification token for the owner's property if using the HTML tag method. Don't put API keys or private details in VITE_* variables. Confirm that the operator's public contact channel and privacy information accurately describe the deployed service; do not publish a personal email without permission.

## Checks before a request

1. Run `npm run build` then `node scripts/verify-search.mjs`.
2. On an authorized Pages preview, confirm correct routes, titles, headings, canonicals and crawlable link destinations. Ensure private pages are not in sitemap.xml; nonexistent pages must return HTTP 404. Production representatives should also check the mobile experience and staging-to-production differences. Cloudflare may add an intentional noindex header on preview deployments: never remove it to get a preview indexed.
3. After deployment, point `SEARCH_CHECK_ORIGIN` at the public production origin and run the verifier again against the same build. Check the origin, verification token and any WAF challenges, redirects, unavailable assets, real HTTP headers and rendering. Test the login callback and one real teacher/student deep link with a disposable account in staging. Keep production checks anonymous.
4. Open the verified URL-prefix or domain property in Search Console. Use **URL Inspection → Test live URL** for the canonical homepage and representative guides. Inspect the rendered result, crawl permission, indexing permission and canonical. Only when the correct public version passes, request indexing for the homepage and submit **/sitemap.xml** for all public pages. Repeated requests don't hurry the process. Review Page Indexing later and distinguish “submitted” from “indexed”.
5. AdSense and Google OAuth verification are separate processes, not prerequisites for organic search. No advertising or identity-verification settings are changed by this release.

References: [JavaScript SEO](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics), [sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [requesting a recrawl](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl), [Search Console URL Inspection](https://support.google.com/webmasters/answer/9012289), [Cloudflare Pages serving behavior](https://developers.cloudflare.com/pages/configuration/serving-pages/) and [redirects](https://developers.cloudflare.com/pages/configuration/redirects/).
