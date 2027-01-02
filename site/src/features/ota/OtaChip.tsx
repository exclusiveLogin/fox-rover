import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

type Device = {
  id: string;
  name: string;
  version: string | null;
  latest_version: string | null;
  must_upd: boolean;
  attempt: { status: string; progress?: { percent: number | null } | null } | null;
};

/** Чип шапки: только must_upd или идущая OTA. */
export function OtaChip() {
  const [open, setOpen] = useState(false);
  const [devices, setDevices] = useState<Device[]>([]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch('/api/devices', { credentials: 'include', cache: 'no-store' });
        if (!r.ok) return;
        const body = (await r.json()) as { devices?: Device[] };
        if (alive) setDevices(body.devices ?? []);
      } catch {
        /* статус OTA не валит пульт */
      }
    };
    void load();
    const t = window.setInterval(() => void load(), 4000);
    return () => {
      alive = false;
      window.clearInterval(t);
    };
  }, []);

  const hot = devices.filter(
    (d) => d.must_upd || d.attempt?.status === 'running' || d.attempt?.status === 'updating',
  );

  const chipName = (id: string) => (id === 'cam' ? 'CAM' : id === 'pi' ? 'Pi' : 'S3');
  if (hot.length === 0) return null;

  const running = hot.some((d) => d.attempt?.status === 'running' || d.attempt?.status === 'updating');
  const pct = hot.find((d) => d.attempt?.progress?.percent != null)?.attempt?.progress?.percent;

  const update = async (id: string) => {
    await fetch(`/api/device/${id}/update`, { method: 'POST', credentials: 'include' });
  };

  return (
    <div className="ota-chip">
      <button type="button" className="ota-chip__btn" onClick={() => setOpen((v) => !v)}>
        {running ? `OTA ${pct ?? '…'}%` : 'есть обновление'}
      </button>
      {open ? (
        <div className="ota-chip__drop">
          {hot.map((d) => (
            <div key={d.id} className="ota-chip__row">
              <div>
                {chipName(d.id)} {d.version ?? '—'} → {d.latest_version ?? '—'}
              </div>
              <button type="button" className="btn" onClick={() => void update(d.id)}>
                Обновить
              </button>
            </div>
          ))}
          <Link to="/devices">Все виджеты</Link>
        </div>
      ) : null}
    </div>
  );
}
