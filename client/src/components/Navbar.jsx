import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import logoUrl from '../university-technology-festival-logo.png';

const linkClass = ({ isActive }) => (isActive ? 'is-active' : '');

function roleLinks(user) {
  if (!user) return [];
  switch (user.role) {
    case 'participant':
      return [
        { to: '/dashboard', label: 'Participant Dashboard' },
        { to: '/profile', label: 'My Profile' },
        { to: '/teams', label: 'My Teams' },
        { to: '/notifications', label: 'Notifications' },
        { to: '/statements', label: 'Statements' },
      ];
    case 'organizer':
      return [
        { to: '/organizer', label: 'Organizer Dashboard' },
        { to: '/organizer/events', label: 'Manage Events' },
        { to: '/organizer/program', label: 'Program' },
      ];
    case 'admin':
      return [
        { to: '/admin', label: 'Admin Dashboard' },
        { to: '/admin/users', label: 'Users' },
        { to: '/admin/task3', label: 'Festival Operations' },
      ];
    case 'judge':
      return [{ to: '/judge', label: 'Judge Dashboard' }];
    default:
      return [];
  }
}

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const links = [
    { to: '/', label: 'Home' },
    { to: '/events', label: 'Events' },
    ...roleLinks(user),
  ];

  const handleSignOut = async () => {
    await logout();
    setOpen(false);
    navigate('/');
  };

  return (
    <header className="site-header">
      <div className="nav-inner">
        <Link to="/" className="brandmark">
          <img className="brandmark-logo" src={logoUrl} alt="University Technology Festival" />
        </Link>

        <nav className="site-links" aria-label="Main">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} className={linkClass}>
              {l.label}
            </NavLink>
          ))}
        </nav>

        <div className="user-actions">
          {user ? (
            <>
              <span className="user-ident" title={user.email}>
                {user.name}
                <span className="ml-2 text-amber-400">
                  {user.role}
                </span>
              </span>
              <button type="button" className="btn btn-secondary" onClick={handleSignOut}>
                Sign Out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/signin" className={linkClass}>
                Sign In
              </NavLink>
              <NavLink to="/register" className="btn btn-primary">
                Register
              </NavLink>
            </>
          )}
        </div>

        <button
          type="button"
          className="btn btn-secondary mobile-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            {open ? (
              <path d="M6 6l12 12M18 6L6 18" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" />
            )}
          </svg>
        </button>
      </div>

      {open && (
        <nav className="mobile-links" aria-label="Mobile">
          <div className="site-links">
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={linkClass}
                onClick={() => setOpen(false)}
              >
                {l.label}
              </NavLink>
            ))}
            {user ? (
              <>
                <div className="user-ident mt-2 text-sm">
                  Signed in as {user.name} ({user.role})
                </div>
                <button
                  type="button"
                  className="btn btn-secondary mt-2"
                  onClick={handleSignOut}
                >
                  Sign Out
                </button>
              </>
            ) : (
              <div className="user-actions mt-2">
                <NavLink to="/signin" className="btn btn-secondary flex-1" onClick={() => setOpen(false)}>
                  Sign In
                </NavLink>
                <NavLink to="/register" className="btn btn-primary flex-1" onClick={() => setOpen(false)}>
                  Register
                </NavLink>
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
