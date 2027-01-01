# site — лендинг-заглушка

React + Vite + TypeScript. Собирается в статический `dist`, который **коммитится в репо**:
на Pi Node не нужен, nginx раздаёт готовые файлы.

```
npm install --include=dev
npm run build     # -> dist/
npm run dev       # локальная разработка
```

Тема (light/dark) — кнопка в шапке; выбор хранится в `localStorage`
(`fox-rover-theme`), по умолчанию берётся из `prefers-color-scheme`.

## Раздача

`deploy/nginx.conf` + `docker-compose.yml` в корне репо:

```
docker compose up -d      # http://<host>:8080
```

nginx читает `site/dist` read-only volume'ом — правка `dist` подхватывается без пересборки образа.
