import { Navigate, Route, Routes } from 'react-router-dom';
import { useTheme } from './app/theme';
import { Shell } from './app/Shell';
import About from './pages/About';
import Login from './pages/Login';
import Pult from './pages/Pult';
import Dash from './pages/Dash';
import Settings from './pages/Settings';
import MapSettings from './pages/MapSettings';
import DevicesPage from './pages/Devices';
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

/** Роутинг: login, ABOUT, пульт, dash, устройства, settings. */
export default function App() {
  const { theme, toggle } = useTheme();
  return (
    <Routes>
      <Route path="/" element={<HomeRedirect />} />
      <Route path="/login" element={<Login theme={theme} onToggle={toggle} />} />
      <Route path="/about" element={<About theme={theme} onToggle={toggle} />} />
      <Route
        path="/pult"
        element={
          <Shell theme={theme} onToggle={toggle}>
            <Pult />
          </Shell>
        }
      />
      <Route
        path="/dash"
        element={
          <Shell theme={theme} onToggle={toggle}>
            <Dash />
          </Shell>
        }
      />
      <Route
        path="/devices"
        element={
          <Shell theme={theme} onToggle={toggle}>
            <DevicesPage />
          </Shell>
        }
      />
      <Route
        path="/settings"
        element={
          <Shell theme={theme} onToggle={toggle}>
            <Settings />
          </Shell>
        }
      />
      <Route
        path="/settings/map"
        element={
          <Shell theme={theme} onToggle={toggle}>
            <MapSettings />
          </Shell>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
