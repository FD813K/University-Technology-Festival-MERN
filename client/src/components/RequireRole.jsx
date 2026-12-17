import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * Route guard. Backend authorization remains the real enforcement; this only
 * keeps the UI honest so restricted views are never rendered for wrong roles.
 */
export default function RequireRole({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="py-20 text-center text-sm text-zinc-400">Loading…</div>
    );
  }
  if (!user) {
    return <Navigate to="/signin" state={{ from: location.pathname }} replace />;
  }
  if (!roles.includes(user.role)) {
    return (
      <div className="card mx-auto mt-10 max-w-lg text-center">
        <h1 className="font-display text-xl font-bold">Access denied</h1>
        <p className="mt-2 text-sm text-zinc-400">
          This view requires the {roles.join(' or ')} role. Your current role is{' '}
          <span className="font-semibold text-amber-400">{user.role}</span>.
        </p>
      </div>
    );
  }
  return children;
}
