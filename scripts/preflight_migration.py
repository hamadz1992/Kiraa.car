#!/usr/bin/env python3
"""Dry-run migration 0014 against an offline SQLite backup, never the source DB."""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / 'drizzle/0014_booking_integrity.sql'


def quote(name):
    return '"' + name.replace('"', '""') + '"'


def schema(db):
    objects = {(kind, name) for kind, name in db.execute(
        "SELECT type,name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND type IN ('table','index','trigger')"
    )}
    columns = {name: tuple(row[1] for row in db.execute(f'PRAGMA table_info({quote(name)})'))
               for kind, name in objects if kind == 'table'}
    return objects, columns


def missing(actual, expected):
    objects, columns = actual
    expected_objects, expected_columns = expected
    return ((expected_objects - objects) or
            any(not set(names).issubset(columns.get(name, ())) for name, names in expected_columns.items()))


def snapshot(db, columns):
    # Hash original values and count rows without displaying any private data.
    output = {}
    for table, names in sorted(columns.items()):
        fields = ','.join(quote(col) for col in names)
        # The app tables have stable SQLite row IDs.
        cursor = db.execute(f'SELECT {fields} FROM {quote(table)} ORDER BY rowid')
        digest, count = hashlib.sha256(), 0
        for row in cursor:
            digest.update(repr(row).encode('utf-8') + b'\n')
            count += 1
        output[table] = (count, digest.hexdigest())
    return output


def legacy_summary(db):
    phone = "replace(replace(replace(replace(replace(phone,' ',''),'-',''),'(',''),')',''),'+','')"
    begin = "pickup_date || 'T' || CASE WHEN pickup_time GLOB '[0-2][0-9]:[0-5][0-9]' AND pickup_time < '24:00' THEN pickup_time ELSE '00:00' END"
    end = "return_date || 'T' || CASE WHEN COALESCE(NULLIF(return_time,''),pickup_time) GLOB '[0-2][0-9]:[0-5][0-9]' AND COALESCE(NULLIF(return_time,''),pickup_time) < '24:00' THEN COALESCE(NULLIF(return_time,''),pickup_time) ELSE '23:59' END"
    queries = {
        'duplicate_email_groups': "SELECT count(*) FROM (SELECT 1 FROM companies WHERE status<>'rejected' AND trim(email)<>'' GROUP BY lower(trim(email)) HAVING count(*)>1)",
        'duplicate_phone_groups': f"SELECT count(*) FROM (SELECT 1 FROM companies WHERE status<>'rejected' GROUP BY {phone} HAVING count(*)>1)",
        'overlapping_confirmed_pairs': f"WITH b AS (SELECT id,car_id,{begin} AS start_at,{end} AS end_at FROM bookings WHERE status='confirmed') SELECT count(*) FROM b a JOIN b z ON a.id<z.id AND a.car_id=z.car_id AND a.start_at<z.end_at AND z.start_at<a.end_at",
        'active_bookings_missing_matching_car': "SELECT count(*) FROM bookings b WHERE b.status IN ('pending','confirmed') AND NOT EXISTS (SELECT 1 FROM cars c WHERE c.id=b.car_id AND c.company_id=b.company_id)",
    }
    return {name: db.execute(query).fetchone()[0] for name, query in queries.items()}


def preflight(path):
    path = Path(path).resolve(strict=True)
    if not path.is_file():
        raise ValueError('Expected an offline SQLite backup file.')
    # Use the SQLite backup API to get a consistent copy, not a file copy of WAL data.
    source = sqlite3.connect(path.as_uri() + '?mode=ro', uri=True, timeout=5)
    db = sqlite3.connect(':memory:')
    reference = sqlite3.connect(':memory:')
    try:
        source.execute('PRAGMA query_only=ON')
        source.backup(db)
        if db.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
            raise ValueError('Backup integrity check failed.')
        for migration in sorted((ROOT / 'drizzle').glob('*.sql')):
            if migration.name < MIGRATION.name:
                reference.executescript(migration.read_text(encoding='utf-8'))
        before = schema(reference)
        reference.executescript(MIGRATION.read_text(encoding='utf-8'))
        after = schema(reference)
        current = schema(db)
        if missing(current, before):
            raise ValueError('Backup schema does not include all required pre-0014 app objects.')
        extra_objects = after[0] - before[0]
        extra_columns = {t: set(cols)-set(before[1].get(t, ())) for t, cols in after[1].items()}
        any_new = bool(extra_objects & current[0]) or any(
            cols.intersection(current[1].get(t, ())) for t, cols in extra_columns.items())
        if any_new and missing(current, after):
            raise ValueError('Partial 0014 schema detected; stop and investigate before publishing.')
        state = 'already_present' if any_new else 'dry_run_passed'
        originals = snapshot(db, before[1])
        if state == 'dry_run_passed':
            db.executescript('BEGIN;\n' + MIGRATION.read_text(encoding='utf-8') + '\nCOMMIT;')
        if missing(schema(db), after) or snapshot(db, before[1]) != originals:
            raise ValueError('Dry-run verification failed: schema or original data changed unexpectedly.')
        if db.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
            raise ValueError('Post-migration integrity check failed.')
        return {'schema_status': state, 'original_rows_verified': sum(count for count, _ in originals.values()),
                'legacy_issues_for_manual_review': legacy_summary(db),
                'source_database_modified': False}
    finally:
        source.close()
        db.close()
        reference.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('backup', type=Path, help='Offline SQLite backup from Muse (not the live database)')
    args = parser.parse_args()
    try:
        print(json.dumps(preflight(args.backup), indent=2))
    except (OSError, sqlite3.Error, ValueError) as error:
        print(f'Preflight failed: {error}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
