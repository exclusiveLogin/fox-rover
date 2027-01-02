import { takeControl, useControl } from './control';

/** Чип режима управления в шапке: Control mode / Наблюдение / Перехвачено. */
export function ControlChip() {
  const c = useControl();
  if (!c.loaded) return null;

  const mine = c.mode === 'control';
  const canTake = !mine && c.canTake;
  const cls = mine ? 'ctl--ok' : canTake ? 'ctl--warn' : 'ctl--view';
  const label = mine
    ? c.users > 1
      ? `Control mode · ${c.users}`
      : 'Control mode'
    : canTake
      ? 'Наблюдение'
      : `Перехвачено: ${c.ownerRank ?? 'admin'}`;

  const title = mine
    ? `Управление у тебя (ранг ${c.rank ?? '—'}), пользователей ${c.users}`
    : canTake
      ? 'Управление у другого пользователя того же ранга — можно перехватить'
      : 'Управление у пользователя с более высоким рангом (admin) — только просмотр';

  return (
    <span className={`ctl ${cls}`} title={title} data-ctl={c.mode}>
      <i className="ctl__dot" aria-hidden="true" />
      <span className="ctl__label">{label}</span>
      {canTake ? (
        <button type="button" className="ctl__take" onClick={() => void takeControl()}>
          Перехватить
        </button>
      ) : null}
    </span>
  );
}
