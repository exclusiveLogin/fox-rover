# DoD слайса 12 — CV F

слайс: 12
сборка/тесты: `npm test` 19/19; site build ok
оркестратор: `node tools/dod/slice-12.mjs` → ok

сам проверил:
- `/opencv.js` с preview, `data-cv-ready=1`, статус `CV ready`
- тумблеры Scene / Motion / POI, слои Edges, чекбокс вебка
- Base off, OSD `CV mot 0 poi 0`
- `/settings`: Hough, Scene/Motion/POI, цвета горизонта/сетки/стен
- скрины: `.factory/goals/12/screens/`

не закрыл сам:
- вкус слоёв на живой картинке CAM
- live CV поверх `/cam/stream` после выкладки `site/dist`

DoD: частично (хост закрыт, live и вкус ждут)
