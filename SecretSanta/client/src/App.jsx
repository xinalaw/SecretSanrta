import { Link, Route, Routes } from 'react-router-dom';
import Home from './pages/Home.jsx';
import Join from './pages/Join.jsx';
import Admin from './pages/Admin.jsx';
import Participant from './pages/Participant.jsx';
import NotFound from './pages/NotFound.jsx';

export default function App() {
  return (
    <>
      <header className="topbar">
        <Link to="/" className="logo">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <rect x="8" y="24" width="48" height="34" rx="4" />
            <rect x="4" y="16" width="56" height="12" rx="3" />
            <rect x="28" y="16" width="8" height="42" className="ribbon" />
          </svg>
          Тайный Санта
        </Link>
      </header>
      <main className="page">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/g/:groupId" element={<Join />} />
          <Route path="/admin/:adminToken" element={<Admin />} />
          <Route path="/p/:token" element={<Participant />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <footer className="footer">Учебный проект на React, Node.js, PostgreSQL и Socket.IO</footer>
    </>
  );
}
