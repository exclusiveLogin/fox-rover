import { useMemo, useState } from 'react';
import {
  ACTION_IDS,
  ACTION_LABEL,
  loadMap,
  saveMap,
  type ActionBind,
  type ActionId,
  type InputMap,
} from '../features/input/inputMap';

/** Назначения F: UI, hide, pad, клавиша. Карта в localStorage. */
export default function MapSettings() {
  const [map, setMap] = useState<InputMap>(() => loadMap());
  const [saved, setSaved] = useState<InputMap>(() => loadMap());
  const dirty = useMemo(() => JSON.stringify(map) !== JSON.stringify(saved), [map, saved]);

  const patch = (id: ActionId, next: Partial<ActionBind>) => {
    setMap((cur) => ({ ...cur, [id]: { ...cur[id], ...next } }));
  };

  const save = () => {
    saveMap(map);
    setSaved(map);
  };

  return (
    <main className="settings map">
      <h1 className="hero__title">Назначения</h1>
      <p className="hero__lead">Дубль UI и пада разрешён. Скрытый контроль возвращается здесь.</p>
      {dirty ? (
        <button type="button" className="btn btn--primary" onClick={save}>
          Сохранить
        </button>
      ) : null}
      <table className="map__table">
        <thead>
          <tr>
            <th>действие</th>
            <th>UI</th>
            <th>скрыть</th>
            <th>пад</th>
            <th>клавиша</th>
          </tr>
        </thead>
        <tbody>
          {ACTION_IDS.map((id) => (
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
                <input
                  aria-label={`${ACTION_LABEL[id]} pad`}
                  value={map[id].pad ? `${map[id].pad?.kind}:${map[id].pad?.index}` : ''}
                  onChange={(e) => {
                    const [kind, idx] = e.target.value.split(':');
                    if (kind === 'axis' || kind === 'button' || kind === 'hat') {
                      patch(id, { pad: { kind, index: Number(idx) || 0 } });
                    } else {
                      patch(id, { pad: undefined });
                    }
                  }}
                />
              </td>
              <td>
                <input
                  aria-label={`${ACTION_LABEL[id]} key`}
                  value={map[id].key ?? ''}
                  onChange={(e) => patch(id, { key: e.target.value || undefined })}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
