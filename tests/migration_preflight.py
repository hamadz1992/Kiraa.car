"""Test non-destructive migration inspection on generated offline databases."""
from pathlib import Path
import hashlib
import sqlite3
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from preflight_migration import preflight
from database_integrity import migrate, company, car


class MigrationPreflight(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=ROOT)
        self.path = Path(self.temp.name) / 'backup.db'

    def tearDown(self):
        self.temp.cleanup()

    def database(self, through=None):
        with sqlite3.connect(self.path) as db:
            migrate(db, through)
            company(db)
            car(db)

    def digest(self):
        return hashlib.sha256(self.path.read_bytes()).hexdigest()

    def test_dry_run_preserves_backup(self):
        self.database('0013_reports.sql')
        with sqlite3.connect(self.path) as db:
            company(db, 'Duplicate', '+213555000001', 'AGENCY@EXAMPLE.INVALID')
        before = self.digest()
        result = preflight(self.path)
        self.assertEqual(result['schema_status'], 'dry_run_passed')
        self.assertEqual(result['legacy_issues_for_manual_review']['duplicate_email_groups'], 1)
        self.assertEqual(result['legacy_issues_for_manual_review']['duplicate_phone_groups'], 1)
        self.assertEqual(self.digest(), before)

    def test_already_present(self):
        self.database()
        before = self.digest()
        self.assertEqual(preflight(self.path)['schema_status'], 'already_present')
        self.assertEqual(self.digest(), before)

    def test_partial_rejected(self):
        self.database('0013_reports.sql')
        with sqlite3.connect(self.path) as db:
            db.execute('ALTER TABLE bookings ADD COLUMN tracking_hash TEXT')
        before = self.digest()
        with self.assertRaisesRegex(ValueError, 'Partial 0014'):
            preflight(self.path)
        self.assertEqual(self.digest(), before)

    def test_missing_file_not_created(self):
        with self.assertRaises(FileNotFoundError):
            preflight(self.path)
        self.assertFalse(self.path.exists())

    def test_wrong_database_rejected(self):
        with sqlite3.connect(self.path) as db:
            db.execute('CREATE TABLE unrelated(id INTEGER)')
        with self.assertRaisesRegex(ValueError, 'pre-0014'):
            preflight(self.path)


if __name__ == '__main__':
    unittest.main(verbosity=2)
