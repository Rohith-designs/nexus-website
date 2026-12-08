import React from 'react';
import { Home, LayoutGrid, ClipboardList, User, LogOut } from 'lucide-react';

export function Navbar({ user, currentPath, onNavigate, onLogout }) {
  const navItems = [
    { path: '/home', label: 'Home', icon: Home },
    { path: '/dashboard', label: 'Dashboard', icon: LayoutGrid },
    { path: '/activity', label: 'My Activity', icon: ClipboardList },
    { path: '/profile', label: 'Profile', icon: User },
  ];

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <button
            type="button"
            className="brand"
            onClick={() => onNavigate(user ? '/home' : '/')}
          >
            <span className="brand-mark">N</span>
            <span>Nexus</span>
          </button>

          {user ? (
            <nav className="desktop-nav" aria-label="Primary navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = currentPath === item.path;
                return (
                  <button
                    key={item.path}
                    type="button"
                    className={`nav-link ${active ? 'active' : ''}`}
                    onClick={() => onNavigate(item.path)}
                  >
                    <Icon size={17} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className="nav-link logout"
                onClick={onLogout}
              >
                <LogOut size={17} />
                <span>Logout</span>
              </button>
            </nav>
          ) : (
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onNavigate('/login')}
              >
                Login
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onNavigate('/register')}
              >
                Register
              </button>
            </div>
          )}
        </div>
      </header>

      {user && (
        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = currentPath === item.path;
            return (
              <button
                key={item.path}
                type="button"
                className={`mobile-nav-btn ${active ? 'active' : ''}`}
                onClick={() => onNavigate(item.path)}
              >
                <Icon size={20} />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            className="mobile-nav-btn"
            style={{ color: 'var(--danger)' }}
            onClick={onLogout}
          >
            <LogOut size={20} />
            <span>Logout</span>
          </button>
        </nav>
      )}
    </>
  );
}
