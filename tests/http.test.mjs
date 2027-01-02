import test from "node:test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {mkdtemp,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
const secret=()=>randomBytes(18).toString("base64url")+"!Aa";
const ownerEmail="qa-owner@example.invalid", ownerPassword=secret();
const day=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
test("Standalone HTTP integration: access, invitations, bookings, agencies and persistence",async t=>{
 const dir=await mkdtemp(join(tmpdir(),"kiraa-test-"));let child,base;let stderr="";
 async function launch(){stderr="";child=spawn(process.execPath,["server.mjs"],{cwd:new URL("..",import.meta.url),env:{...process.env,DATA_DIR:dir,APP_ORIGIN:"",RAILWAY_PUBLIC_DOMAIN:"",NODE_ENV:"test",HOST:"127.0.0.1",PORT:"0",KIRAA_DEMO:"1",KIRAA_OWNER_EMAIL:ownerEmail,KIRAA_OWNER_PASSWORD:ownerPassword},stdio:["ignore","pipe","pipe"]});child.stderr.on("data",c=>stderr+=c);await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error("startup timeout: "+stderr)),8000);child.stdout.on("data",c=>{const hit=String(c).match(/listening (\d+)/);if(hit){clearTimeout(timeout);base="http://127.0.0.1:"+hit[1];resolve()}});child.once("exit",code=>{clearTimeout(timeout);reject(new Error("Startup exited "+code+" "+stderr))});child.once("error",reject)})}
 async function stop(){if(child&&child.exitCode===null){const done=new Promise(r=>child.once("exit",r));child.kill("SIGTERM");await done}}
 t.after(async()=>{await stop();await rm(dir,{recursive:true,force:true})});
 await launch();
 async function req(path,body,cookie="",expect=200,origin=base){const headers={};if(cookie)headers.Cookie=cookie;const opts={headers};if(body!==undefined){Object.assign(headers,{"Content-Type":"application/json",Origin:origin});opts.method="POST";opts.body=JSON.stringify(body)}const res=await fetch(base+path,opts);const raw=await res.text();assert.equal(res.status,expect,path+" "+raw+" "+stderr);let result;try{result=JSON.parse(raw)}catch{result=raw}return {data:result,cookie:res.headers.get("set-cookie")?.split(";")[0]||"",headers:res.headers}}
 let owner,viewer,booker,company,otherCompany,inviteId,bookId,carId,track,companyId,ownCar;
 await t.test("public page independent; private API isolated",async()=>{
   const pub=await req("/");assert.match(pub.data,/data-page="public"/);assert.doesNotMatch(pub.data,/href="\/admin"/);assert.match((await req("/admin")).data,/data-page="admin"/);assert.match((await req("/company")).data,/data-page="company"/);await req("/api/admin/dashboard",undefined,"",401);await req("/api/company/dashboard",undefined,"",401);const c=(await req("/api/public/catalog")).data;assert.equal(c.demo,true);assert.equal(c.cars.length,4);assert(!("phone" in c.cars[0]));carId=c.cars[0].id;assert.equal((await req("/healthz")).data.ok,true);
 });
 await t.test("owner authentication, invalid credentials, CSRF",async()=>{
   await req("/api/admin/login",{email:ownerEmail,password:"incorrect"},"",401);
   await req("/api/admin/login",{email:ownerEmail,password:ownerPassword},"",403,"https://outside.invalid");
   const login=await req("/api/admin/login",{email:ownerEmail,password:ownerPassword});owner=login.cookie;assert.match(login.headers.get("set-cookie"),/HttpOnly; SameSite=Strict/);
   const d=(await req("/api/admin/dashboard",undefined,owner)).data;assert.equal(d.user.role,"owner");assert.equal(d.stats.cars,4);assert.equal(d.staff.length,1);assert.doesNotMatch(JSON.stringify(d),/password_hash|token_hash/);await req("/api/admin/staff/change",{id:d.user.id,role:"viewer",state:"disabled"},owner,403);
 });
 await t.test("single-use invitation, least privilege, revoke on role change and disable",async()=>{
   const v=await req("/api/admin/staff/invite",{email:"qa-view@example.invalid",name:"Test viewer",role:"viewer"},owner,201);inviteId=v.data.id;const password=secret();
   const re=await req("/api/admin/staff/reissue",{id:inviteId},owner);
   await req("/api/admin/activate",{code:v.data.inviteCode,password},"",400);
   viewer=(await req("/api/admin/activate",{code:re.data.inviteCode,password})).cookie;
   await req("/api/admin/activate",{code:re.data.inviteCode,password},"",400);
   const d=(await req("/api/admin/dashboard",undefined,viewer)).data;
   assert.deepEqual(d.scopes,["overview"]);for(const k of ["bookings","staff","cars","companies","audit"])assert(!(k in d));
   await req("/api/admin/staff/invite",{email:"fake@example.invalid",name:"QA",role:"viewer"},viewer,403);
   await req("/api/admin/staff/change",{id:inviteId,role:"catalog",state:"active"},owner);
   await req("/api/admin/dashboard",undefined,viewer,401);
   viewer=(await req("/api/admin/login",{email:"qa-view@example.invalid",password})).cookie;
   const catalog=(await req("/api/admin/dashboard",undefined,viewer)).data;assert(catalog.cars);assert(!("bookings" in catalog));
   await req("/api/admin/staff/change",{id:inviteId,role:"catalog",state:"disabled"},owner);
   await req("/api/admin/dashboard",undefined,viewer,401);await req("/api/admin/login",{email:"qa-view@example.invalid",password},"",401);
   const b=await req("/api/admin/staff/invite",{email:"qa-book@example.invalid",name:"Test bookings",role:"bookings"},owner,201);booker=(await req("/api/admin/activate",{code:b.data.inviteCode,password:secret()})).cookie;
   const scoped=(await req("/api/admin/dashboard",undefined,booker)).data;assert(scoped.bookings);assert(!("companies" in scoped));assert(!("staff" in scoped));
   await req("/api/admin/companies/status",{id:1,status:"suspended"},booker,403);
 });
 await t.test("booking dates, price, private tracking, overlap and transitions",async()=>{
   const form={carId,name:"QA customer",phone:"+12025550100",pickupDate:day(5),pickupTime:"10:00",returnDate:day(7),returnTime:"10:00",demoConsent:true};
   await req("/api/public/book",{...form,demoConsent:false},"",400);
   await req("/api/public/book",{...form,returnDate:day(4)},"",400);
   const price=(await req("/api/public/catalog")).data.cars.find(c=>c.id===carId).daily_price;
   const first=(await req("/api/public/book",form,"",201)).data;bookId=first.id;track=first.tracking;assert.equal(first.total,price*2);assert.equal(track.length,43);
   const second=(await req("/api/public/book",form,"",201)).data;
   const tracked=(await req("/api/public/track",{code:track})).data.booking;assert.equal(tracked.id,bookId);assert(!("phone" in tracked));assert(!("customer_name" in tracked));
   await req("/api/admin/bookings/status",{id:bookId,status:"confirmed"},booker);
   await req("/api/admin/bookings/status",{id:second.id,status:"confirmed"},booker,409);
   await req("/api/public/book",form,"",409);
   assert(!(await req("/api/public/catalog?pickupDate="+day(5)+"&returnDate="+day(7))).data.cars.find(c=>c.id===carId));
   await req("/api/admin/bookings/status",{id:bookId,status:"confirmed"},booker,409);
 });
 await t.test("agency approval, isolated access, inventory and booking workflow",async()=>{
   const registration={name:"QA Agency",ownerName:"QA",city:"Test City",country:"DZ",currency:"DZD",phone:"+12025550101",email:"qa-agency@example.invalid",password:secret(),demoConsent:true};
   company=(await req("/api/company/register",registration,"",201)).cookie;
   await req("/api/company/register",registration,"",409);
   const d=(await req("/api/company/dashboard",undefined,company)).data;companyId=d.company.id;assert.equal(d.company.status,"pending");assert.equal(d.cars.length,0);
   await req("/api/admin/dashboard",undefined,company,401);
   const v={name:"QA Test Car",category:"economy",price:4200,transmission:"automatic",seats:5,description:"Synthetic test"};
   ownCar=(await req("/api/company/cars/add",v,company,201)).data.id;
   await req("/api/company/cars/edit",{...v,id:ownCar,available:true},company,409);
   await req("/api/admin/companies/status",{id:companyId,status:"approved"},owner);
   await req("/api/company/cars/edit",{...v,id:ownCar,available:true},company);
   assert((await req("/api/public/catalog")).data.cars.find(c=>c.id===ownCar));
   await req("/api/company/cars/edit",{...v,id:carId,available:true},company,404);
   await req("/api/company/bookings/status",{id:bookId,status:"cancelled"},company,404);
   otherCompany=(await req("/api/company/register",{...registration,name:"QA Other",phone:"+12025550102",email:"qa-other@example.invalid",password:secret()},"",201)).cookie;
   await req("/api/company/cars/edit",{...v,id:ownCar,available:true},otherCompany,404);
   await req("/api/admin/companies/status",{id:companyId,status:"suspended"},owner);
   await req("/api/company/dashboard",undefined,company,401);
   assert(!(await req("/api/public/catalog")).data.cars.find(c=>c.id===ownCar));
 });
 await t.test("database persistence after restart",async()=>{
   await stop();await launch();
   const d=(await req("/api/admin/dashboard",undefined,owner)).data;assert(d.companies.find(c=>c.id===companyId&&c.status==="suspended"));assert(d.staff.find(s=>s.id===inviteId&&s.state==="disabled"));assert(d.bookings.find(b=>b.id===bookId&&b.status==="confirmed"));assert(d.audit.some(a=>a.action==="staff.change"));assert.equal((await req("/api/public/track",{code:track})).data.booking.status,"confirmed");
   await req("/api/admin/dashboard",undefined,viewer,401);
 });
});
