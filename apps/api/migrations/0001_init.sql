-- Деньги — целые копейки. Время — ISO-8601 текстом, служебные сроки — unix-миллисекунды.
-- CHECK-ограничения повторяют главные инварианты машины состояний: даже ошибка в коде
-- не сможет записать «комплектуется, но не оплачено» или «подобрано без цены».

CREATE TABLE sessions (
  id         TEXT PRIMARY KEY,          -- SHA-256 от токена; сам токен есть только в cookie
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX sessions_expires ON sessions (expires_at);

CREATE TABLE orders (
  id                  TEXT PRIMARY KEY,
  session_id          TEXT NOT NULL REFERENCES sessions (id) ON DELETE CASCADE,
  number              TEXT NOT NULL,
  version             INTEGER NOT NULL CHECK (version > 0),
  processing          TEXT NOT NULL CHECK (processing IN ('received','matching','awaiting_decision','invoiced','assembling','shipped','completed','cancelled')),
  payment             TEXT NOT NULL CHECK (payment IN ('not_invoiced','awaiting_payment','verifying','paid')),
  decision            TEXT CHECK (decision IN ('invoice_now','wait_all')),
  supplier_name       TEXT NOT NULL,
  payer_json          TEXT NOT NULL CHECK (json_valid(payer_json)),
  tracking_number     TEXT,
  created_at          TEXT NOT NULL,
  invoiced_at         TEXT,
  payment_reported_at TEXT,
  paid_at             TEXT,
  shipped_at          TEXT,
  delivered_at        TEXT,
  UNIQUE (session_id, number),
  CHECK (processing NOT IN ('assembling','shipped','completed') OR payment = 'paid')
) WITHOUT ROWID;

CREATE TABLE order_items (
  order_id           TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  position           INTEGER NOT NULL,
  client_name        TEXT NOT NULL,
  quantity           INTEGER NOT NULL CHECK (quantity > 0),
  unit               TEXT NOT NULL,
  state              TEXT NOT NULL CHECK (state IN ('queued','searching','matched','excluded')),
  fulfillment        TEXT NOT NULL CHECK (fulfillment IN ('none','assembling','shipped','delivered')),
  supplier_name      TEXT,
  supplier_sku       TEXT,
  unit_price_kopecks INTEGER CHECK (unit_price_kopecks > 0),
  line_total_kopecks INTEGER,
  shipping_eta       TEXT,
  PRIMARY KEY (order_id, position),
  CHECK ((state = 'matched') = (unit_price_kopecks IS NOT NULL)),
  CHECK ((state = 'matched') = (supplier_name IS NOT NULL)),
  CHECK (line_total_kopecks IS unit_price_kopecks * quantity)
) WITHOUT ROWID;

-- Счёт не редактируется: состав и сумма фиксируются при выставлении, отзыв меняет только status.
CREATE TABLE invoices (
  order_id       TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  number         TEXT NOT NULL,
  amount_kopecks INTEGER NOT NULL CHECK (amount_kopecks > 0),
  item_ids_json  TEXT NOT NULL CHECK (json_valid(item_ids_json)),
  issued_at      TEXT NOT NULL,
  status         TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','void')),
  PRIMARY KEY (order_id, number)
) WITHOUT ROWID;

-- Журнал фактов = «История заявки».
CREATE TABLE order_events (
  order_id     TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  seq          INTEGER NOT NULL,
  at           TEXT NOT NULL,
  actor        TEXT NOT NULL CHECK (actor IN ('buyer','manager','system')),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  PRIMARY KEY (order_id, seq)
) WITHOUT ROWID;

-- Журнал команд решает сразу две задачи:
--  * PK (order_id, version) — оптимистическая блокировка. Из двух одновременных команд вторая
--    падает на UNIQUE, и D1 откатывает весь batch. Одного «UPDATE … WHERE version = ?» мало:
--    ноль обновлённых строк — не ошибка, и остальные запросы batch'а всё равно выполнились бы;
--  * UNIQUE (order_id, idempotency_key) — повтор запроса не выполняет команду второй раз.
CREATE TABLE commands (
  order_id        TEXT NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  version         INTEGER NOT NULL,
  idempotency_key TEXT NOT NULL,
  request         TEXT NOT NULL,
  at              INTEGER NOT NULL,
  PRIMARY KEY (order_id, version),
  UNIQUE (order_id, idempotency_key)
) WITHOUT ROWID;

-- Суточный расход записи: предохранитель от выжигания квоты D1.
CREATE TABLE daily_usage (
  day          TEXT PRIMARY KEY,
  rows_written INTEGER NOT NULL
) WITHOUT ROWID;
