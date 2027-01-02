# tools/dod

Оркестраторы самопроверки слайсов. Канон: `docs/sdd/dod.md`.

```
node tools/dod/slice-01.mjs
```

Слайс 01: сборка и тесты `robot/pi`, старт сервиса, `GET /health`, лог `boot→idle`, `.env` не в git.
Порт проверки по умолчанию `18100`, чтобы не пересечься с возможным сервисом на `8100`.

```
node tools/dod/slice-02.mjs
```

Слайс 02: codec-тесты, fake S3, лог HELLO+TELEM, hostname `fox-s3` в дереве, версия прошивки `0.2.0`.
Перед оркестратором собрать dist: `bash tools/build-firmware.sh esp32s3`.
Порты проверки: HTTP `18102`, telem `18202`.

```
node tools/dod/slice-03.mjs
```

Слайс 03: `POST /drive`, fake S3 отражает left/right и ручник. Dist `0.2.x` ≥ `0.2.1`.
Порты: HTTP `18103`, telem `18203`, cmd `18303`.

```
node tools/dod/slice-04.mjs
```

Слайс 04: keepalive, обрыв `/link`, нули ≤800 мс, ручник ≤2300 мс при выбеге. Dist `0.2.x` ≥ `0.2.2`.

```
node tools/dod/slice-07.mjs
```

Слайс 07: session/login, preview `/login` и `/about`, Playwright, скрины. Команды без cookie → 401.

```
node tools/dod/slice-r07.mjs
```

Слайс R07: тот же сценарий login/ABOUT, скрины до/после в `.factory/goals/R07/screens/`.

```
node tools/dod/slice-05.mjs
```

Слайс 05: `POST /drive {x,y}`, jog, demo рвётся estop.

```
node tools/dod/slice-06.mjs
```

Слайс 06: `GET /snapshot` и WS `/ws`, поля OSD.

```
node tools/dod/slice-10.mjs
```

Слайс 10: `POST /pan {x,y,speed}` и старый `{deg}`, 401 без cookie, фейк I2C, скорость меняет время.

```
node tools/dod/slice-11.mjs
```

Слайс 11: fake CAM, прокси `/cam/photo|led|stream`, JPEG, snapshot.cam.online, стоп гасит зрителей и CAM `:81`.

```
node tools/dod/slice-08.mjs
```

Слайс 08: preview `/pult`, fake CAM/devices, Playwright органы и чип OTA.

```
node tools/dod/slice-r08.mjs
```

Слайс R08: тот же пульт, скрины до/после в `.factory/goals/R08/screens/`.

```
node tools/dod/slice-09.mjs
```

Слайс 09: `/settings` save/reload, `/dash`, виджеты на `/devices`.

```
node tools/dod/slice-r09.mjs
```

Слайс R09: dash/settings, скрины до/после.

```
node tools/dod/slice-12.mjs
```

Слайс 12: CV ready, плитки Scene/Motion/POI, слайдеры настроек, скрины.

```
node tools/dod/slice-r12.mjs
```

Слайс R12: CV overlay/плитки, скрины до/после.

```
node tools/dod/slice-14.mjs
```

Слайс 14: фейк лидаров, скан на `/dash`, тумблер TS01.

```
node tools/dod/slice-15.mjs
```

Слайс 15: unit осей Gamepad, пульт без пада, эмуляция HID.

```
node tools/dod/slice-16.mjs
```

Слайс 16: `/settings/map`, hide UI, возврат кнопки.

```
node tools/dod/slice-r16.mjs
```

Слайс R16: `/settings/map`, скрины до/после.
