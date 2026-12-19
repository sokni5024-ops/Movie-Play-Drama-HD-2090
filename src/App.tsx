import { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { getInitialTheme, persistTheme } from './lib/deviceVip';
import { AdminPage } from './pages/AdminPage';
import { ChannelPage } from './pages/ChannelPage';

function isAdminLocation(): boolean {
  const path = window.location.pathname.replace(/\/+$/, '');
  const hash = window.location.hash.replace(/^#/, '').replace(/\/+$/, '');
  return path === '/admin' || hash === '/admin';
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => getInitialTheme());
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => isAdminLocation());

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    persistTheme(theme);
  }, [theme]);

  useEffect(() => {
    const syncRoute = () => setIsAdminRoute(isAdminLocation());
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        window.history.pushState({}, '', '/admin');
        setIsAdminRoute(true);
      }
    };
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const openAdmin = () => {
    window.history.pushState({}, '', '/admin');
    setIsAdminRoute(true);
  };

  const exitAdmin = () => {
    window.history.pushState({}, '', '/');
    setIsAdminRoute(false);
  };

  return (
    <ErrorBoundary>
      {isAdminRoute ? (
        <AdminPage theme={theme} onToggleTheme={toggleTheme} onExitAdmin={exitAdmin} />
      ) : (
        <ChannelPage theme={theme} onToggleTheme={toggleTheme} onOpenAdmin={openAdmin} />
      )}
    </ErrorBoundary>
  );
}
