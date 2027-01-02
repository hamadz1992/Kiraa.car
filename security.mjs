import { randomBytes, createHash, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
const scrypt=promisify(scryptCb);
const options={N:32768,r:8,p:1,maxmem:64*1024*1024};
export const token=()=>randomBytes(32).toString("base64url");
export const digest=value=>createHash("sha256").update(value,"utf8").digest("hex");
export const normalizeEmail=value=>typeof value==="string"?value.trim().toLowerCase():"";
export const validEmail=value=>typeof value==="string"&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
export const validPassword=value=>typeof value==="string"&&value.length>=12&&Buffer.byteLength(value)<=256;
export async function hashPassword(password){
  if(!validPassword(password)) throw new Error("كلمة المرور يجب أن تكون 12 حرفاً على الأقل.");
  const salt=randomBytes(16).toString("hex");
  const derived=await scrypt(password,salt,64,options);
  return "scrypt$"+salt+"$"+derived.toString("hex");
}
const DUMMY="scrypt$00000000000000000000000000000000$"+"0".repeat(128);
export async function verifyPassword(password,encoded){
  if(typeof password!=="string"||Buffer.byteLength(password)>256)return false;
  const wellFormed=/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(encoded??"");
  const [,salt,expected]=(wellFormed?encoded:DUMMY).split("$");
  const actual=await scrypt(password,salt,64,options);
  return timingSafeEqual(actual,Buffer.from(expected,"hex"))&&wellFormed;
}
export const roles={
  owner:["staff","audit","overview","companies:read","companies:write","cars:read","cars:write","bookings:read","bookings:write"],
  operations:["overview","companies:read","companies:write","cars:read","cars:write","bookings:read","bookings:write"],
  bookings:["overview","bookings:read","bookings:write"],
  catalog:["overview","companies:read","cars:read","cars:write"],
  viewer:["overview"]
};
export const hasPermission=(role,scope)=>Object.hasOwn(roles,role)&&roles[role].includes(scope);
export const assignableRoles=Object.keys(roles).filter(role=>role!=="owner");
export function cookie(req,name){const parts=(req.headers.cookie||"").split(";");for(const p of parts){const [key,...v]=p.trim().split("=");if(key===name)return v.join("=")}return ""}
