const { escapeHtml } = require('../utils/httpUtils');

const CRAWLER_REGEX = /(facebookexternalhit|twitterbot|linkedinbot|whatsapp|telegrambot|slackbot|discordbot|googlebot|bingbot|applebot|duckduckbot|yandexbot|baiduspider|gptbot|oai-searchbot|chatgpt-user|perplexitybot|perplexity-user|claudebot|claude-web|anthropic-ai|google-extended|applebot-extended|cohere-ai|meta-externalagent)/i;

function resolvePublicOrigin(req, publicSettings = {}, config = {}) {
  const configuredCanonical = typeof publicSettings?.canonicalUrl === 'string'
    ? publicSettings.canonicalUrl.trim().replace(/\/+$/, '')
    : '';
  if (/^https?:\/\//i.test(configuredCanonical)) {
    return configuredCanonical;
  }
  const envPublicSiteUrl = typeof config?.publicSiteUrl === 'string'
    ? config.publicSiteUrl.trim().replace(/\/+$/, '')
    : '';
  if (/^https?:\/\//i.test(envPublicSiteUrl)) {
    return envPublicSiteUrl;
  }
  const host = String(req?.headers?.host || 'localhost:5000').trim();
  const isLoopback = host.includes('localhost') || host.startsWith('127.0.0.1');
  const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const protocol = forwardedProto || (config?.nodeEnv === 'production' && !isLoopback ? 'https' : 'http');
  return `${protocol}://${host}`;
}

