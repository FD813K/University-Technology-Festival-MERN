import { Outlet } from 'react-router-dom';
import Navbar from './Navbar';

export default function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="site-main">
        <Outlet />
      </main>
      <footer className="site-footer">
        <div className="footer-inner">
          <strong>University Technology Festival</strong>
          <span>All times are Pakistan time (Asia/Karachi), to one-minute precision.</span>
        </div>
      </footer>
    </div>
  );
}
