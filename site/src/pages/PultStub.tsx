import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fetchSession } from '../app/session';

/** Заглушка /pult до слайса 08. Без сессии — на login. */
export default function PultStub() {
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
    <div className="page">
      <main className="hero">
        <div className="hero__copy">
          <h1 className="hero__title">Пульт</h1>
          <p className="hero__lead">Сессия есть. Органы пульта — слайс 08.</p>
          <Link to="/about">О проекте</Link>
        </div>
      </main>
    </div>
  );
}