function resolveAbsoluteAssetUrl(assetUrl, canonicalBase) {
  const raw = String(assetUrl || '').trim();
  if (!raw) return `${canonicalBase}/og-image.png`;
  if (/^https?:\/\//i.test(raw)) return raw;
  const normalizedPath = raw.startsWith('/') ? raw : `/${raw}`;
  return `${canonicalBase}${normalizedPath}`;
}

function safeJsonLdStringify(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

function buildRobotsTxt(origin) {
  const base = String(origin || '').replace(/\/+$/, '');
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    '',
    'User-agent: GPTBot',
    'Allow: /',
    'Disallow: /admin',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    'Disallow: /admin',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    'Disallow: /admin',
    '',
    'User-agent: ClaudeBot',
    'Allow: /',
    'Disallow: /admin',
    '',
    'User-agent: Google-Extended',
    'Allow: /',
    'Disallow: /admin',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    `Sitemap: ${base}/api/public/sitemap.xml`,
    ''
  ].join('\n');
}

function getPublishedCertificates(store) {
  if (typeof store?.getPublicCertificates === 'function') {
    return store.getPublicCertificates() || [];
  }
  const raw = Array.isArray(store?.state?.certificates) ? store.state.certificates : [];
  return raw.filter((c) => !c?.status || c.status === 'published');
}

function resolveRouteSeoPayload({ pathname, origin, store, publicSettings }) {
  const profile = typeof store?.getProfile === 'function' ? (store.getProfile() || {}) : {};
  const projects = typeof store?.getPublicProjects === 'function' ? (store.getPublicProjects() || []) : [];
  const skills = typeof store?.getSkills === 'function' ? (store.getSkills() || []) : [];
  const certificates = getPublishedCertificates(store);

  const brandAuthor = profile.displayName || profile.name || publicSettings.author || 'Ayush Prajapati';
  const defaultTitle = publicSettings.seoTitle || publicSettings.ogTitle || publicSettings.siteTitle || `${brandAuthor} | Full-Stack Developer & Software Engineer`;
  const defaultDesc = publicSettings.seoDescription || publicSettings.ogDescription || profile.headline || `Portfolio of ${brandAuthor}, B.Tech CSE student specializing in Full-Stack MERN, Java, AI & Cloud Systems.`;
  const defaultImage = publicSettings.ogImage || '/og-image.png';
  const defaultRobots = publicSettings.robotsIndex || 'index, follow';

  const skillNames = skills
    .flatMap((cat) => (Array.isArray(cat?.items) ? cat.items : []))
    .map((item) => (typeof item === 'string' ? item : item?.name))
    .filter(Boolean)
    .slice(0, 24);

  const sameAs = [
    profile.socialLinks?.github,
    profile.socialLinks?.linkedin,
    profile.socialLinks?.instagram,
    profile.socialLinks?.leetcode
  ].filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u.trim()));

  const basePersonSchema = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: brandAuthor,
    url: origin,
    jobTitle: profile.roleBadge || 'Full-Stack Developer & Software Engineer',
    description: defaultDesc,
    image: resolveAbsoluteAssetUrl(profile.portrait?.url || profile.photoUrl || defaultImage, origin),
    ...(profile.education?.college ? {
      alumniOf: {
        '@type': 'EducationalOrganization',
        name: profile.education.college
      }
    } : {}),
    ...(skillNames.length ? { knowsAbout: skillNames } : {}),
    ...(sameAs.length ? { sameAs } : {})
  };

  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return {
      title: `Admin Portal | ${brandAuthor}`,
      description: 'Administrator dashboard.',
      image: resolveAbsoluteAssetUrl(defaultImage, origin),
      canonicalUrl: `${origin}/admin`,
      robots: 'noindex, nofollow',
      keywords: '',
      author: brandAuthor,
      siteName: publicSettings.siteName || `${brandAuthor} Portfolio`,
      ogType: 'website',
      schemas: [],
      semanticHtml: `<main><h1>${escapeHtml(brandAuthor)} Admin Portal</h1></main>`
    };
  }

  let title = defaultTitle;
  let description = defaultDesc;
  let image = defaultImage;
  let ogType = 'website';
  let activeProject = null;

  if (pathname.startsWith('/projects/')) {
    const slug = pathname.replace(/^\/projects\//, '').split('/')[0];
    const project = typeof store?.getPublicProjectBySlug === 'function' ? store.getPublicProjectBySlug(slug) : null;
    if (project) {
      activeProject = project;
      title = `${project.title} | ${brandAuthor} Portfolio`;
      description = project.shortDescription || project.summary || description;
      image = project.coverImage || project.thumbnailUrl || project.thumbnail || image;
      ogType = 'article';
    }
  } else if (pathname === '/about') {
    title = `About | ${brandAuthor}`;
    description = profile.bio || profile.headline || description;
  } else if (pathname === '/journey') {
    title = `Journey & Milestones | ${brandAuthor}`;
    description = `Academic achievements, hackathons, and engineering milestones of ${brandAuthor}.`;
  } else if (pathname === '/skills') {
    title = `Technical Skills | ${brandAuthor}`;
    description = skillNames.length
      ? `${brandAuthor} engineering stack: ${skillNames.slice(0, 12).join(', ')}.`
      : description;
  } else if (pathname === '/projects') {
    title = `Featured Projects | ${brandAuthor}`;
    description = projects.length
      ? `Explore ${projects.length} full-stack software engineering projects built by ${brandAuthor}.`
      : description;
  } else if (pathname === '/certificates') {
    title = `Certifications & Credentials | ${brandAuthor}`;
    description = `Verified technical certifications and competition awards earned by ${brandAuthor}.`;
  } else if (pathname === '/contact') {
    title = `Contact & Hire | ${brandAuthor}`;
    description = `Get in touch with ${brandAuthor} for software engineering roles, internships, and collaborations.`;
  }

  const normalizedPath = pathname === '/' ? '/' : pathname;
  const canonicalUrl = `${origin}${normalizedPath}`;

  const projectItemListSchema = projects.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: `${brandAuthor} Projects`,
        itemListElement: projects.slice(0, 12).map((p, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: p.title,
          url: `${origin}/projects/${encodeURIComponent(p.slug || p.id)}`,
          description: p.shortDescription || ''
        }))
      }
    : null;

  const projectDetailSchema = activeProject
    ? {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: activeProject.title,
        headline: activeProject.title,
        description: activeProject.shortDescription || activeProject.problemContext || description,
        applicationCategory: activeProject.category || 'WebApplication',
        operatingSystem: 'All',
        url: activeProject.liveDemoUrl || canonicalUrl,
        ...(activeProject.githubUrl ? { codeRepository: activeProject.githubUrl } : {}),
        author: {
          '@type': 'Person',
          name: brandAuthor,
          url: origin
        }
      }
    : null;

  const websiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: publicSettings.siteName || `${brandAuthor} Portfolio`,
    url: origin,
    author: { '@type': 'Person', name: brandAuthor }
  };

  const schemas = [basePersonSchema, websiteSchema];
  if (projectDetailSchema) schemas.push(projectDetailSchema);
  else if (projectItemListSchema) schemas.push(projectItemListSchema);

  const milestones = Array.isArray(profile.learningJourney) ? profile.learningJourney.slice(0, 10) : [];
  const semanticHtml = `
    <main style="max-width:900px;margin:0 auto;padding:32px 20px;font-family:sans-serif;color:#e2e8f0;background:#05080f;">
      <header>
        <h1>${escapeHtml(brandAuthor)} — ${escapeHtml(profile.roleBadge || 'Full-Stack Developer & Software Engineer')}</h1>
        <p>${escapeHtml(description)}</p>
        ${profile.education?.college ? `<p>Education: ${escapeHtml(profile.education.degree || 'B.Tech CSE')} at ${escapeHtml(profile.education.college)}</p>` : ''}
      </header>
      ${activeProject ? `
        <section>
          <h2>${escapeHtml(activeProject.title)}</h2>
          <p>${escapeHtml(activeProject.shortDescription || '')}</p>
          ${activeProject.problemContext ? `<p>${escapeHtml(activeProject.problemContext)}</p>` : ''}
          ${activeProject.approachArchitecture ? `<p>${escapeHtml(activeProject.approachArchitecture)}</p>` : ''}
          ${((Array.isArray(activeProject.technologies) && activeProject.technologies.length ? activeProject.technologies : activeProject.techStack) || []).length ? `<p>Tech Stack: ${escapeHtml((Array.isArray(activeProject.technologies) && activeProject.technologies.length ? activeProject.technologies : activeProject.techStack).join(', '))}</p>` : ''}
        </section>
      ` : ''}
      ${skillNames.length ? `<section><h2>Technical Skills</h2><p>${escapeHtml(skillNames.join(', '))}</p></section>` : ''}
      ${projects.length ? `
        <section>
          <h2>Projects by ${escapeHtml(brandAuthor)}</h2>
          <ul>
            ${projects.slice(0, 10).map((p) => `<li><a href="${escapeHtml(`${origin}/projects/${encodeURIComponent(p.slug || p.id)}`)}">${escapeHtml(p.title)}</a> — ${escapeHtml(p.shortDescription || '')}</li>`).join('')}
          </ul>
        </section>
      ` : ''}
      ${milestones.length ? `
        <section>
          <h2>Milestones &amp; Achievements</h2>
          <ul>
            ${milestones.map((m) => `<li><strong>${escapeHtml(m.title || '')}</strong> (${escapeHtml(m.period || '')}) — ${escapeHtml(m.description || '')}</li>`).join('')}
          </ul>
        </section>
      ` : ''}
      ${certificates.length ? `
        <section>
          <h2>Certificates &amp; Awards</h2>
          <ul>
            ${certificates.slice(0, 10).map((c) => `<li>${escapeHtml(c.title || '')}${c.issuer ? ` — ${escapeHtml(c.issuer)}` : ''}</li>`).join('')}
          </ul>
        </section>
      ` : ''}
      <footer>
        <nav>
          <a href="${escapeHtml(`${origin}/`)}">Home</a> |
          <a href="${escapeHtml(`${origin}/about`)}">About</a> |
          <a href="${escapeHtml(`${origin}/journey`)}">Journey</a> |
          <a href="${escapeHtml(`${origin}/skills`)}">Skills</a> |
          <a href="${escapeHtml(`${origin}/projects`)}">Projects</a> |
          <a href="${escapeHtml(`${origin}/certificates`)}">Certificates</a> |
          <a href="${escapeHtml(`${origin}/contact`)}">Contact</a>
        </nav>
      </footer>
    </main>
  `;

  return {
    title,
    description,
    image: resolveAbsoluteAssetUrl(image, origin),
    canonicalUrl,
    robots: defaultRobots,
    keywords: publicSettings.seoKeywords || '',
    author: brandAuthor,
    siteName: publicSettings.siteName || `${brandAuthor} Portfolio`,
    ogType,
    schemas,
    semanticHtml
  };
}

