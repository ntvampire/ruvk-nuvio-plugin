# RuVK Nuvio Plugin

[![Build Check](https://github.com/ntvampire/ruvk-nuvio-plugin/actions/workflows/build.yml/badge.svg)](https://github.com/ntvampire/ruvk-nuvio-plugin/actions/workflows/build.yml)
[![Nuvio](https://img.shields.io/badge/Nuvio-Plugin%20JS-6C47FF)](https://nuvio.tv)
[![Platforms](https://img.shields.io/badge/Platforms-Rutube%20%7C%20VK%20Video-0077FF)](https://github.com/NuvioMedia)
[![License](https://img.shields.io/badge/License-GPL--3.0-green)](LICENSE)

## Назначение

Локальный JS-плагин (провайдер потоков) для приложений **Nuvio** (Desktop, Android TV `full`, Mobile `full`, Smart TV Tizen 5+ / webOS 5+), выполняющий поиск и выдачу видеопотоков с **Rutube**, **VK Видео** (HLS / MP4) и торрент-раздач через **JacRed** (российские и белорусские трекеры для встроенного P2P-движка Nuvio) на русском языке по базе TMDB.

Репозиторий хостится полностью как статика на GitHub — внешний сервер не требуется. Основан на поисковом движке проекта [Ru-VK-Tube](https://github.com/ntvampire/Ru-VK-Tube).

## Особенности

- **Три параллельных провайдера:** `Rutube` (`providers/rutube.js`), `VK Video` (`providers/vkvideo.js`) и `JacRed (RU/BY)` (`providers/jacred.js`) запускаются в Nuvio параллельно в независимых воркерах QuickJS.
- **JacRed (торренты RU/BY):**
  - выбор публичного зеркала JacRed из предустановленного списка (`auto` с автоперебором, `jr.maxvol.pro` и резервные адреса) либо ввод собственного адреса сервера в настройках плагина;
  - фильтр по российским и белорусским трекерам (`rutracker`, `rutor`, `kinozal`, `nnmclub`, `megapeer`, `bitru`, `selezen`, `korsars`, `torrentby` и др.);
  - отдача `magnet` + `infoHash` для встроенного P2P-движка Nuvio (не забудьте включить P2P в настройках Nuvio).
- **Локальное выполнение на устройстве:** IP-адрес при запросе ссылки и при воспроизведении в плеере совпадает, поэтому CDN-токены не блокируются из-за смены IP.
- **Фильтрация и ранжирование:**
  - автоматический запрос метаданных TMDB (`language=ru-RU`) через `globalThis.TMDB_API_KEY` или пользовательский ключ в настройках плагина;
  - отсев трейлеров, нарезки, обзоров, Shorts и камрипов (`CAM`/`TS`);
  - проверка релевантности названия и допустимой длительности фильма/серии;
  - поиск эпизодов сериалов через шаблоны (`SxxExx`, `X серия`), плейлисты Rutube и связанные видео альбомов VK;
  - встроенный декодер `windows-1251` / `UTF-8` для корректного чтения кириллицы из `vk.com/al_video.php`;
  - передача заголовков `User-Agent` и `Referer` в плеер Nuvio.

## Подключение в Nuvio

1. Откройте Nuvio (версия с GitHub Releases / Desktop / Smart TV — сборка из Google Play плагины не поддерживает).
2. Перейдите в **Настройки → Плагины (Settings → Plugins)**.
3. Добавьте URL репозитория (GitHub Pages):
   ```text
   https://ntvampire.github.io/ruvk-nuvio-plugin
   ```
   *(Альтернативно, напрямую через raw GitHub: `https://raw.githubusercontent.com/ntvampire/ruvk-nuvio-plugin/main`)*
4. Включите провайдеры **Rutube** и **VK Video**. При необходимости укажите свой TMDB API Key и приоритетное разрешение в настройках каждого провайдера.

## Локальная сборка и проверка

```bash
npm install
npm run build
cp .env.example .env
# Впишите TMDB_API_KEY в .env
npm test
```

## Благодарности

- Команде [NuvioMedia](https://github.com/NuvioMedia) за открытую архитектуру плагинов и клиенты Nuvio.
- Репозиторию [yoruix/nuvio-providers](https://github.com/yoruix/nuvio-providers) за справочную документацию и схему сборки под QuickJS/Hermes.
