#!/bin/bash
# pg.sh start|stop|reset  (reset recria o banco "app" e aplica as migrations)
B=/usr/lib/postgresql/16/bin; D=/var/lib/postgresql/fc; P=55432
case $1 in
start) [ -d $D ] || runuser -u postgres -- $B/initdb -D $D -A trust -E UTF8 >/dev/null
 runuser -u postgres -- $B/pg_ctl -D $D -o "-p $P -k /tmp" -l /tmp/fc.log -w start;;
stop) runuser -u postgres -- $B/pg_ctl -D $D -m fast stop;;
reset) DB=${2:-app}; S="psql -h 127.0.0.1 -p $P -U postgres -v ON_ERROR_STOP=1 -q"
 $S -c "drop database if exists $DB with (force)" 
 for r in authenticator anon authenticated service_role; do $S -c "drop role if exists $r" 2>/dev/null; done
 $S -c "create database $DB" && sed -E 's/^create role (\w+)(.*)/create role \1\2/' /home/claude/testenv/bootstrap.sql > /tmp/bs.sql
 for r in anon authenticated service_role authenticator; do $S -tAc "select 1 from pg_roles where rolname='$r'" | grep -q 1 && EX=1; done
 [ -n "$EX" ] && sed -i -E '/^create role/d' /tmp/bs.sql
 $S -d $DB -f /tmp/bs.sql || exit 1
 for f in /home/claude/finance-control/database/migrations/*.sql; do echo "-> $(basename $f)"; $S -d $DB -f $f || exit 1; done;;
esac
