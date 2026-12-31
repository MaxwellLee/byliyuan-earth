// Only a public, anonymous client configuration belongs on this static host.
import {rpc,publicClient} from './dialect-config.js';
const keyName='dialect.guest.v1', adminName='dialect.review.v1';
const guestLifetime=180*86400000;
export const online=!!(rpc&&publicClient);
export const pendingMessage='投稿通道还没开放，录好后请先下载保存。';
function guest(create=false){
 let item;
 try{item=JSON.parse(localStorage.getItem(keyName))}catch{}
 if(item?.expires>Date.now()&&/^[0-9a-f]{64}$/.test(item.token))return item.token;
 if(!create)return '';
 const value=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');
 try{localStorage.setItem(keyName,JSON.stringify({token:value,expires:Date.now()+guestLifetime}))}
 catch{throw Error('请允许本机保存投稿凭证，或先下载原录音。')}
 if(guest()!==value)throw Error('浏览器没有保存投稿凭证。');
 return value;
}
function admin(){
 try{return sessionStorage.getItem(adminName)||''}catch{return ''}
}
export function signOut(){sessionStorage.removeItem(adminName);location.reload()}
export async function signIn(file){
 if(!file||file.size>200)throw Error('请选择审核凭证文件。');
 const proof=(await file.text()).trim();
 if(!/^[0-9a-f]{64}$/.test(proof)||!(await call('session',{},proof)).admin)throw Error('凭证无效。');
 sessionStorage.setItem(adminName,proof);location.reload();
}
async function call(op,data={},proof=''){
 if(!online)throw Error(pendingMessage);
 const payload={op,data,guest:guest(['vote','submit'].includes(op)),admin:proof||(['session','moderation','moderate','audio'].includes(op)?admin():'')};
 const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),op==='feed'?4500:30000);
 try{
  const res=await fetch(rpc,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:ctl.signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+publicClient},body:JSON.stringify({payload})});
  if(!res.ok)throw Error();
  const result=await res.json();
  if(!result||typeof result!=='object'||Array.isArray(result))throw Error();
  if(result.error)throw Object.assign(Error(result.error),{status:result.status||400});
  if(op==='submit' && payload.guest){
   // Never overwrite a different identity created in another tab during an upload.
   try{
    const current=JSON.parse(localStorage.getItem(keyName));
    if(current?.token===payload.guest) localStorage.setItem(keyName,JSON.stringify({token:payload.guest,expires:Date.now()+guestLifetime}));
   }catch{} // A successful upload must not be retried because storage became unavailable.
  }
  return result;
 }catch(e){if(e.status)throw e;throw Error('暂时连不上乡音台，请稍后再试。')}
 finally{clearTimeout(timeout)}
}
function base64(file){
 return new Promise((resolve,reject)=>{
 const reader=new FileReader();reader.onerror=()=>reject(Error('录音读取失败'));
 reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(file);
 });
}
export async function communityRequest(path,options={}){
 const url=new URL(path,location.origin);
 let op=url.pathname.slice(1);
 const post=options.method==='POST';
 if(op==='guest'){guest(true);return {guest:true}}
 if(op==='session'){
  const a=admin();const isAdmin=!!a&&!!(await call('session')).admin;
  return {guest:!!guest(),admin:isAdmin,signedIn:isAdmin};
 }
 if(!online){
  if(op==='feed')return {clips:[],hidden:[]};
  throw Error(pendingMessage);
 }
 let data=Object.fromEntries(url.searchParams);
 if(post&&op==='submissions'){
  data=Object.fromEntries(options.body);
  const file=data.audio;
  if(!file||file.size>3145728)throw Error('单段录音最多 3 MB。');
  data.mime=file.type.split(';')[0];data.audio=await base64(file);op='submit';
 }else if(post){
  data=JSON.parse(options.body);
  if(op==='votes')op='vote';
  if(op==='moderation')op='moderate';
 }
 const result=await call(op,data);
 for(const r of [...(result.clips||[]),...(result.flagged||[])]){
   if(!r.audio&&r.id)r.audio='ugc:'+r.id;
 }
 return result;
}
export async function voiceURL(value){
 if(!value.startsWith('ugc:'))return value;
 const {mime,base64}=await call('audio',{id:value.slice(4)});
 if(!/^audio\/(mpeg|mp3|mp4|x-m4a|wav|x-wav|webm|ogg|aac)$/.test(mime)||!base64)throw Error('录音格式不支持');
 const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
 return URL.createObjectURL(new Blob([bytes],{type:mime}));
}
export function releaseVoice(a){
 const old=a.getAttribute('src');
 if(old?.startsWith('blob:'))URL.revokeObjectURL(old);
}
