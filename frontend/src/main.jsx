import React, { lazy, Suspense, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link, useLocation } from 'react-router-dom';
import Booking from './pages/Booking.jsx';
import Cancel from './pages/Cancel.jsx';
import Admin from './pages/Admin.jsx';
import { api } from './api.js';
import './index.css';
import 'preline';

const ApiDocs = import.meta.env.DEV ? lazy(() => import('./pages/ApiDocs.jsx')) : null;

function App() {
  const [adminEmail, setAdminEmail] = useState(undefined);
  const location = useLocation();
  const isAdmin = location.pathname.replace(/\/+$/, '') === '/admin';

  useEffect(() => {
    if (!isAdmin) return;
    api('/auth/me').then((r) => setAdminEmail(r.email)).catch(() => setAdminEmail(null));
  }, [isAdmin]);

  return (
    <>
      <header className={`top${isAdmin ? ' admin-top' : ''}`}>
        <Link to="/" className="brand">Rendez-vous</Link>
        <nav className={`top-links${isAdmin ? ' admin-top-links' : ''}`} aria-label="Navigation principale">
          {import.meta.env.DEV && <Link to="/api-docs" className="muted">Documentation API</Link>}
          {isAdmin && adminEmail ? (
            <>
              <span className="admin-email">{adminEmail}</span>
              <button
                type="button"
                onClick={async () => {
                  await api('/auth/logout', { method: 'POST' });
                  setAdminEmail(null);
                }}
                className="admin-logout"
              >
                Se déconnecter
              </button>
            </>
          ) : !isAdmin && <Link to="/admin" className="muted">Espace admin</Link>}
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Booking />} />
          <Route path="/annuler/:token" element={<Cancel />} />
          <Route path="/admin" element={<Admin me={adminEmail} setMe={setAdminEmail} />} />
          {import.meta.env.DEV && (
            <Route
              path="/api-docs"
              element={<Suspense fallback={<p className="panel">Chargement de la documentation…</p>}><ApiDocs /></Suspense>}
            />
          )}
        </Routes>
      </main>
    </>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
