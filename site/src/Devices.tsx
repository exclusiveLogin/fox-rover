import { useEffect, useState } from 'react';
import EspStatus from './EspStatus';
import { PiStatus } from './features/ota/PiStatus';

type DeviceRef = { id: string; name: string; chip: string | null; kind?: string };

/** Список устройств из /api/devices → виджет Pi или платы. */
export default function Devices() {
  const [devices, setDevices] = useState<DeviceRef[] | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch('/api/devices', { cache: 'no-store' });
        if (!r.ok) return;
        const data = (await r.json()) as { devices: DeviceRef[] };
        if (alive) setDevices(data.devices);
      } catch {
        /* сеть недоступна — оставляем прошлый список */
      }
    };
    load();
    const id = window.setInterval(load, 30_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);

  if (!devices || devices.length === 0) return null;

  return (
    <>
      {devices.map((d) =>
        d.id === 'pi' || d.kind === 'git' ? (
          <PiStatus key={d.id} />
        ) : (
          <EspStatus key={d.id} id={d.id} name={d.name} chip={d.chip} />
        ),
      )}
    </>
  );
}
