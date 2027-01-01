"""Apply all migrations to disposable SQLite databases; never touches the app DB."""
from pathlib import Path
import sqlite3
import tempfile
import threading
import unittest

ROOT = Path(__file__).resolve().parents[1]

def migrate(db, through=None):
    for migration in sorted((ROOT / "drizzle").glob("*.sql")):
        if through and migration.name > through:
            break
        db.executescript(migration.read_text())

def company(db, name="Agency", phone="+213555000001", email="agency@example.invalid"):
    return db.execute("INSERT INTO companies(name,phone,email,password_hash,password_salt,created_at,status) VALUES(?,?,?,?,?,?,?)",
                      (name,phone,email,"x","x",1,"approved")).lastrowid

def car(db, company_id=1):
    return db.execute("INSERT INTO cars(company_id,name,daily_price,created_at) VALUES(?,?,?,?)",(company_id,"Demo",100,1)).lastrowid

def booking(db, pickup, pickup_time, ret, return_time, status="pending", tracking=None):
    return db.execute("""INSERT INTO bookings(car_id,company_id,car_name,customer_name,phone,pickup_date,pickup_time,
      return_date,return_time,days,daily_price,subtotal,total,status,created_at,tracking_hash)
      VALUES(1,1,'Demo','Guest','+213555000002',?,?,?,?,1,100,100,100,?,1,?)""",
      (pickup,pickup_time,ret,return_time,status,tracking)).lastrowid

class DatabaseIntegrity(unittest.TestCase):
    def setUp(self):
        self.db=sqlite3.connect(":memory:")
        migrate(self.db)
        company(self.db)
        car(self.db)
    def tearDown(self): self.db.close()
    def test_migrations(self):
        self.assertEqual(self.db.execute("PRAGMA integrity_check").fetchone()[0],"ok")
    def test_duplicate_identity(self):
        with self.assertRaisesRegex(sqlite3.IntegrityError,"KIRAA_DUPLICATE_COMPANY"):
            company(self.db,"Other","+213555000003","AGENCY@EXAMPLE.INVALID")
        with self.assertRaisesRegex(sqlite3.IntegrityError,"KIRAA_DUPLICATE_COMPANY"):
            company(self.db,"Other","+213 555-000-001","other@example.invalid")
        company(self.db,"Other","+33555000001","other@example.invalid")
        with self.assertRaisesRegex(sqlite3.IntegrityError,"KIRAA_DUPLICATE_COMPANY"):
            self.db.execute("UPDATE companies SET email='AGENCY@EXAMPLE.INVALID' WHERE id=2")
    def test_booking_overlap_and_handoff(self):
        early=booking(self.db,"2027-02-03","10:00","2027-02-05","10:00")
        booking(self.db,"2027-02-01","10:00","2027-02-03","18:00","confirmed")
        with self.assertRaisesRegex(sqlite3.IntegrityError,"KIRAA_BOOKING_OVERLAP"):
            booking(self.db,"2027-02-03","11:00","2027-02-05","10:00")
        with self.assertRaisesRegex(sqlite3.IntegrityError,"KIRAA_BOOKING_OVERLAP"):
            self.db.execute("UPDATE bookings SET status='confirmed' WHERE id=?",(early,))
        good=booking(self.db,"2027-02-03","18:00","2027-02-05","10:00")
        self.db.execute("UPDATE bookings SET status='confirmed' WHERE id=?",(good,))
        self.assertEqual(self.db.execute("SELECT count(*) FROM bookings WHERE status='confirmed'").fetchone()[0],2)
    def test_legacy_empty_return(self):
        booking(self.db,"2027-02-01","12:00","2027-02-03","","confirmed")
        with self.assertRaisesRegex(sqlite3.IntegrityError,"KIRAA_BOOKING_OVERLAP"):
            booking(self.db,"2027-02-03","11:00","2027-02-05","10:00","confirmed")
    def test_active_delete_and_ownership(self):
        booking(self.db,"2027-02-01","10:00","2027-02-03","18:00")
        with self.assertRaisesRegex(sqlite3.IntegrityError,"KIRAA_ACTIVE_BOOKING"):
            self.db.execute("DELETE FROM cars WHERE id=1")
        with self.assertRaisesRegex(sqlite3.IntegrityError,"KIRAA_COMPANY_NOT_FOUND"):
            car(self.db,999)
        self.db.execute("UPDATE bookings SET status='cancelled'")
        self.db.execute("DELETE FROM cars WHERE id=1")
    def test_suspended_company_cannot_confirm(self):
        b=booking(self.db,"2027-02-01","10:00","2027-02-03","18:00")
        self.db.execute("UPDATE companies SET status='suspended'")
        with self.assertRaisesRegex(sqlite3.IntegrityError,"KIRAA_CAR_UNAVAILABLE"):
            self.db.execute("UPDATE bookings SET status='confirmed' WHERE id=?",(b,))
    def test_rate_limit(self):
        for i in range(8):
            self.db.execute("INSERT INTO auth_attempts(key,created_at) VALUES('test',?)",(1000000+i,))
        with self.assertRaisesRegex(sqlite3.IntegrityError,"KIRAA_AUTH_LIMIT"):
            self.db.execute("INSERT INTO auth_attempts(key,created_at) VALUES('test',1000009)")
        self.db.execute("INSERT INTO auth_attempts(key,created_at) VALUES('test',2000010)")
    def test_tracking_unique_and_manual_verification_reset(self):
        booking(self.db,"2027-02-01","10:00","2027-02-03","18:00",tracking="hash")
        with self.assertRaises(sqlite3.IntegrityError):
            booking(self.db,"2027-02-05","10:00","2027-02-07","18:00",tracking="hash")
        self.db.execute("UPDATE companies SET business_registration='REF',pickup_address='Business address'")
        self.db.execute("UPDATE companies SET verified_at=123")
        self.db.execute("UPDATE companies SET pickup_address='Changed'")
        self.assertIsNone(self.db.execute("SELECT verified_at FROM companies").fetchone()[0])
    def test_existing_data_migration_is_non_destructive(self):
        old=sqlite3.connect(":memory:")
        try:
            migrate(old,"0013_reports.sql")
            company(old,"A","+213555000001","same@example.invalid")
            company(old,"B","+213555000001","same@example.invalid")
            old.executescript((ROOT/"drizzle/0014_booking_integrity.sql").read_text())
            self.assertEqual(old.execute("SELECT count(*) FROM companies").fetchone()[0],2)
        finally:
            old.close()
    def test_concurrent_confirmations(self):
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            filename=Path(tmp)/"test.db"
            db=sqlite3.connect(filename)
            migrate(db); company(db); car(db)
            a=booking(db,"2027-02-01","10:00","2027-02-03","18:00")
            b=booking(db,"2027-02-03","10:00","2027-02-05","18:00")
            db.commit(); db.close()
            barrier=threading.Barrier(2); results=[]
            def confirm(bid):
                conn=sqlite3.connect(filename,timeout=5)
                try:
                    barrier.wait(timeout=5)
                    conn.execute("UPDATE bookings SET status='confirmed' WHERE id=?",(bid,)); conn.commit()
                    results.append("confirmed")
                except sqlite3.IntegrityError as error:
                    results.append(str(error)); conn.rollback()
                finally: conn.close()
            threads=[threading.Thread(target=confirm,args=(bid,)) for bid in (a,b)]
            for thread in threads: thread.start()
            for thread in threads: thread.join()
            self.assertCountEqual(results,["confirmed","KIRAA_BOOKING_OVERLAP"])
if __name__=="__main__": unittest.main(verbosity=2)
