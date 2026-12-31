// A draft only crosses the sign-in redirect in the same browser tab.
const storageKey='dialect-china.contribution.v1';
const day=24*60*60*1000;

async function drafts(mode,apply){
 const db=await new Promise((resolve,reject)=>{
  const request=indexedDB.open('dialect-china-contributions',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('drafts');
  request.onerror=()=>reject(request.error);
  request.onsuccess=()=>resolve(request.result);
 });
 try{
  return await new Promise((resolve,reject)=>{
   const tx=db.transaction('drafts',mode);
   const result=apply(tx.objectStore('drafts'));
   tx.onabort=()=>reject(tx.error);
   tx.oncomplete=()=>resolve(result?.result);
  });
 }finally{db.close()}
}

// The database only holds ciphertext. This tab holds the key, never sent to the server.
const secretKey=storageKey+'.key';
const encoder=new TextEncoder();
const decoder=new TextDecoder();
async function localKey(create){
 let encoded=sessionStorage.getItem(secretKey);
 if(!encoded){
  if(!create)return null;
  encoded=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
  sessionStorage.setItem(secretKey,encoded);
 }
 const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
 return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
}
export async function rememberDraft({file,fields,prompt,requestKey}){
 const key=sessionStorage.getItem(storageKey)||crypto.randomUUID();
 const secret=await localKey(true);
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const details={};
 for(const name of ['region','language','voice','category','title','nickname','meaning']){
  if(typeof fields[name]==='string')details[name]=fields[name];
 }
 const type=file?.type||'';
 const ext=(file?.name||'').match(/\.(?:mp3|m4a|wav|ogg|opus|webm)$/i)?.[0]||'';
 const header=encoder.encode(JSON.stringify({fields:details,prompt,requestKey,type,ext}));
 const raw=await new Blob([header,file||'']).arrayBuffer();
 const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},secret,raw);
 await drafts('readwrite',store=>store.put({iv,data,headerSize:header.byteLength,expires:Date.now()+day},key));
 sessionStorage.setItem(storageKey,key);
}
export async function readDraft(){
 const key=sessionStorage.getItem(storageKey);
 const saved=await drafts('readwrite',store=>{
  store.openCursor().onsuccess=event=>{
   const cursor=event.target.result;
   if(!cursor)return;
   if(!cursor.value.iv||cursor.value.expires<Date.now())cursor.delete();
   cursor.continue();
  };
  if(key)return store.get(key);
 });
 if(!saved?.iv||saved.expires<Date.now())return;
 const secret=await localKey(false);
 if(!secret)return;
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:saved.iv},secret,saved.data);
 const {fields,prompt,requestKey,type,ext}=JSON.parse(decoder.decode(bytes.slice(0,saved.headerSize)));
 const file=bytes.byteLength>saved.headerSize?new File([bytes.slice(saved.headerSize)],'家乡录音'+ext,{type}):null;
 return {fields,prompt,requestKey,file,expires:saved.expires};
}
export async function forgetDraft(){
 const key=sessionStorage.getItem(storageKey);
 sessionStorage.removeItem(storageKey);
 sessionStorage.removeItem(secretKey);
 if(key)await drafts('readwrite',store=>store.delete(key));
}

const questions=[
 ['home','daily','你们那里，怎么喊人回家吃饭？','想一想小时候，家里人会怎么喊你。'],
 ['rain','daily','快下雨了，怎么喊人收衣服？','想象隔壁阳台上，还晾着一床被子。'],
 ['meal','daily','撞见老邻居，第一句会说啥？','照平时的语速说两句，带上对方的回答。'],
 ['motto','classic','长辈常挂在嘴边的是哪句老话？','带上熟悉的口头禅，模仿一下当时的语气。'],
 ['guest','classic','亲戚要走了，家里人怎么挽留？','学一学长辈最常说的那句话。'],
 ['tease','roast','损一句老朋友，你会怎么说？','用家乡话逗逗熟人，顺便讲讲这话有多重。'],
 ['slow','roast','朋友又迟到，你怎么数落他？','想想等了半天，终于见着人时的第一句话。'],
 ['street','other','集市上，最熟悉的吆喝是哪声？','把调子也唱出来，留下街头的声音。'],
 ['free','other','想给家乡留下一句什么话？','说一句你想让外地朋友听到的家乡话。']
];
const jiangling=[
 ['shao','roast','“强个苕”，你家里会这么说吗？','马家寨乡有这个说法。换成你自己的口气，说说会怎么用。'],
 ['lazy','roast','江陵人怎么说“好懒神”？','想想是谁在说这话，带上前后半句。']
];
export function homePrompts(region,counts){
 const all=region==='荆州·江陵'?[...jiangling,...questions]:questions.slice();
 if(!region||!counts||region==='荆州·江陵')return all;
 // Prefer underrepresented categories without treating a static snapshot as a live count.
 const tags=['daily','classic','roast'];
 const first=tags.reduce((a,b)=>counts[b]<counts[a]?b:a);
 if(counts[first]<3){
  const index=all.findIndex(row=>row[1]===first);
  all.unshift(...all.splice(index,1));
 }
 return all;
}

export function drawScope(canvas){
 const context=canvas.getContext('2d');
 let audio,frame;
 const {width,height}=canvas;
 function draw(data){
  context.clearRect(0,0,width,height);
  context.fillStyle='#829e79';
  for(let i=0;i<65;i++){
   const tick=i%8===0?13:6;
   context.fillRect(i*10,0,2,tick);
   context.fillRect(i*10,height-tick,2,tick);
  }
  context.beginPath();
  context.strokeStyle='#ffca55';
  context.lineWidth=2.5;
  if(data){
   data.forEach((n,i)=>context.lineTo(i*width/(data.length-1),height/2+(n-128)*height/210));
  }else{
   context.moveTo(0,height/2);context.lineTo(width,height/2);
  }
  context.stroke();
 }
 function reset(){
  cancelAnimationFrame(frame);
  audio?.close().catch(()=>{});audio=null;
  draw();
 }
 draw();
 return {reset,start(stream){
  try{
   audio=new AudioContext();
   const analyser=audio.createAnalyser();
   analyser.fftSize=512;
   audio.createMediaStreamSource(stream).connect(analyser);
   const bytes=new Uint8Array(analyser.fftSize);
   const update=()=>{analyser.getByteTimeDomainData(bytes);draw(bytes);frame=requestAnimationFrame(update)};
   update();
  }catch{reset()}
 }};
}
