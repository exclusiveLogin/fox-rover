import EspStatus from '../EspStatus';
import { PiStatus } from '../features/ota/PiStatus';

/** Страница устройств: Pi по Git, платы по OTA. */
export default function DevicesPage() {
  return (
    <main className="settings devices">
      <h1 className="hero__title">Устройства</h1>
      <p className="hero__lead">
        Pi — голова и Git, ESP32-S3 — спинной мозг и OTA, ESP32-CAM — глаза и OTA. Пустые поля — тире, без выдумки.
      </p>
      <PiStatus />
      <EspStatus id="rover" name="ESP32-S3 · нижний уровень" chip="esp32s3" />
      <EspStatus id="cam" name="ESP32-CAM" chip="esp32cam" />
    </main>
  );
}
