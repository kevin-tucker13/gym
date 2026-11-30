import { useEffect, useState } from 'react';

/**
 * Minimal hash router. Hash URLs (#/workout) work on GitHub Pages without
 * server rewrites and survive refreshes on any sub-path.
 */
export type Route = 'dashboard' | 'workout' | 'calendar' | 'physio' | 'progress' | 'nutrition' | 'settings';

export const ROUTES: Route[] = ['dashboard', 'workout', 'calendar', 'physio', 'progress', 'nutrition', 'settings'];

export interface Location {
  route: Route;
  params: URLSearchParams;
}

function parse(hash: string): Location {
  const h = hash.replace(/^#\/?/, '');
  const [path, query = ''] = h.split('?');
  const route = (ROUTES as string[]).includes(path) ? (path as Route) : 'dashboard';
  return { route, params: new URLSearchParams(query) };
}

export function href(route: Route, params?: Record<string, string>): string {
  const q = params ? `?${new URLSearchParams(params).toString()}` : '';
  return `#/${route === 'dashboard' ? '' : route}${q}`;
}

export function navigate(route: Route, params?: Record<string, string>) {
  const next = href(route, params);
  if (window.location.hash !== next) window.location.hash = next;
  window.scrollTo({ top: 0 });
}

export function useLocation(): Location {
  const [loc, setLoc] = useState(() => parse(window.location.hash));
  useEffect(() => {
    const on = () => setLoc(parse(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return loc;
}
