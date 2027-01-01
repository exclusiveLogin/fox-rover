import { useEffect, useState } from 'react';
import EspStatus from './EspStatus';

type DeviceRef = { id: string; name: string; chip: string | null };

/** Список устройств из devices.json (через /api/devices) → виджет на каждое. */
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
      {devices.map((d) => (
        <EspStatus key={d.id} id={d.id} name={d.name} chip={d.chip} />
      ))}
    </>
  );
}
