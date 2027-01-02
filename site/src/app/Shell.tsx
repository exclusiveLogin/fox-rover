import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { fetchSession } from './session';
import { ThemeToggle } from './ThemeToggle';
import type { Theme } from './theme';
import { OtaChip } from '../features/ota/OtaChip';
import { PiKeepalive } from './PiKeepalive';
import { ControlChip } from './ControlChip';

/** Рабочая шапка пульта. Без сессии — на login. */
export function Shell({
  theme,
  onToggle,
  children,
}: {
  theme: Theme;
  onToggle: () => void;
  children: ReactNode;
}) {
  const nav = useNavigate();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void fetchSession().then((s) => {
      if (!s.authenticated) nav('/login', { replace: true });
      else setReady(true);
    });
  }, [nav]);

  if (!ready) return null;

  return (
    <div className="page page--work">
      <header className="topbar">
        <Link className="brand" to="/pult" aria-label="fox-rover">
          <span className="brand__mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M3 20v-6l4-2 3 2h4l3-2 4 2v6" strokeLinejoin="round" />
              <circle cx="8.5" cy="18" r="1.4" />
              <circle cx="15.5" cy="18" r="1.4" />
              <path d="M9 9 7 4l4 3h2l4-3-2 5" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="brand__name">fox-rover</span>
        </Link>
        <nav className="topbar__nav topbar__nav--work">
          <NavLink to="/pult">Пульт</NavLink>
          <NavLink to="/dash">Дашборд</NavLink>
          <NavLink to="/devices">Устройства</NavLink>
          <NavLink to="/settings">Настройки</NavLink>
          <NavLink to="/settings/map">Назначения</NavLink>
          <NavLink to="/about">О проекте</NavLink>
          <ControlChip />
          <OtaChip />
          <PiKeepalive />
          <ThemeToggle theme={theme} onToggle={onToggle} />
        </nav>
      </header>
      {children}
    </div>
  );
}
