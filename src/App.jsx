import React, { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { supabase } from './lib/supabase.js';
import { Navbar } from './components/Navbar.jsx';
import { ToastList } from './components/Toast.jsx';
import { LandingPage } from './pages/LandingPage.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { DashboardPage } from './pages/DashboardPage.jsx';
import { ActivityPage } from './pages/ActivityPage.jsx';
import { ProfilePage } from './pages/ProfilePage.jsx';

function parseLocation() {
  const path = window.location.pathname || '/';
  const params = new URLSearchParams(window.location.search);
  return { path, params };
}

export function App() {
  const [route, setRoute] = useState(parseLocation);
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigate = useCallback((to) => {
    window.history.pushState({}, '', to);
    setRoute(parseLocation());
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parseLocation());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    api
      .getMe()
      .then((data) => {
        setUser(data.user || null);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setAuthChecked(true);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        setUser(null);
      } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        api
          .getMe()
          .then((data) => setUser(data.user || null))
          .catch(() => {});
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // Ignore logout network error
    }
    setUser(null);
    addToast('Logged out.');
    navigate('/');
  }

  function handleAuthSuccess(loggedInUser) {
    setUser(loggedInUser);
    addToast(`Welcome, ${loggedInUser.username}!`, 'success');
    navigate('/home');
  }

  const { path, params } = route;

  // Protected route handling
  const protectedPaths = ['/home', '/dashboard', '/activity', '/profile'];
  const isProtected = protectedPaths.includes(path);

  let content = null;
  if (!authChecked) {
    content = (
      <div className="container">
        <div className="empty-state">Loading Nexus...</div>
      </div>
    );
  } else if (isProtected && !user) {
    content = <AuthPage mode="login" onAuthSuccess={handleAuthSuccess} onNavigate={navigate} />;
  } else if (path === '/' || path === '') {
    content = <LandingPage user={user} onNavigate={navigate} />;
  } else if (path === '/login') {
    content = user ? (
      <HomePage user={user} onNavigate={navigate} />
    ) : (
      <AuthPage mode="login" onAuthSuccess={handleAuthSuccess} onNavigate={navigate} />
    );
  } else if (path === '/register') {
    content = user ? (
      <HomePage user={user} onNavigate={navigate} />
    ) : (
      <AuthPage mode="register" onAuthSuccess={handleAuthSuccess} onNavigate={navigate} />
    );
  } else if (path === '/home') {
    content = <HomePage user={user} onNavigate={navigate} />;
  } else if (path === '/dashboard') {
    const tabParam = params.get('tab') === 'resources' ? 'resources' : 'needs';
    const composeParam = params.get('compose');
    content = (
      <DashboardPage
        initialTab={tabParam}
        initialCompose={composeParam}
        onToast={addToast}
      />
    );
  } else if (path === '/activity') {
    content = <ActivityPage currentUser={user} onToast={addToast} />;
  } else if (path === '/profile') {
    content = (
      <ProfilePage
        user={user}
        onUserUpdated={(u) => setUser(u)}
        onToast={addToast}
      />
    );
  } else {
    content = <LandingPage user={user} onNavigate={navigate} />;
  }

  return (
    <div className="app-shell">
      <Navbar
        user={user}
        currentPath={path}
        onNavigate={navigate}
        onLogout={handleLogout}
      />
      <ToastList toasts={toasts} onDismiss={dismissToast} />
      <main style={{ flex: 1 }}>{content}</main>
    </div>
  );
}
