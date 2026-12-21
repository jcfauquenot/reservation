import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom';
import Booking from './pages/Booking.jsx';
import Cancel from './pages/Cancel.jsx';
import Admin from './pages/Admin.jsx';
import './index.css';

const ApiDocs = import.meta.env.DEV ? lazy(() => import('./pages/ApiDocs.jsx')) : null;

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <header className="top">
        <Link to="/" className="brand">Rendez-vous</Link>
        <nav className="top-links" aria-label="Navigation principale">
          {import.meta.env.DEV && <Link to="/api-docs" className="muted">Documentation API</Link>}
          <Link to="/admin" className="muted">Espace admin</Link>
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Booking />} />
          <Route path="/annuler/:token" element={<Cancel />} />
          <Route path="/admin" element={<Admin />} />
          {import.meta.env.DEV && (
            <Route
              path="/api-docs"
              element={<Suspense fallback={<p className="panel">Chargement de la documentation…</p>}><ApiDocs /></Suspense>}
            />
          )}
        </Routes>
      </main>
    </BrowserRouter>
  </React.StrictMode>
);
