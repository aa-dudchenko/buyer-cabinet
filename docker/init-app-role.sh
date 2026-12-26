#!/bin/sh
# Выполняется один раз, при создании тома базы. Приложение работает ролью без прав на схему,
# таблицами владеет bc_owner, права на данные выдаёт шаг миграций.
set -eu
psql -v ON_ERROR_STOP=1 -v password="$BC_APP_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE bc_app LOGIN PASSWORD :'password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
SQL