function buildCrawlerSeoHtml(html, { pathname, canonicalBase, store, publicSettings = {} }) {
  const payload = resolveRouteSeoPayload({
    pathname,
    origin: canonicalBase,
    store,
    publicSettings
  });

  let modified = html;

  if (/<title>[\s\S]*?<\/title>/i.test(modified)) {
    modified = modified.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtml(payload.title)}</title>`);
  }

  // Strip conflicting static meta/canonical/json-ld tags before injecting live CMS tags
  const stripRegex = /(?:\s*(?:<meta\s+[^>]*?(?:property=["']og:(?:title|description|image|url|type|site_name)["']|name=["'](?:twitter:(?:card|title|description|image)|description|robots|googlebot|keywords|author)["'])[^>]*?\/?>|<link\s+[^>]*?rel=["']canonical["'][^>]*?\/?>|<script\s+[^>]*?type=["']application\/ld\+json["'][^>]*?>[\s\S]*?<\/script>))/gi;
  modified = modified.replace(stripRegex, '');

  const headTags = [
    `<meta name="description" content="${escapeHtml(payload.description)}" />`,
    payload.keywords ? `<meta name="keywords" content="${escapeHtml(payload.keywords)}" />` : '',
    `<meta name="author" content="${escapeHtml(payload.author)}" />`,
    `<meta name="robots" content="${escapeHtml(payload.robots)}" />`,
    `<link rel="canonical" href="${escapeHtml(payload.canonicalUrl)}" />`,
    `<meta property="og:title" content="${escapeHtml(payload.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(payload.description)}" />`,
    `<meta property="og:image" content="${escapeHtml(payload.image)}" />`,
    `<meta property="og:url" content="${escapeHtml(payload.canonicalUrl)}" />`,
    `<meta property="og:type" content="${escapeHtml(payload.ogType)}" />`,
    `<meta property="og:site_name" content="${escapeHtml(payload.siteName)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(payload.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(payload.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(payload.image)}" />`,
    ...payload.schemas.map((schema) => `<script type="application/ld+json">${safeJsonLdStringify(schema)}</script>`)
  ].filter(Boolean).join('\n    ');

  if (modified.includes('</head>')) {
    modified = modified.replace('</head>', () => `    ${headTags}\n  </head>`);
  }

  if (/<div id=["']root["']><\/div>/i.test(modified)) {
    modified = modified.replace(
      /<div id=["']root["']><\/div>/i,
      () => `<div id="root">${payload.semanticHtml || ''}</div>`
    );
  }

  return modified;
}

module.exports = {
  CRAWLER_REGEX,
  resolvePublicOrigin,
  resolveAbsoluteAssetUrl,
  buildRobotsTxt,
  buildCrawlerSeoHtml
};
