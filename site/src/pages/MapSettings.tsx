import { useMemo, useState } from 'react';
import { BindListen, type ListenKind } from '../features/input/BindListen';
import {
  ACTION_IDS,
  ACTION_LABEL,
  AXIS_IDS,
  formatKey,
  formatKeyList,
  formatPad,
  loadMap,
  resetBind,
  resetSlot,
  saveMap,
  type ActionBind,
  type ActionId,
  type InputMap,
} from '../features/input/inputMap';

type ListenTarget = {
  id: ActionId;
  slot: 'key' | 'key-pos' | 'key-neg' | 'pad';
};

function listenKind(id: ActionId, slot: ListenTarget['slot']): ListenKind {
  if (slot === 'pad') return AXIS_IDS.includes(id) ? 'pad-axis' : 'any-button';
  return 'key';
}

/** Назначения F: клик по полю, ждём клавишу или пад, сброс слота. */
export default function MapSettings() {
  const [map, setMap] = useState<InputMap>(() => loadMap());
  const [saved, setSaved] = useState<InputMap>(() => loadMap());
  const [listen, setListen] = useState<ListenTarget | null>(null);
  const dirty = useMemo(() => JSON.stringify(map) !== JSON.stringify(saved), [map, saved]);

  const patch = (id: ActionId, next: Partial<ActionBind>, persist = false) => {
    setMap((cur) => {
      const merged = { ...cur, [id]: { ...cur[id], ...next } };
      if (persist) {
        saveMap(merged);
        setSaved(merged);
      }
      return merged;
    });
  };

  const save = () => {
    saveMap(map);
    setSaved(map);
    setListen(null);
  };

  const captureKey = (code: string) => {
    if (!listen) return;
    const cur = map[listen.id];
    if (listen.slot === 'key') patch(listen.id, { key: code }, true);
    if (listen.slot === 'key-pos') {
      patch(listen.id, { keys: { pos: [code], neg: cur.keys?.neg ?? [] } }, true);
    }
    if (listen.slot === 'key-neg') {
      patch(listen.id, { keys: { pos: cur.keys?.pos ?? [], neg: [code] } }, true);
    }
    setListen(null);
  };

  const capturePadButton = (index: number) => {
    if (!listen || listen.slot !== 'pad') return;
    patch(listen.id, { pad: { kind: 'button', index } }, true);
    setListen(null);
  };

  const capturePadAxis = (index: number, invert: boolean) => {
    if (!listen || listen.slot !== 'pad') return;
    patch(listen.id, { pad: { kind: 'axis', index, invert } }, true);
    setListen(null);
  };

  return (
    <main className="settings map">
      <h1 className="hero__title">Назначения</h1>
      <p className="hero__lead">
        Клик по полю — жду клавишу или пад. Escape отменяет. Сброс у поля возвращает заводской слот.
        Стик: ось пада или пара клавиш, нажал = 100%, отпустил = 0.
      </p>
      {dirty ? (
        <button type="button" className="btn btn--primary" onClick={save}>
          Сохранить
        </button>
      ) : null}
      {listen ? (
        <p className="map__wait" role="status">
          Жду ввод для «{ACTION_LABEL[listen.id]}»…
        </p>
      ) : null}
      <BindListen
        active={Boolean(listen)}
        kind={listen ? listenKind(listen.id, listen.slot) : 'key'}
        onKey={captureKey}
        onPadButton={capturePadButton}
        onPadAxis={capturePadAxis}
        onCancel={() => setListen(null)}
      />
      <table className="map__table">
        <thead>
          <tr>
            <th>действие</th>
            <th>UI</th>
            <th>скрыть</th>
            <th>пад</th>
            <th>клавиша</th>
            <th>сброс</th>
          </tr>
        </thead>
        <tbody>
          {ACTION_IDS.map((id) => {
            const axis = AXIS_IDS.includes(id);
            return (
              <tr key={id}>
                <td>{ACTION_LABEL[id]}</td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`${ACTION_LABEL[id]} UI`}
                    checked={map[id].ui}
                    onChange={(e) => patch(id, { ui: e.target.checked })}
                  />
                </td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`скрыть ${ACTION_LABEL[id]}`}
                    checked={map[id].hide_ui}
                    onChange={(e) => patch(id, { hide_ui: e.target.checked })}
                  />
                </td>
                <td>
                  <div className="map__slot">
                    <button
                      type="button"
                      className={`btn map__bind${listen?.id === id && listen.slot === 'pad' ? ' map__bind--wait' : ''}`}
                      aria-label={`${ACTION_LABEL[id]} pad`}
                      onClick={() => setListen({ id, slot: 'pad' })}
                    >
                      {listen?.id === id && listen.slot === 'pad' ? 'жду…' : formatPad(map[id].pad)}
                    </button>
                    <button
                      type="button"
                      className="btn map__reset"
                      aria-label={`сброс ${ACTION_LABEL[id]} pad`}
                      onClick={() => patch(id, resetSlot(id, 'pad', map[id]), true)}
                    >
                      сброс
                    </button>
                  </div>
                </td>
                <td>
                  {axis ? (
                    <div className="map__pair">
                      <div className="map__slot">
                        <button
                          type="button"
                          className={`btn map__bind${listen?.id === id && listen.slot === 'key-pos' ? ' map__bind--wait' : ''}`}
                          aria-label={`${ACTION_LABEL[id]} key +`}
                          onClick={() => setListen({ id, slot: 'key-pos' })}
                        >
                          + {listen?.id === id && listen.slot === 'key-pos' ? 'жду…' : formatKeyList(map[id].keys?.pos)}
                        </button>
                        <button
                          type="button"
                          className="btn map__reset"
                          aria-label={`сброс ${ACTION_LABEL[id]} key +`}
                          onClick={() => patch(id, resetSlot(id, 'key-pos', map[id]), true)}
                        >
                          сброс
                        </button>
                      </div>
                      <div className="map__slot">
                        <button
                          type="button"
                          className={`btn map__bind${listen?.id === id && listen.slot === 'key-neg' ? ' map__bind--wait' : ''}`}
                          aria-label={`${ACTION_LABEL[id]} key −`}
                          onClick={() => setListen({ id, slot: 'key-neg' })}
                        >
                          − {listen?.id === id && listen.slot === 'key-neg' ? 'жду…' : formatKeyList(map[id].keys?.neg)}
                        </button>
                        <button
                          type="button"
                          className="btn map__reset"
                          aria-label={`сброс ${ACTION_LABEL[id]} key −`}
                          onClick={() => patch(id, resetSlot(id, 'key-neg', map[id]), true)}
                        >
                          сброс
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="map__slot">
                      <button
                        type="button"
                        className={`btn map__bind${listen?.id === id && listen.slot === 'key' ? ' map__bind--wait' : ''}`}
                        aria-label={`${ACTION_LABEL[id]} key`}
                        onClick={() => setListen({ id, slot: 'key' })}
                      >
                        {listen?.id === id && listen.slot === 'key' ? 'жду…' : formatKey(map[id].key)}
                      </button>
                      <button
                        type="button"
                        className="btn map__reset"
                        aria-label={`сброс ${ACTION_LABEL[id]} key`}
                        onClick={() => patch(id, resetSlot(id, 'key', map[id]), true)}
                      >
                        сброс
                      </button>
                    </div>
                  )}
                </td>
                <td>
                  <button
                    type="button"
                    className="btn"
                    aria-label={`сброс ${ACTION_LABEL[id]}`}
                    onClick={() => patch(id, resetBind(id), true)}
                  >
                    сброс
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </main>
  );
}
