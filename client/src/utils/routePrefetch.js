const routePrefetchCache = new Set();

export const routeLoaders = {
  '/about': () => import('../pages/About/About'),
  '/journey': () => import('../pages/Journey/Journey'),
  '/achievements': () => import('../pages/Journey/Journey'),
  '/skills': () => import('../pages/Skills/Skills'),
  '/projects': () => import('../pages/Projects/Projects'),
  '/projects/': () => import('../pages/Projects/ProjectDetail'),
  '/certificates': () => import('../pages/Certificates/Certificates'),
  '/contact': () => import('../pages/Contact/Contact'),
  '/connect': () => import('../pages/Contact/Contact'),
  '/hire': () => import('../pages/Contact/Contact'),
  '/admin': () => import('../pages/Admin/Admin'),
  '/login': () => import('../pages/Admin/Admin')
};

/**
 * Prefetches a route module once (respects Save-Data / slow cellular when passive).
 */
export function prefetchRoute(pathname, { passive = false } = {}) {
  if (typeof window === 'undefined' || !pathname) return;
  if (passive && navigator?.connection?.saveData) return;

  let key = pathname;
  if (pathname.startsWith('/admin') || pathname.startsWith('/login')) key = '/admin';
  else if (pathname.startsWith('/projects/')) key = '/projects/';

  const loader = routeLoaders[key];
  if (!loader || routePrefetchCache.has(key)) return;
  routePrefetchCache.add(key);

  loader().catch(() => {
    routePrefetchCache.delete(key);
  });
}
