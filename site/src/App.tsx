import { useEffect, useState } from 'react';
import Kitsune from './Kitsune';
import EspStatus from './EspStatus';

type Theme = 'light' | 'dark';

const STORAGE_KEY = 'fox-rover-theme';

function initialTheme(): Theme {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

const features = [
  {
    tag: 'firmware/esp32s3',
    title: 'Нижний уровень',
    text: 'ESP-IDF на ESP32-S3: моторы, энкодеры, аварийный стоп, телеметрия. Детерминированный контур и OTA.',
  },
  {
    tag: 'robot/pi',
    title: 'Мозг на Pi',
    text: 'Node.js + TypeScript: команды, приём телеметрии, камера и зрение. Один сервис — без лишних слоёв.',
  },
  {
    tag: 'site + docker',
    title: 'Пульт и витрина',
    text: 'Эта страница собирается в статический dist и раздаётся nginx в контейнере. Никакого Node на борту.',
  },
];

const stack = ['ESP32-S3', 'ESP-IDF 5', 'Raspberry Pi 3B+', 'Node.js · TypeScript', 'Docker Compose', 'Tailscale'];

export default function App() {
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(STORAGE_KEY, theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#0b0d10' : '#f5f3ee');
  }, [theme]);

  const toggle = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'));

  return (
    <div className="page">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="fox-rover">
          <span className="brand__mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M3 20v-6l4-2 3 2h4l3-2 4 2v6" strokeLinejoin="round" />
              <circle cx="8.5" cy="18" r="1.4" />
              <circle cx="15.5" cy="18" r="1.4" />
              <path d="M9 9 7 4l4 3h2l4-3-2 5" strokeLinejoin="round" />
            </svg>
          </span>
          <span className="brand__name">fox-rover</span>
        </a>

        <nav className="topbar__nav">
          <a href="#stack">Стек</a>
          <a href="#roadmap">План</a>
          <a href="https://github.com/exclusiveLogin/fox-rover" target="_blank" rel="noreferrer">
            GitHub
          </a>
          <button
            type="button"
            className="theme-toggle"
            onClick={toggle}
            aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
            title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          >
            {theme === 'dark' ? (
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19" strokeLinecap="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a7 7 0 1 0 10.5 10.5Z" strokeLinejoin="round" />
              </svg>
            )}
          </button>
        </nav>
      </header>

      <main id="top">
        <section className="hero">
          <div className="hero__copy">
            <div className="hero__eyebrow">ESP32-S3 · Raspberry Pi 3B+ · монорепа</div>
            <h1 className="hero__title">
              Ровер, который<br />
              знает своё место<span className="hero__dot">.</span>
            </h1>
            <p className="hero__lead">
              Софт собран в одном репозитории: прошивка нижнего уровня, сервис на Pi, пульт и телеметрия.
              Сайт — заглушка, пока идёт проектирование.
            </p>
            <div className="hero__actions">
              <a className="btn btn--primary" href="https://github.com/exclusiveLogin/fox-rover" target="_blank" rel="noreferrer">
                Открыть репозиторий
              </a>
              <a className="btn" href="#stack">
                Что внутри
              </a>
            </div>
          </div>

          <Kitsune />

          <EspStatus />

          <dl className="stats">
            <div className="stats__item">
              <dt>Уровней</dt>
              <dd>2</dd>
            </div>
            <div className="stats__item">
              <dt>Ядро нижнего</dt>
              <dd>ESP-IDF</dd>
            </div>
            <div className="stats__item">
              <dt>Ядро верхнего</dt>
              <dd>Node 20+</dd>
            </div>
            <div className="stats__item">
              <dt>Статус</dt>
              <dd>проектирование</dd>
            </div>
          </dl>
        </section>

        <section className="features" id="roadmap">
          {features.map((f) => (
            <article className="card" key={f.tag}>
              <span className="card__tag">{f.tag}</span>
              <h2 className="card__title">{f.title}</h2>
              <p className="card__text">{f.text}</p>
            </article>
          ))}
        </section>

        <section className="stack" id="stack">
          <h2 className="stack__title">Стек</h2>
          <ul className="chips">
            {stack.map((s) => (
              <li className="chip" key={s}>
                {s}
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="footer">
        <span>fox-rover · 2026</span>
        <span className="footer__note">заглушка · MIT</span>
      </footer>
    </div>
  );
}
