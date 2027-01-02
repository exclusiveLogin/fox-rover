/** Заглушка маршрута до слайса 09. */
export default function WorkStub({ title }: { title: string }) {
  return (
    <main className="hero">
      <div className="hero__copy">
        <h1 className="hero__title">{title}</h1>
        <p className="hero__lead">Экран появится в слайсе 09.</p>
      </div>
    </main>
  );
}
