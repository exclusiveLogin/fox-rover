import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Kitsune from '../Kitsune';
import { ThemeToggle } from '../app/ThemeToggle';
import { fetchSession, login } from '../app/session';
import type { Theme } from '../app/theme';

/** Частичный лендинг + вход. Trusted — одна кнопка, иначе форма. */
export default function Login({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const nav = useNavigate();
  const [trusted, setTrusted] = useState<boolean | null>(null);
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    void fetchSession().then((s) => {
      if (s.authenticated) nav('/pult', { replace: true });
      setTrusted(s.trusted);
    });
  }, [nav]);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setError('');
    const ok = await login(trusted ? {} : { user, password });
    if (!ok) {
      setError('Не удалось войти');
      return;
    }
    nav('/pult');
  };

  return (
    <div className="page page--login">
      <header className="topbar">
        <Link className="brand" to="/login" aria-label="fox-rover">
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
        <nav className="topbar__nav">
          <Link to="/about">О проекте</Link>
          <a href="https://github.com/exclusiveLogin/fox-rover" target="_blank" rel="noreferrer">
            GitHub
          </a>
          <ThemeToggle theme={theme} onToggle={onToggle} />
        </nav>
      </header>

      <main className="hero">
        <div className="hero__copy">
          <div className="hero__eyebrow">ESP32-S3 · Raspberry Pi 3B+ · пульт</div>
          <h1 className="hero__title">
            Войти в пульт<span className="hero__dot">.</span>
          </h1>
          <p className="hero__lead">Голова на Pi, спинной мозг на S3, глаза на CAM. Клиент говорит только с Pi.</p>

          {trusted === null ? (
            <p className="hero__lead">Проверяю доступ…</p>
          ) : trusted ? (
            <div className="hero__actions">
              <button className="btn btn--primary" type="button" onClick={() => void submit()}>
                Войти
              </button>
            </div>
          ) : (
            <form className="login-form" onSubmit={(e) => void submit(e)}>
              <label>
                Логин
                <input value={user} onChange={(e) => setUser(e.target.value)} autoComplete="username" />
              </label>
              <label>
                Пароль
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
              </label>
              <button className="btn btn--primary" type="submit">
                Войти
              </button>
            </form>
          )}
          {error ? <p className="login-error">{error}</p> : null}
        </div>
        <Kitsune />
      </main>

      <footer className="footer">
        <span>fox-rover · 2026</span>
        <span className="footer__note">MIT</span>
      </footer>
    </div>
  );
}
