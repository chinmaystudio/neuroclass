import { OFFICIAL_YOUTUBE_CHANNEL, PUBLIC_ROUTES } from './content';

/** Shared build-time and client-side graph. Only facts visible on the public
 * site; no invented ratings, pricing, affiliations or user records. */
export function publicStructuredData(site: string, path: string, operator?: string) {
  const route = PUBLIC_ROUTES.find(r => r.path === path);
  if (!route) return null;
  const home = site + '/';
  const publisher = operator?.trim() || 'NeuroClass team';
  const website = home + '#website';
  const software = home + '#application';
  const organization = home + '#publisher';
  const nodes: Record<string, unknown>[] = [
    { '@type': 'WebPage', '@id': site + path + '#page', url: site + path,
      name: route.title, description: route.description, isPartOf: { '@id': website },
      about: { '@id': software }, inLanguage: 'en' },
  ];
  if (path === '/') {
    nodes.push(
      { '@type': 'WebSite', '@id': website, name: 'NeuroClass', alternateName: ['NeuroClass AI Classroom', 'NeuroClass AI', new URL(home).hostname], url: home,
        inLanguage: 'en', publisher: { '@id': organization } },
      { '@type': 'Organization', '@id': organization, name: publisher,
        url: home, logo: site + '/logo.png', sameAs: [OFFICIAL_YOUTUBE_CHANNEL] },
      { '@type': 'WebApplication', '@id': software, name: 'NeuroClass',
        url: home, image: site + '/logo.png', applicationCategory: 'EducationalApplication',
        description: route.description, publisher: { '@id': organization },
        featureList: [
          'Classrooms with a join code',
          'Online tests and teacher review',
          'Browser coding IDE and assignments',
          'Verified attendance',
          'AI tutor with classroom materials',
          'Role-scoped MCP integration',
        ] },
    );
    Object.assign(nodes[0], { mainEntity: { '@id': software } });
  }
  if (path.startsWith('/help/')) {
    const crumbId = site + path + '#breadcrumbs';
    nodes.push({ '@type': 'BreadcrumbList', '@id': crumbId, itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Help', item: site + '/help' },
      { '@type': 'ListItem', position: 2, name: route.title, item: site + path },
    ] });
    Object.assign(nodes[0], { breadcrumb: { '@id': crumbId } });
  }
  return { '@context': 'https://schema.org', '@graph': nodes };
}
