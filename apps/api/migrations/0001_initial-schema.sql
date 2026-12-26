-- Деньги — целые копейки (bigint). Время — timestamptz.
-- CHECK повторяют главные инварианты машины состояний: даже ошибка в коде не сможет записать
-- «комплектуется, но не оплачено» или «подобрано без цены».
-- Все ограничения названы явно: по именам код различает конфликты.

CREATE TABLE sessions (
  id         text        NOT NULL,  -- SHA-256 от токена; сам токен есть только в cookie
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CONSTRAINT sessions_pkey PRIMARY KEY (id),
  CONSTRAINT sessions_id_is_hash CHECK (char_length(id) = 43),
  CONSTRAINT sessions_lifetime CHECK (expires_at > created_at)
);
-- очистка и подсчёт живых сессий
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE orders (
  id                  uuid        NOT NULL,
  session_id          text        NOT NULL,
  number              text        NOT NULL,
  version             integer     NOT NULL,
  processing          text        NOT NULL,
  payment             text        NOT NULL,
  decision            text,
  supplier_name       text        NOT NULL,
  payer               jsonb       NOT NULL,
  tracking_number     text,
  created_at          timestamptz NOT NULL,
  invoiced_at         timestamptz,
  payment_reported_at timestamptz,
  paid_at             timestamptz,
  shipped_at          timestamptz,
  delivered_at        timestamptz,
  CONSTRAINT orders_pkey PRIMARY KEY (id),
  -- этот же индекс покрывает внешний ключ session_id
  CONSTRAINT orders_session_number_key UNIQUE (session_id, number),
  CONSTRAINT orders_session_fkey FOREIGN KEY (session_id) REFERENCES sessions (id) ON DELETE CASCADE,
  CONSTRAINT orders_version_positive CHECK (version > 0),
  CONSTRAINT orders_processing_known CHECK (processing IN ('received','matching','awaiting_decision','invoiced','assembling','shipped','completed','cancelled')),
  CONSTRAINT orders_payment_known CHECK (payment IN ('not_invoiced','awaiting_payment','verifying','paid')),
  CONSTRAINT orders_decision_known CHECK (decision IN ('invoice_now','wait_all')),
  CONSTRAINT orders_fulfilled_only_when_paid CHECK (processing NOT IN ('assembling','shipped','completed') OR payment = 'paid')
);

CREATE TABLE order_items (
  order_id           uuid    NOT NULL,
  position           integer NOT NULL,
  client_name        text    NOT NULL,
  quantity           integer NOT NULL,
  unit               text    NOT NULL,
  state              text    NOT NULL,
  fulfillment        text    NOT NULL,
  supplier_name      text,
  supplier_sku       text,
  unit_price_kopecks bigint,
  line_total_kopecks bigint,
  shipping_eta       text,
  CONSTRAINT order_items_pkey PRIMARY KEY (order_id, position),
  CONSTRAINT order_items_order_fkey FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT order_items_quantity_positive CHECK (quantity > 0),
  CONSTRAINT order_items_price_positive CHECK (unit_price_kopecks > 0),
  CONSTRAINT order_items_state_known CHECK (state IN ('queued','searching','matched','excluded')),
  CONSTRAINT order_items_fulfillment_known CHECK (fulfillment IN ('none','assembling','shipped','delivered')),
  CONSTRAINT order_items_matched_has_price CHECK ((state = 'matched') = (unit_price_kopecks IS NOT NULL)),
  CONSTRAINT order_items_matched_has_supplier CHECK ((state = 'matched') = (supplier_name IS NOT NULL)),
  CONSTRAINT order_items_total_matches CHECK (line_total_kopecks IS NOT DISTINCT FROM unit_price_kopecks * quantity)
);

-- Счёт не редактируется: состав и сумма фиксируются при выставлении, отзыв меняет только status.
CREATE TABLE invoices (
  order_id       uuid        NOT NULL,
  number         text        NOT NULL,
  amount_kopecks bigint      NOT NULL,
  item_ids       integer[]   NOT NULL,
  issued_at      timestamptz NOT NULL,
  status         text        NOT NULL DEFAULT 'issued',
  CONSTRAINT invoices_pkey PRIMARY KEY (order_id, number),
  CONSTRAINT invoices_order_fkey FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT invoices_amount_positive CHECK (amount_kopecks > 0),
  CONSTRAINT invoices_items_not_empty CHECK (cardinality(item_ids) > 0),
  CONSTRAINT invoices_status_known CHECK (status IN ('issued','void'))
);
-- действующий счёт у заявки не больше одного
CREATE UNIQUE INDEX invoices_one_issued_key ON invoices (order_id) WHERE status = 'issued';

-- Журнал фактов = «История заявки».
CREATE TABLE order_events (
  order_id uuid        NOT NULL,
  seq      integer     NOT NULL,
  at       timestamptz NOT NULL,
  actor    text        NOT NULL,
  payload  jsonb       NOT NULL,
  CONSTRAINT order_events_pkey PRIMARY KEY (order_id, seq),
  CONSTRAINT order_events_order_fkey FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT order_events_actor_known CHECK (actor IN ('buyer','manager','system')),
  CONSTRAINT order_events_payload_typed CHECK (jsonb_typeof(payload -> 'type') IS NOT DISTINCT FROM 'string')
);

-- Журнал команд. Порядок команд обеспечивает блокировка строки заявки, ограничения здесь — второй рубеж:
-- версия не может быть занята дважды, ключ идемпотентности не может сработать дважды.
CREATE TABLE commands (
  order_id        uuid        NOT NULL,
  version         integer     NOT NULL,
  idempotency_key uuid        NOT NULL,
  request         jsonb       NOT NULL,
  at              timestamptz NOT NULL,
  CONSTRAINT commands_pkey PRIMARY KEY (order_id, version),
  CONSTRAINT commands_idempotency_key UNIQUE (order_id, idempotency_key),
  CONSTRAINT commands_order_fkey FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE CASCADE
);
