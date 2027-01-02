import { Navigate, Route, Routes } from 'react-router-dom';
import { useTheme } from './app/theme';
import About from './pages/About';
import Login from './pages/Login';
import PultStub from './pages/PultStub';
import { useEffect, useState } from 'react';
import { fetchSession } from './app/session';

function HomeRedirect() {
  const [to, setTo] = useState<string | null>(null);
  useEffect(() => {
    void fetchSession().then((s) => setTo(s.authenticated ? '/pult' : '/login'));
  }, []);
  if (!to) return null;
  return <Navigate to={to} replace />;
}

/** Роутинг слайса 07: login, ABOUT, редирект /. */
export default function App() {
  const { theme, toggle } = useTheme();
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<Login theme={theme} onToggle={toggle} />} />
      <Route path="/about" element={<About theme={theme} onToggle={toggle} />} />
      <Route path="/pult" element={<PultStub />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
