import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export const DEFAULT_PATH = '/dashboard';
export const KNOWN_PATHS = [
  '/dashboard',
  '/query',
  '/data-sources',
  '/schema',
  '/history',
  '/saved',
  '/security',
  '/settings',
];

function resolvePath(pathname) {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  return KNOWN_PATHS.includes(clean) ? clean : null;
}

const RouterContext = createContext({ path: DEFAULT_PATH, navigate: () => {} });

/** Tiny history-API router: real URLs, Back/Forward support, unknown URLs fall back to the dashboard. */
export function RouterProvider({ children }) {
  const [path, setPath] = useState(() => resolvePath(window.location.pathname) ?? DEFAULT_PATH);

  useEffect(() => {
    if (resolvePath(window.location.pathname) === null) {
      window.history.replaceState(null, '', DEFAULT_PATH);
    }
    const onPop = () => setPath(resolvePath(window.location.pathname) ?? DEFAULT_PATH);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to, options = {}) => {
    const target = resolvePath(to) ?? DEFAULT_PATH;
    if (window.location.pathname !== target) {
      window.history[options.replace ? 'replaceState' : 'pushState'](null, '', target);
    }
    setPath(target);
    window.scrollTo(0, 0);
  }, []);

  const value = useMemo(() => ({ path, navigate }), [path, navigate]);
  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter() {
  return useContext(RouterContext);
}

/** Anchor that navigates without a page reload (modified clicks still open a new tab). */
export function Link({ to, onClick, children, ...rest }) {
  const { navigate } = useRouter();
  const handleClick = (event) => {
    if (onClick) onClick(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      rest.target === '_blank'
    ) {
      return;
    }
    event.preventDefault();
    navigate(to);
  };
  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
