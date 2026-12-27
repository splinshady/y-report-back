# Выкладка на hoster.by

Один Cloud VPS, Docker Compose, HTTPS. Unix-хостинг для этой схемы не подходит.

Обычный Cloud VPS hoster.by в FAQ помечен как услуга не для персональных данных. Приложение хранит почту, телефон и фото. Это ограничение провайдера, его нельзя закрыть сменой настроек Compose.

Пока нет IP, DNS и кабинета Яндекс OAuth, сервер не выкладывать. Выдуманный адрес не подставлять.

## Что нужно от владельца

- Cloud VPS hoster.by: Ubuntu, публичный IPv4, SSH-ключ, минимальный тариф
- Если контейнеры не держатся на 1 ГБ RAM — поднять до 2 ГБ
- Имя сайта: домен `.by` или временный `*.duckdns.org`
- Доступ к [oauth.yandex.ru](https://oauth.yandex.ru)

## Сервер

Репозитории клонировать рядом:

```text
/opt/y-report/frontend
/opt/y-report/backend
```

Поставить Docker и плагин Compose. Открыть порты 22, 80 и 443. PostgreSQL наружу не публиковать.

В `backend/`:

```sh
cp .env.example .env
```

Дописать в `.env` ключи из `.env.compose.example`. Заполнить секреты. `BETTER_AUTH_URL` — публичный `https://<имя>` без слэша в конце. Для боевого имени `SITE_ADDRESS=<имя>`. Локальная проверка без домена: `SITE_ADDRESS=:80` и `BETTER_AUTH_URL=http://127.0.0.1`.

```sh
docker compose up -d --build
docker compose exec backend pnpm migrate
```

`pnpm migrate` сначала создаёт таблицы Better Auth, если их ещё нет, затем применяет миграции из `drizzle/`. Без таблиц `user` первая миграция на пустой базе не проходит.

Проверка: `GET https://<имя>/api/health` отвечает `{ "ok": true }`.

## DNS и Яндекс

A-запись имени указывает на публичный IPv4 сервера.

В кабинете Яндекс OAuth добавить Redirect URI:

```text
https://<имя>/api/auth/callback/yandex
```

Локальный URI `http://127.0.0.1:5173/api/auth/callback/yandex` оставить.

## Обновление

```sh
cd /opt/y-report/frontend && git pull
cd /opt/y-report/backend && git pull
docker compose up -d --build
docker compose exec backend pnpm migrate
```

Логи: `docker compose logs -f`.

## Бэкап

```sh
docker compose exec db pg_dump -U yreport yreport > backup.sql
```

Восстановление: остановить backend, залить дамп в `db`, снова запустить стек.
