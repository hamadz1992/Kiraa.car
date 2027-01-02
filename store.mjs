import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword, normalizeEmail,validEmail,validPassword,digest } from "./security.mjs";
const root=dirname(fileURLToPath(import.meta.url));
export function transaction(db,fn){db.exec("BEGIN IMMEDIATE");try{const value=fn();db.exec("COMMIT");return value;}catch(e){db.exec("ROLLBACK");throw e}}
export async function openStore({dataDir, demo=false, ownerEmail,ownerPassword,ownerName="مدير المنصة"}){
  mkdirSync(dataDir,{recursive:true,mode:0o700});
  const db=new DatabaseSync(resolve(dataDir,"kiraa.db"));
  db.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;");
  const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  if(tables.length&&!tables.some(t=>t.name==="portable_migrations")){
    db.close();throw new Error("Refusing unmanaged database. Use a separate test directory; production imports require an explicit migration.");
  }
  db.exec("CREATE TABLE IF NOT EXISTS portable_migrations(name TEXT PRIMARY KEY, sha256 TEXT NOT NULL, applied_at INTEGER NOT NULL)");
  for(const name of readdirSync(join(root,"migrations")).filter(x=>x.endsWith(".sql")).sort()){
    const sql=readFileSync(join(root,"migrations",name),"utf8"), hash=digest(sql);
    const old=db.prepare("SELECT sha256 FROM portable_migrations WHERE name=?").get(name);
    if(old){if(old.sha256!==hash)throw new Error("Migration checksum mismatch: "+name);continue;}
    transaction(db,()=>{db.exec(sql);db.prepare("INSERT INTO portable_migrations VALUES(?,?,?)").run(name,hash,Date.now())});
  }
  const marker=db.prepare("SELECT value FROM portable_meta WHERE key='mode'").get();
  const mode=demo?"demo":"empty";
  if(marker&&marker.value!==mode)throw new Error("Database mode mismatch; use a separate data directory.");
  if(!marker)db.prepare("INSERT INTO portable_meta VALUES('mode',?)").run(mode);
  const owner=db.prepare("SELECT id FROM portable_staff WHERE role='owner'").get();
  if(!owner){
    const email=normalizeEmail(ownerEmail);
    if(!validEmail(email)||!validPassword(ownerPassword))throw new Error("Set KIRAA_OWNER_EMAIL and KIRAA_OWNER_PASSWORD (12+ characters) for first launch.");
    const hash=await hashPassword(ownerPassword);
    transaction(db,()=>{
      if(!db.prepare("SELECT 1 FROM portable_staff WHERE role='owner'").get())
        db.prepare("INSERT INTO portable_staff(email,name,role,password_hash,state,created_at) VALUES(?,?,'owner',?,'active',?)").run(email,ownerName,hash,Date.now());
    });
  }
  db.prepare("INSERT OR IGNORE INTO platform_settings(id,updated_at) VALUES(1,?)").run(Date.now());
  if(demo&&!db.prepare("SELECT value FROM portable_meta WHERE key='seeded'").get()){
    // Synthetic listings only. No seed logins, production customer data or external phone links.
    transaction(db,()=>{
      const now=Date.now();
      const insert=db.prepare("INSERT INTO companies(name,owner_name,city,country,currency,phone,email,password_hash,password_salt,status,terms_completed,cancellation_policy,insurance_note,created_at) VALUES(?,?,?,?,?,?,?,?,?,'approved',1,?,?,?)");
      const a=Number(insert.run("وكالة الأفق التجريبية","وكالة اختبار","الوادي","DZ","DZD","0000000001","demo-a@example.invalid","disabled","","إلغاء مجاني قبل 24 ساعة","تأمين أساسي تجريبي",now).lastInsertRowid);
      const b=Number(insert.run("وكالة الطريق التجريبية","وكالة اختبار","الجزائر","DZ","DZD","0000000002","demo-b@example.invalid","disabled","","إلغاء مجاني قبل 48 ساعة","تأمين أساسي تجريبي",now).lastInsertRowid);
      const car=db.prepare("INSERT INTO cars(company_id,name,category,daily_price,year,transmission,seats,description,created_at) VALUES(?,?,?,?,?,?,?,?,?)");
      for(const c of [[a,"Hyundai Accent","economy",4500,2024,"automatic",5,"اقتصادية مناسبة للمدينة"],[a,"Renault Clio","compact",3800,2023,"manual",5,"سيارة مدمجة"],[b,"Dacia Duster","suv",7200,2024,"manual",5,"مناسبة للسفر"],[b,"Kia Picanto","economy",3500,2022,"automatic",5,"سهلة القيادة"]])car.run(...c,now);
      db.prepare("INSERT INTO portable_meta VALUES('seeded','1')").run();
    });
  }
  return db;
}
export function audit(db,staffId,action,type,id=null){db.prepare("INSERT INTO portable_audit(staff_id,action,target_type,target_id,created_at) VALUES(?,?,?,?,?)").run(staffId,action,type,id,Date.now())}
