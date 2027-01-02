import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Kitsune from '../Kitsune';
import { ThemeToggle } from '../app/ThemeToggle';
import { fetchSession } from '../app/session';
import type { Theme } from '../app/theme';

const features = [
  {
    tag: 'firmware/esp32s3',
    title: 'Спинной мозг',
    text: 'ESP-IDF на ESP32-S3: гусеницы, link guard, UDP и OTA. PWM на плату, без веб-пульта.',
  },
  {
    tag: 'robot/pi',
    title: 'Голова на Pi',
    text: 'Node.js + TypeScript: микшер, WS, сессия, позже сервы и лидары. Клиент ходит только сюда.',
  },
  {
    tag: 'site + docker',
    title: 'Пульт в браузере',
    text: 'Статический dist за nginx. Login и ABOUT открыты, команды — после входа.',
  },
];

const stack = ['ESP32-S3', 'ESP-IDF 5', 'Raspberry Pi 3B+', 'Node.js · TypeScript', 'Docker Compose', 'Tailscale'];

/** Публичная ABOUT: полный кадр kitsune, проект, создатель. */
export default function About({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    void fetchSession().then((s) => setAuthed(s.authenticated));
  }, []);

  return (
    <div className="page page--about">
      <header className="topbar">
        <Link className="brand" to="/about" aria-label="fox-rover">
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
          <Link to={authed ? '/pult' : '/login'}>{authed ? 'Пульт' : 'Войти'}</Link>
          <a href="https://github.com/exclusiveLogin/fox-rover" target="_blank" rel="noreferrer">
            GitHub
          </a>
          <ThemeToggle theme={theme} onToggle={onToggle} />
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="hero__copy">
            <div className="hero__eyebrow">три узла · один пульт</div>
            <h1 className="hero__title">
              fox-rover<span className="hero__dot">.</span>
            </h1>
            <p className="hero__lead">
              Pi — голова, ESP32-S3 — спинной мозг, ESP-CAM — глаза. Пульт в браузере, без прямого хода на платы.
            </p>
            <div className="hero__actions">
              <a
                className="btn btn--primary"
                href="https://github.com/exclusiveLogin/fox-rover"
                target="_blank"
                rel="noreferrer"
              >
                Открыть репозиторий
              </a>
              <a className="btn" href="#stack">
                Что внутри
              </a>
            </div>
          </div>
          <Kitsune />
          <dl className="stats">
            <div className="stats__item">
              <dt>Узлов</dt>
              <dd>3</dd>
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
              <dd>пульт</dd>
            </div>
          </dl>
        </section>

        <section className="features">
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

        <section className="about-author">
          <h2 className="stack__title">Создатель</h2>
          <p className="hero__lead">
            Репозиторий{' '}
            <a href="https://github.com/exclusiveLogin/fox-rover" target="_blank" rel="noreferrer">
              exclusiveLogin/fox-rover
            </a>
            . Автор ведёт схему, прошивку и пульт. Живой абзац «кто и зачем» можно заменить вашим текстом.
          </p>
        </section>
      </main>

      <footer className="footer">
        <span>fox-rover · 2026</span>
        <span className="footer__note">MIT</span>
      </footer>
    </div>
  );
}
