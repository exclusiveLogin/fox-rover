# DoD слайса 14 — лидары

слайс: 14
сборка/тесты: `npm test` 23/23; site build ok
оркестратор: `node tools/dod/slice-14.mjs` → ok

сам проверил:
- парсер LDS01 как pylidar, reverse угла
- нет порта → `online=false`, процесс жив
- `FOX_LIDAR_FAKE=1`: snapshot с точками, `/dash` скан, тумблер TS01
- скрины: `.factory/goals/14/screens/`

не закрыл сам:
- живой LDS01 / TS01 на Pi
- пины и путь UART линейного — после стенда

DoD: частично (хост закрыт, датчики ждут)
