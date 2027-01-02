import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { dirname,join } from "node:path";
import { fileURLToPath } from "node:url";
import { openStore,transaction,audit } from "./store.mjs";
import { roles,assignableRoles,hasPermission,hashPassword,verifyPassword,normalizeEmail,validEmail,validPassword,token,digest,cookie } from "./security.mjs";
import { rentalRange,bookingBounds,intersects } from "./booking-time.ts";

const root=dirname(fileURLToPath(import.meta.url));
const maxBody=32*1024;
const production=process.env.NODE_ENV==="production";
const configuredOrigin=process.env.APP_ORIGIN || (process.env.RAILWAY_PUBLIC_DOMAIN?"https://"+process.env.RAILWAY_PUBLIC_DOMAIN:"");
if(production&&!configuredOrigin)throw new Error("Set APP_ORIGIN to the deployed HTTPS origin.");
if(configuredOrigin&&new URL(configuredOrigin).origin!==configuredOrigin)throw new Error("APP_ORIGIN must be a canonical origin with no trailing slash or path.");
if(production&&!configuredOrigin.startsWith("https://"))throw new Error("Production requires HTTPS.");
const secure=production || configuredOrigin.startsWith("https://");
const cookieName=kind=>(secure?"__Host-":"")+"kiraa_"+kind;
const db=await openStore({dataDir:process.env.DATA_DIR||join(root,"data"),demo:process.env.KIRAA_DEMO==="1",ownerEmail:process.env.KIRAA_OWNER_EMAIL,ownerPassword:process.env.KIRAA_OWNER_PASSWORD});
const demo=process.env.KIRAA_DEMO==="1";
const now=()=>Date.now();
const fail=(code,message)=>{throw Object.assign(new Error(message),{status:code})};
function txt(v,label,max=120,min=1){if(typeof v!=="string"||v.trim().length<min||v.trim().length>max)fail(400,label);return v.trim()}
function int(v,label,min=1,max=100000000){if(!Number.isSafeInteger(v)||v<min||v>max)fail(400,label);return v}
function enumVal(v,list,label){if(!list.includes(v))fail(400,label);return v}
function email(v){const e=normalizeEmail(v);if(!validEmail(e))fail(400,"أدخل بريداً إلكترونياً صحيحاً.");return e}
function phone(v){const p=typeof v==="string"?v.replace(/[\s()-]/g,""):"";if(!/^\+[1-9]\d{6,14}$/.test(p))fail(400,"أدخل رقم الهاتف بصيغة دولية، مثال +213…");return p}
function pwd(v){if(!validPassword(v))fail(400,"اختر كلمة مرور بـ12 حرفاً على الأقل.");return v}
function json(res,code,value){res.writeHead(code,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});res.end(JSON.stringify(value))}
async function body(req){
  if(!String(req.headers["content-type"]||"").startsWith("application/json"))fail(415,"صيغة الطلب غير مقبولة.");
  const parts=[];let size=0;for await(const c of req){size+=c.length;if(size>maxBody)fail(413,"الطلب كبير جداً.");parts.push(c)}
  let data;try{data=JSON.parse(Buffer.concat(parts).toString("utf8"))}catch{fail(400,"بيانات غير صالحة.")}
  if(!data||Array.isArray(data)||typeof data!=="object")fail(400,"بيانات غير صالحة.");
  return data;
}
function originOk(req){
  const expected=configuredOrigin||"http://"+req.headers.host;
  if(req.headers["sec-fetch-site"]==="cross-site"||req.headers.origin!==expected)fail(403,"مصدر الطلب غير مسموح.");
}
function rate(key,limit=8,ms=15*60*1000){
  transaction(db,()=>{
    db.prepare("DELETE FROM portable_rate_limits WHERE created_at<?").run(now()-86400000);
    const hash=digest(key), hits=db.prepare("SELECT count(*) AS n FROM portable_rate_limits WHERE key_hash=? AND created_at>?").get(hash,now()-ms).n;
    if(hits>=limit)fail(429,"محاولات كثيرة، حاول لاحقاً.");
    db.prepare("INSERT INTO portable_rate_limits VALUES(?,?)").run(hash,now());
  });
}
function session(req,kind){
  const raw=cookie(req,cookieName(kind));
  if(!/^[A-Za-z0-9_-]{43}$/.test(raw))return null;
  const s=db.prepare("SELECT account_id FROM portable_sessions WHERE token_hash=? AND kind=? AND expires_at>?").get(digest(raw),kind,now());
  if(!s)return null;
  if(kind==="staff")return db.prepare("SELECT id,email,name,role,state FROM portable_staff WHERE id=? AND state='active'").get(s.account_id)||null;
  return db.prepare("SELECT id,name,email,phone,country,city,currency,status,subscription_expires_at FROM companies WHERE id=? AND status IN ('pending','approved')").get(s.account_id)||null;
}
function staff(req,scope){const a=session(req,"staff");if(!a)fail(401,"سجّل الدخول إلى الإدارة.");if(!hasPermission(a.role,scope))fail(403,"لا تملك الصلاحية اللازمة.");return a}
function agency(req){const a=session(req,"company");if(!a)fail(401,"سجّل الدخول بحساب شركة.");return a}
function sessionCookie(res,kind,accountId){
  const raw=token(), ttl=kind==="staff"?8*3600:24*3600;
  db.prepare("DELETE FROM portable_sessions WHERE expires_at<=?").run(now());
  db.prepare("INSERT INTO portable_sessions VALUES(?,?,?,?,?)").run(digest(raw),kind,accountId,now()+ttl*1000,now());
  res.setHeader("Set-Cookie",cookieName(kind)+"="+raw+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+ttl+(secure?"; Secure":""));
}
function logout(req,res,kind){
  const raw=cookie(req,cookieName(kind));if(raw)db.prepare("DELETE FROM portable_sessions WHERE token_hash=? AND kind=?").run(digest(raw),kind);
  res.setHeader("Set-Cookie",cookieName(kind)+"=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"+(secure?"; Secure":""));
}
const rolesUi=()=>assignableRoles.slice();
const publicCarSql=`SELECT c.id,c.company_id,c.name,c.category,c.daily_price,c.year,c.transmission,c.seats,c.bags,c.fuel,c.ac,c.insurance_included,c.description,co.name AS company_name,co.country,co.currency,COALESCE(NULLIF(c.city,''),co.city) AS city,co.verified_at FROM cars c JOIN companies co ON co.id=c.company_id WHERE c.available=1 AND co.status='approved' AND co.currency<>'' AND co.country<>''`;
const adminCarSql=`SELECT c.id,c.company_id,c.name,c.category,c.daily_price,c.year,c.transmission,c.seats,c.available,c.description,co.name AS company_name,co.currency FROM cars c JOIN companies co ON co.id=c.company_id`;
const companySql="SELECT id,name,owner_name,country,city,currency,status,subscription_expires_at,verified_at FROM companies";
const bookingSql="SELECT id,car_id,company_id,car_name,company_name,customer_name,phone, pickup_date,pickup_time,return_date,return_time,days,total,currency,status,created_at FROM bookings";
const totals=()=>({companies:db.prepare("SELECT count(*) AS n FROM companies").get().n,cars:db.prepare("SELECT count(*) AS n FROM cars").get().n,pending:db.prepare("SELECT count(*) AS n FROM bookings WHERE status='pending'").get().n,confirmed:db.prepare("SELECT count(*) AS n FROM bookings WHERE status='confirmed'").get().n});
function dateRange(obj){
  const p={pickupDate:obj.pickupDate,pickupTime:obj.pickupTime||"10:00",returnDate:obj.returnDate,returnTime:obj.returnTime||"10:00"};
  const r=rentalRange(p);if(!r||p.pickupDate<new Date().toISOString().slice(0,10))fail(400,"اختر تواريخ صحيحة (من يوم إلى 90 يوماً).");
  return {...p,...r};
}
function blocked(carId,r){
  const existing=db.prepare("SELECT pickup_date,pickup_time,return_date,return_time FROM bookings WHERE car_id=? AND status='confirmed'").all(carId);
  return existing.some(b=>intersects(bookingBounds({pickupDate:b.pickup_date,pickupTime:b.pickup_time,returnDate:b.return_date,returnTime:b.return_time}),r));
}
function setBooking(id,next,ownerId=null){
  enumVal(next,["confirmed","cancelled","completed"],"حالة غير صالحة.");
  const b=db.prepare("SELECT id,company_id,status FROM bookings WHERE id=?").get(id);
  if(!b||(ownerId!==null&&b.company_id!==ownerId))fail(404,"الحجز غير موجود.");
  const valid={pending:["confirmed","cancelled"],confirmed:["completed","cancelled"],cancelled:[],completed:[]};
  if(!valid[b.status]?.includes(next))fail(409,"الانتقال إلى هذه الحالة غير مسموح.");
  db.prepare("UPDATE bookings SET status=? WHERE id=?").run(next,id);
}
function carInput(d){
  return {name:txt(d.name,"أدخل اسم السيارة"),category:enumVal(d.category,["economy","compact","suv","luxury","van","pickup"],"فئة غير صالحة."),price:int(d.price,"سعر غير صالح.",1,10000000),transmission:enumVal(d.transmission,["manual","automatic"],"ناقل حركة غير صالح."),seats:int(d.seats,"عدد مقاعد غير صالح.",1,12),description:txt(d.description??"","وصف غير صالح.",400,0)};
}
function addCar(companyId,d){
  const c=db.prepare("SELECT id,status,subscription_expires_at FROM companies WHERE id=?").get(companyId);
  if(!c||!["pending","approved"].includes(c.status))fail(409,"الشركة غير متاحة.");
  const v=carInput(d), limit=db.prepare("SELECT free_car_limit FROM platform_settings WHERE id=1").get()?.free_car_limit??3;
  if(!(c.subscription_expires_at>now())&&db.prepare("SELECT count(*) AS n FROM cars WHERE company_id=?").get(companyId).n>=limit)fail(409,"تم بلوغ حد السيارات للباقة المجانية.");
  return Number(db.prepare("INSERT INTO cars(company_id,name,category,daily_price,transmission,seats,description,available,created_at) VALUES(?,?,?,?,?,?,?,?,?)").run(companyId,v.name,v.category,v.price,v.transmission,v.seats,v.description,c.status==="approved"?1:0,now()).lastInsertRowid);
}
function editCar(id,d,companyId=null){
  const found=db.prepare("SELECT id,company_id,available FROM cars WHERE id=?").get(id);
  if(!found||(companyId!==null&&found.company_id!==companyId))fail(404,"السيارة غير موجودة.");
  const c=db.prepare("SELECT status FROM companies WHERE id=?").get(found.company_id);
  const v=carInput(d);
  if(typeof d.available!=="boolean")fail(400,"اختر حالة العرض.");
  if(d.available&&c?.status!=="approved")fail(409,"لا يمكن نشر سيارة لشركة غير معتمدة.");
  if(!d.available&&db.prepare("SELECT 1 FROM bookings WHERE car_id=? AND status='confirmed'").get(id))fail(409,"هذه السيارة لها حجز مؤكد؛ لا يمكن إيقاف عرضها.");
  db.prepare("UPDATE cars SET name=?,category=?,daily_price=?,transmission=?,seats=?,description=?,available=? WHERE id=?").run(v.name,v.category,v.price,v.transmission,v.seats,v.description,d.available?1:0,id);
}
const has=(a,scope)=>hasPermission(a.role,scope);
const files=new Map([["/","index.html"],["/admin","admin.html"],["/company","company.html"],["/styles.css","styles.css"],["/app.js","app.js"]]);
const mimes={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8"};
const server=createServer(async(req,res)=>{
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("X-Frame-Options","DENY");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("Permissions-Policy","camera=(), microphone=(), geolocation=()");
  res.setHeader("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'");
  if(secure)res.setHeader("Strict-Transport-Security","max-age=31536000");
  try{
    const u=new URL(req.url,"http://localhost"), path=u.pathname, method=req.method, post=method==="POST";
    if(method==="GET"&&path==="/healthz"){db.prepare("SELECT 1").get();return json(res,200,{ok:true})}
    if(method==="GET"&&files.has(path)){let file=files.get(path), ext=file.slice(file.lastIndexOf("."));res.writeHead(200,{"Content-Type":mimes[ext],"Cache-Control":"no-store"});return res.end(readFileSync(join(root,"public",file)))}
    if(!path.startsWith("/api/"))fail(404,"الصفحة غير موجودة.");
    if(post)originOk(req);
    const d=post?await body(req):null;
    if(method==="GET"&&path==="/api/public/catalog"){
      const rows=db.prepare(publicCarSql+" ORDER BY c.daily_price,c.id").all();
      let result=rows.filter(c=>(!u.searchParams.get("city")||c.city.includes(u.searchParams.get("city")))&&(!u.searchParams.get("q")||(c.name+" "+c.company_name).toLowerCase().includes(u.searchParams.get("q").toLowerCase()))&&(!u.searchParams.get("category")||c.category===u.searchParams.get("category")));
      if(u.searchParams.get("pickupDate")||u.searchParams.get("returnDate")){const r=dateRange(Object.fromEntries(u.searchParams));result=result.filter(c=>!blocked(c.id,r))}
      return json(res,200,{demo,cars:result,cities:[...new Set(rows.map(c=>c.city))].sort()});
    }
    if(post&&path==="/api/public/book"){
      rate("book:"+req.socket.remoteAddress,30,3600000);
      if(demo&&d.demoConsent!==true)fail(400,"هذه نسخة تجريبية؛ أكد أنك تستعمل بيانات اختبارات فقط.");
      const r=dateRange(d), id=int(d.carId,"رقم سيارة غير صالح"),name=txt(d.name,"أدخل اسمك"),tel=phone(d.phone),tracking=token();
      const result=transaction(db,()=>{
        const car=db.prepare(publicCarSql+" AND c.id=?").get(id);
        if(!car||blocked(id,r))fail(409,"هذه السيارة غير متوفرة للفترة المحددة.");
        const subtotal=car.daily_price*r.days;
        const b=db.prepare(`INSERT INTO bookings(car_id,company_id,car_name,company_name,customer_name,phone,pickup_date,pickup_time,return_date,return_time,days,daily_price,subtotal,total,currency,status,tracking_hash,created_at)
          VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?)`).run(id,car.company_id,car.name,car.company_name,name,tel,r.pickupDate,r.pickupTime,r.returnDate,r.returnTime,r.days,car.daily_price,subtotal,subtotal,car.currency,digest(tracking),now());
        return {id:Number(b.lastInsertRowid),total:subtotal,currency:car.currency,tracking,status:"pending"};
      });
      return json(res,201,result);
    }
    if(post&&path==="/api/public/track"){
      rate("track:"+req.socket.remoteAddress,40);
      if(typeof d.code!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(d.code))fail(404,"رمز المتابعة غير صالح.");
      const b=db.prepare("SELECT id,car_name,company_name,pickup_date,return_date,total,currency,status FROM bookings WHERE tracking_hash=?").get(digest(d.code));
      if(!b)fail(404,"رمز المتابعة غير صالح.");
      return json(res,200,{booking:b});
    }
    for(const [prefix,kind] of [["/api/admin","staff"],["/api/company","company"]]){
      if(post&&path===prefix+"/login"){
        const ident=normalizeEmail(d.email);const password=typeof d.password==="string"?d.password:"";
        rate("login:"+kind+":"+ident);rate("login-ip:"+kind+":"+req.socket.remoteAddress,80);
        const a=kind==="staff"?db.prepare("SELECT id,password_hash,state FROM portable_staff WHERE email=?").get(ident):db.prepare("SELECT id,password_hash,status FROM companies WHERE lower(trim(email))=? AND status IN ('pending','approved')").get(ident);
        const valid=await verifyPassword(password,a?.password_hash);
        if(!valid||!(kind==="staff"?a?.state==="active":["pending","approved"].includes(a?.status)))fail(401,"بيانات الدخول غير صحيحة أو الحساب غير متاح.");
        logout(req,res,kind);sessionCookie(res,kind,a.id);return json(res,200,{ok:true});
      }
      if(post&&path===prefix+"/logout"){logout(req,res,kind);return json(res,200,{ok:true})}
    }
    if(post&&path==="/api/admin/activate"){
      rate("activate:"+req.socket.remoteAddress,30);
      if(typeof d.code!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(d.code))fail(400,"رابط الدعوة غير صالح أو منتهي.");
      const hash=digest(d.code), pass=pwd(d.password);
      const invite=()=>db.prepare("SELECT i.staff_id FROM portable_staff_invites i JOIN portable_staff s ON s.id=i.staff_id WHERE i.token_hash=? AND i.used_at IS NULL AND i.expires_at>? AND s.state='invited'").get(hash,now());
      if(!invite())fail(400,"رابط الدعوة غير صالح أو منتهي.");
      const passwordHash=await hashPassword(pass);
      const id=transaction(db,()=>{const i=invite();if(!i)fail(400,"رابط الدعوة استُخدم أو انتهت صلاحيته.");
        db.prepare("UPDATE portable_staff SET password_hash=?,state='active' WHERE id=?").run(passwordHash,i.staff_id);
        db.prepare("UPDATE portable_staff_invites SET used_at=? WHERE staff_id=? AND used_at IS NULL").run(now(),i.staff_id);audit(db,i.staff_id,"staff.activate","staff",i.staff_id);return i.staff_id});
      sessionCookie(res,"staff",id);return json(res,200,{ok:true});
    }
    if(method==="GET"&&path==="/api/admin/me"){
      const a=session(req,"staff");if(!a)fail(401,"سجّل الدخول.");return json(res,200,{user:a,scopes:roles[a.role],demo});
    }
    if(method==="GET"&&path==="/api/admin/dashboard"){
      const a=staff(req,"overview"), payload={user:a,scopes:roles[a.role],stats:totals(),demo};
      if(has(a,"companies:read"))payload.companies=db.prepare(companySql+" ORDER BY id").all();
      if(has(a,"cars:read"))payload.cars=db.prepare(adminCarSql+" ORDER BY c.id").all();
      if(has(a,"bookings:read"))payload.bookings=db.prepare(bookingSql+" ORDER BY id DESC LIMIT 200").all();
      if(has(a,"staff")){payload.staff=db.prepare("SELECT id,email,name,role,state,created_at FROM portable_staff ORDER BY id").all();payload.assignableRoles=rolesUi();}
      if(has(a,"audit"))payload.audit=db.prepare("SELECT a.action,a.target_type,a.target_id,a.created_at,s.name AS actor FROM portable_audit a JOIN portable_staff s ON s.id=a.staff_id ORDER BY a.id DESC LIMIT 100").all();
      return json(res,200,payload);
    }
    if(post&&path==="/api/admin/staff/invite"){
      const a=staff(req,"staff"),e=email(d.email),name=txt(d.name,"أدخل الاسم"),role=enumVal(d.role,assignableRoles,"اختر صلاحية مسموحة."),code=token();
      const id=transaction(db,()=>{
        if(db.prepare("SELECT 1 FROM portable_staff WHERE email=?").get(e))fail(409,"هذا البريد له حساب إدارة بالفعل.");
        const id=Number(db.prepare("INSERT INTO portable_staff(email,name,role,state,created_at) VALUES(?,?,?,'invited',?)").run(e,name,role,now()).lastInsertRowid);
        db.prepare("INSERT INTO portable_staff_invites(token_hash,staff_id,expires_at) VALUES(?,?,?)").run(digest(code),id,now()+24*3600000);
        audit(db,a.id,"staff.invite","staff",id);return id;});
      return json(res,201,{id,inviteCode:code,expiresInHours:24});
    }
    if(post&&path==="/api/admin/staff/reissue"){
      const a=staff(req,"staff"), id=int(d.id,"رقم غير صالح"), code=token();
      transaction(db,()=>{
        const target=db.prepare("SELECT id,role,state FROM portable_staff WHERE id=?").get(id);
        if(!target||target.role==="owner"||target.state!=="invited")fail(409,"هذا الحساب لا ينتظر دعوة.");
        db.prepare("UPDATE portable_staff_invites SET used_at=? WHERE staff_id=? AND used_at IS NULL").run(now(),id);
        db.prepare("INSERT INTO portable_staff_invites(token_hash,staff_id,expires_at) VALUES(?,?,?)").run(digest(code),id,now()+24*3600000);audit(db,a.id,"staff.reissue","staff",id)
      });return json(res,200,{inviteCode:code,expiresInHours:24});
    }
    if(post&&path==="/api/admin/staff/change"){
      const a=staff(req,"staff"), id=int(d.id,"رقم غير صالح"),role=enumVal(d.role,assignableRoles,"اختر صلاحية مسموحة."),state=enumVal(d.state,["active","disabled","invited"],"حالة غير مسموحة.");
      transaction(db,()=>{
        const target=db.prepare("SELECT id,role,state,password_hash FROM portable_staff WHERE id=?").get(id);
        if(!target||target.role==="owner"||state==="active"&&!target.password_hash||state==="invited"&&target.state!=="invited")fail(403,"تغيير الحساب غير مسموح.");
        db.prepare("UPDATE portable_staff SET role=?,state=? WHERE id=?").run(role,state,id);
        db.prepare("DELETE FROM portable_sessions WHERE kind='staff' AND account_id=?").run(id);
        if(state!=="invited")db.prepare("UPDATE portable_staff_invites SET used_at=? WHERE staff_id=? AND used_at IS NULL").run(now(),id);
        audit(db,a.id,"staff.change","staff",id);
      });return json(res,200,{ok:true});
    }
    if(post&&path==="/api/admin/companies/status"){
      const a=staff(req,"companies:write"),id=int(d.id,"رقم شركة غير صالح."),status=enumVal(d.status,["approved","suspended","rejected"],"حالة غير صالحة.");
      transaction(db,()=>{if(!db.prepare("SELECT id FROM companies WHERE id=?").get(id))fail(404,"الشركة غير موجودة.");
        db.prepare("UPDATE companies SET status=? WHERE id=?").run(status,id);
        if(status!=="approved")db.prepare("DELETE FROM portable_sessions WHERE kind='company' AND account_id=?").run(id);
        audit(db,a.id,"company."+status,"company",id);});
      return json(res,200,{ok:true});
    }
    if(post&&path==="/api/admin/cars/add"){
      const a=staff(req,"cars:write"),id=int(d.companyId,"رقم شركة غير صالح.");
      const carId=transaction(db,()=>{const n=addCar(id,d);audit(db,a.id,"car.add","car",n);return n});return json(res,201,{id:carId});
    }
    if(post&&path==="/api/admin/cars/edit"){
      const a=staff(req,"cars:write"),id=int(d.id,"رقم غير صالح.");
      transaction(db,()=>{editCar(id,d);audit(db,a.id,"car.edit","car",id)});return json(res,200,{ok:true});
    }
    if(post&&path==="/api/admin/bookings/status"){
      const a=staff(req,"bookings:write"),id=int(d.id,"رقم الحجز غير صالح.");
      transaction(db,()=>{setBooking(id,d.status);audit(db,a.id,"booking."+d.status,"booking",id)});return json(res,200,{ok:true});
    }
    if(post&&path==="/api/company/register"){
      rate("register:"+req.socket.remoteAddress,10,3600000);
      if(demo&&d.demoConsent!==true)fail(400,"أكد استخدام بيانات تجريبية فقط.");
      const values=[txt(d.name,"أدخل اسم الشركة"),txt(d.ownerName,"أدخل اسم المسؤول"),txt(d.city,"أدخل المدينة"),enumVal(d.country,["DZ","FR","TN","MA","ES","AE","SA","GB","US"],"اختر البلد"),enumVal(d.currency,["DZD","EUR","USD","TND","MAD","AED","SAR","GBP"],"اختر العملة"),phone(d.phone),email(d.email)];
      rate("signup:"+values[6],3,3600000);
      const hash=await hashPassword(pwd(d.password));
      const id=transaction(db,()=>Number(db.prepare("INSERT INTO companies(name,owner_name,city,country,currency,phone,email,password_hash,password_salt,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,'pending',?)").run(...values,hash,"",now()).lastInsertRowid));
      sessionCookie(res,"company",id);return json(res,201,{ok:true});
    }
    if(method==="GET"&&path==="/api/company/dashboard"){
      const a=agency(req);return json(res,200,{company:a,demo,cars:db.prepare(adminCarSql+" WHERE c.company_id=? ORDER BY c.id").all(a.id),bookings:db.prepare(bookingSql+" WHERE company_id=? ORDER BY id DESC LIMIT 200").all(a.id)});
    }
    if(post&&path==="/api/company/cars/add"){
      const a=agency(req),id=transaction(db,()=>addCar(a.id,d));return json(res,201,{id});
    }
    if(post&&path==="/api/company/cars/edit"){
      const a=agency(req),id=int(d.id,"رقم سيارة غير صالح.");
      transaction(db,()=>editCar(id,d,a.id));return json(res,200,{ok:true});
    }
    if(post&&path==="/api/company/bookings/status"){
      const a=agency(req),id=int(d.id,"رقم الحجز غير صالح.");
      if(a.status!=="approved")fail(403,"الشركة غير معتمدة.");
      transaction(db,()=>setBooking(id,d.status,a.id));return json(res,200,{ok:true});
    }
    fail(404,"المسار غير موجود.");
  }catch(e){
    if(res.headersSent){res.end();return}
    if(e.status)return json(res,e.status,{error:e.message});
    const message=String(e.message||"");
    if(message.includes("KIRAA_BOOKING_OVERLAP"))return json(res,409,{error:"السيارة محجوزة بالفعل خلال هذه الفترة."});
    if(message.includes("KIRAA_CAR_UNAVAILABLE"))return json(res,409,{error:"السيارة أو الشركة غير متوفرة."});
    if(message.includes("KIRAA_DUPLICATE_COMPANY")||message.includes("UNIQUE constraint failed"))return json(res,409,{error:"يوجد سجل مطابق؛ تحقق من البيانات."});
    console.error("Request failed:",e.code||e.name||"Error");return json(res,500,{error:"تعذر إكمال الطلب. حاول لاحقاً."});
  }
});
server.requestTimeout=30000;server.headersTimeout=10000;
server.listen(Number(process.env.PORT||8080),process.env.HOST||"0.0.0.0",()=>console.log("KRAA CAR listening "+server.address().port+" ("+(demo?"test data":"empty data")+")"));
process.on("SIGTERM",()=>server.close(()=>{db.close();process.exit(0)}));
