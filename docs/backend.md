# Серверная часть: предложение

В прототипе бэкенда нет, и он не требовался. Ниже — как я бы построил серверную часть кабинета, чтобы текущий фронтенд подключился к ней без переделки.

## Роль бэкенда

Источник правды по товарам, ценам и счетам — **учётная система** компании (ERP / 1С). Кабинет её не заменяет. Бэкенд кабинета:

1. хранит **read-model** заявки для покупателя: позиции, предложения, статусы, историю;
2. ведёт **машину состояний** заявки и оплаты. Фронтенд только показывает статус и не вычисляет его;
3. отдаёт API кабинету и проверяет права доступа;
4. принимает действия покупателя (ответ на вопрос, «я оплатил») и передаёт их в учётную систему;
5. хранит PDF счетов и выдаёт их по коротким подписанным ссылкам.

## Стек

| Слой | Выбор | Почему |
|------|-------|--------|
| API | **Node.js + TypeScript, Fastify** (или NestJS для большой команды) | Общие типы с фронтендом (`OrderDto`, статусы) в одном пакете; JSON-schema валидация из коробки |
| БД | **PostgreSQL** | Транзакции для переходов статусов, JSONB для «сырых» данных из ERP, row-level security при необходимости |
| Очереди | **PostgreSQL-очередь (pg-boss) или Redis + BullMQ** | Синхронизация с ERP, уведомления, повторы с backoff |
| Файлы | **S3-совместимое хранилище** (Yandex Object Storage, MinIO) | PDF счетов; presigned URL с TTL |
| Уведомления | Email (SMTP-провайдер), позже Telegram | «Нужен ваш ответ», «Счёт выставлен», «Оплата зачислена» |
| Инфраструктура | Docker, managed Postgres, CI из этого же репозитория | Воспроизводимо, без ручных шагов |

## Данные

```
organizations      id, name, inn, kpp, address              — плательщик (реквизиты)
buyer_users        id, organization_id, email, role         — кто может войти
orders             id, number, organization_id, processing_status, payment_status,
                   created_at, updated_at, erp_id, version
order_items        id, order_id, position, client_name, quantity, unit,
                   state (queued|searching|matched|excluded), fulfillment
item_offers        id, order_item_id, supplier_name, supplier_sku,
                   unit_price_kopecks, line_total_kopecks, shipping_eta, is_current
invoices           id, order_id, number, amount_kopecks, storage_key, sha256,
                   issued_at, status (issued|paid|cancelled)
invoice_items      invoice_id, order_item_id                — какие строки вошли в счёт
payments           id, invoice_id, amount_kopecks, status (reported|verified),
                   reported_at, verified_at, bank_ref
decisions          id, order_id, question_code, answer, answered_by, answered_at
order_events       id, order_id, type, payload jsonb, actor, created_at   — журнал → «История заявки»
```

Принципы:

- **Деньги — целые копейки** (`bigint`), как во фронтенде.
- **Счёт неизменяем** после выставления. Новые строки уходят в новый счёт (`invoice_items` связывает строки и счета). Поэтому интерфейс может честно сказать: «сумма этого счёта не изменится».
- **Статус заявки хранится явно и меняется только через переход**: функция `transition(order, event)` в транзакции проверяет допустимость по таблице переходов, пишет `order_events` и увеличивает `version` (оптимистическая блокировка). История в кабинете — это просто `order_events`.

## API для кабинета

```
GET  /api/orders                                 список заявок организации
GET  /api/orders/:number                         заявка в формате OrderSnapshot (то, что сейчас рисует фронтенд)
GET  /api/orders/:number/events                  история
GET  /api/orders/:number/invoices/:id/pdf        302 → presigned URL (TTL 5 мин), запись в аудит
POST /api/orders/:number/decisions               { questionCode, answer }      → awaiting_decision → invoiced | matching
POST /api/orders/:number/payment-notifications   { invoiceId }                 → awaiting_payment → verifying
GET  /api/orders/:number/stream                  SSE: статус изменился → фронтенд перечитывает заявку
```

- Ответы содержат `ETag` / `version`. POST-запросы принимают `Idempotency-Key`, чтобы двойной клик не создал два уведомления об оплате.
- Ошибки — в формате `application/problem+json` с кодом, который фронтенд переводит в понятный текст.

## Интеграция с учётной системой

```
ERP ──webhook (HMAC)──▶ POST /integrations/erp/events ──▶ очередь ──▶ transition()
ERP ◀──REST / обмен 1С── воркер исходящих событий ◀── decisions, payment-notifications
         ▲
         └── ночная сверка (reconciliation): расхождения → алерт
```

- Входящие события (позиция подобрана, счёт выставлен, оплата зачислена по банковской выписке, отгрузка) идемпотентны по `erp_event_id`.
- PDF счёта ERP кладёт в S3 или присылает в событии. Бэкенд хранит `sha256`, чтобы покупатель скачивал ровно выставленный документ.
- Если ERP недоступна, действия покупателя копятся в outbox и доставляются при восстановлении.

## Права доступа

- **Вход покупателя:** magic-link или OTP на email из заявки. Пароли не нужны: в кабинет заходят редко. Сессия — httpOnly-cookie, SameSite=Lax.
- **Модель:** пользователь принадлежит организации и видит только её заявки. Проверка в каждом запросе — `orders.organization_id = session.organization_id`, страховка — Postgres RLS.
- **Роли:** `buyer_viewer` (смотреть, скачивать), `buyer_admin` (отвечать на вопросы, сообщать об оплате, приглашать коллег), `manager` (внутренний интерфейс), `integration` (только webhook, ключ + HMAC).
- **Файлы** отдаются только через presigned URL с коротким TTL. Прямых публичных ссылок на счета нет.
- **Аудит:** скачивание счёта, ответы и уведомления об оплате пишутся в `order_events` с актором и IP.

## Что уже готово во фронтенде

- `src/api/orderApi.ts` — единственная точка загрузки. Для API достаточно заменить URL на `/api/orders/:number`.
- Модель `OrderSnapshot` (`src/domain/types.ts`) повторяет ответ `GET /api/orders/:number`. Сейчас её собирает `buildSnapshot` из демо-сценариев, в продакшене её вернёт сервер.
- Кнопки «Сообщить об оплате» и ответ на вопрос уже генерируют события (`emit`), которые обрабатывает `App.vue`. Их нужно связать с POST-эндпоинтами вместо смены демо-сценария.
