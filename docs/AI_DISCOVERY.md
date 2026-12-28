# NeuroClass: AI search discovery

This is a public-content and indexing improvement, not a guaranteed ranking or a special AI submission protocol.

## What changed
- Homepage clearly identifies NeuroClass and links directly to online tests, browser coding IDE, class materials, AI tutoring, role-scoped MCP and assignment guides.
- Actual public route components are prerendered as readable HTML. The sitemap lists canonical public pages; each guide has unique metadata, relevant links and breadcrumbs.
- Homepage JSON-LD links WebSite, WebPage, WebApplication and the named publisher. It describes only visible features; no unverified identity, external profiles, star ratings, claims of real payments or reviews are fabricated. General semantic markup does not guarantee software-app rich results.
- The generated llms.txt is an optional documentation directory for people or clients who choose to use it. Google Search expressly says it does not use llms.txt or special AI markup to rank or display results.
- Existing wildcard robots policy allows public search and AI crawlers to retrieve public content. Private route shells remain noindex and authentication/authorization protects actual private records. Do not weaken authorization or publish private test/grade records for indexing.
- Current limitations are stated: browser previews of Python/JavaScript are not official grades; hidden grading/other languages require a configured trusted runner; AI responses need review; proctoring is not an automatic verdict.

## Operator verification after deployment
1. Check the public production homepage, /robots.txt, /sitemap.xml, /llms.txt and all canonical guides. Run `node scripts/verify-search.mjs` after build; optionally set SEARCH_CHECK_ORIGIN to an authorized deployed origin to check raw HTML and routing.
2. In the verified Google Search Console property, submit the updated sitemap once if needed. Inspect homepage and the new public guides; review Indexing reports. If unavailable or quota-limited, wait rather than request repeatedly. Confirm Search generative AI inclusion controls have not been set to exclude the site by the owner. Review Google AI Overviews/AI Mode and Search Console reports after recrawling if the account has them.
3. Googlebot access and indexable useful content make pages eligible for Search, including AI features, but results and citations are selected automatically. Check genuine branded and useful nonbrand queries after indexing, and improve useful classroom documentation based on actual user needs.
4. If the owner has already verified the site in Bing Webmaster Tools, submit the same canonical sitemap once and inspect its AI Performance report when available. Do not create accounts or submit URLs repeatedly to force citations.
5. OAI-SearchBot is distinct from GPTBot training. The site has not changed provider-specific training preferences. Check Cloudflare bot controls if verified crawler traffic is blocked; do not whitelist arbitrary spoofed agents or weaken bot protection globally. A crawler should see the same content that a normal visitor sees.

## Official documentation consulted (2026-12-28)
- Google AI optimization guide: https://developers.google.com/search/docs/fundamentals/ai-optimization-guide
- Google generative AI controls: https://developers.google.com/search/docs/fundamentals/gen-ai-controls
- Google site names: https://developers.google.com/search/docs/appearance/site-names
- Google structured data guidelines: https://developers.google.com/search/docs/appearance/structured-data/sd-policies
- OpenAI crawlers: https://developers.openai.com/api/docs/bots
- Bing Webmaster guidelines (including Copilot grounding): https://www.bing.com/webmasters/help/webmaster-guidelines-30fba23a
- Bing AI Performance: https://www.bing.com/webmasters/help/ai-performance-9f8e7d6c

No SEO vendor, backlink purchase, fabricated mentions, paid service, new account, deceptive content or ranking promises are involved.
