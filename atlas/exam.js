// The deck is fully static. Answers and decoded audio live in this tab only.
const $ = id => document.getElementById(id);
function make(tag,text,cls) {
 const node=document.createElement(tag);
 node.textContent=text;
 if(cls)node.className=cls;
 return node;
}
const letters='ABC', cache=new Map();
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const wave=key=>'assets/announcer/'+key+'.wav';
let paper=new URLSearchParams(location.search).get('paper')==='B'?1:0;
let ctx,bank,items,answers,pos,reviewing=false,canAnswer=false,busy=false;
let runId=0,source=null,meter;
const inRoom=()=>!$('room').hidden;

function panel(id) {
 for (const name of ['desk','room','review','report']) $(name).hidden=name!==id;
 if(id!=='report') document.querySelectorAll('#breakdown audio').forEach(a=>a.pause());
 window.scrollTo(0,0);
}
function select(i) {
 paper=i;
 [...$('papers').children].forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
 $('bubble').textContent=i?'听得明白？':'听得懂不？';
 const url=new URL(location.href);
 url.searchParams.set('paper',letters[i]);
 history.replaceState(null,'',url);
}
[...$('papers').children].forEach((button,i)=>button.onclick=()=>select(i));
select(paper);

function prepare() {
 if(!ctx)ctx=new (window.AudioContext||window.webkitAudioContext)();
 return ctx.resume();
}
async function fetchFile(path,format,controller=new AbortController()) {
 const timeout=setTimeout(()=>controller.abort(),37000);
 try{
  const result=await fetch(path,{signal:controller.signal});
  if(!result.ok)throw Error('File unavailable');
  return await result[format]();
 }finally{clearTimeout(timeout)}
}
// The pack is ordered by round, so the sound check and first card are
// playable before the rest of the 2.5 MB response finishes. Keep the bytes
// from the original files for offline replay, independent of AudioContext.
const raw=new Map(), waiters=new Map(), delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let streaming=false,bankRequest;
async function streamDeck() {
 if(streaming||raw.size>=32)return;
 streaming=true;
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),120000);
 try{
  const response=await fetch('assets/exam-voices.pack?v=1231a',{signal:controller.signal,priority:'high'});
  if(!response.ok||!response.body?.getReader)return;
  const reader=response.body.getReader();
  let chunk=new Uint8Array(0);
  const next=async size=>{
   if(!Number.isInteger(size)||size<1||size>524288)throw Error('Invalid pack entry');
   const out=new Uint8Array(size);
   for(let offset=0;offset<size;){
    if(!chunk.length){
     const {done,value}=await reader.read();
     if(done)throw Error('Partial pack');
     chunk=value;
    }
    const used=Math.min(chunk.length,size-offset);
    out.set(chunk.subarray(0,used),offset);
    chunk=chunk.subarray(used);
    offset+=used;
   }
   return out.buffer;
  };
  const length=new DataView(await next(4)).getUint32(0,true);
  const entries=JSON.parse(new TextDecoder().decode(await next(length)));
  if(!Array.isArray(entries)||entries.length!==32)throw Error('Unknown pack');
  for(const [path,size] of entries){
   const bytes=await next(size);
   if(!raw.has(path))raw.set(path,bytes);
   waiters.get(path)?.(bytes);
   waiters.delete(path);
  }
 }catch{
  // Keep completed clips. Unfinished ones have individual static URLs.
  controller.abort();
 }finally{
  clearTimeout(timeout);streaming=false;
  for(const resolve of waiters.values())resolve(null);
  waiters.clear();
 }
}
function questions(){
 return bankRequest??=fetchFile('assets/exam-bank.json?v=1','json').catch(error=>{
  bankRequest=null;throw error;
 });
}
function warm(){
 streamDeck();
 questions().catch(()=>{});
}
requestAnimationFrame(()=>setTimeout(warm,0));
window.addEventListener('online',()=>{
 warm();
 if(inRoom()&&$('transport').dataset.action==='retry'&&!busy)readCard(false);
});
async function decode(path){
 const unpack=async bytes=>{
  if(!bytes)throw Error('Missing pack entry');
  const audio=await ctx.decodeAudioData(bytes.slice(0));
  raw.set(path,bytes);
  return audio;
 };
 const bundled=raw.has(path)?Promise.resolve(raw.get(path)):
  streaming?new Promise(resolve=>waiters.set(path,resolve)):Promise.resolve(null);
 // Avoid a thundering herd of individual requests. Race a slow or failed
 // stream against the original URL and cancel the slower fallback.
 const fromPack=bundled.then(unpack).catch(()=>null);
 const early=await Promise.race([fromPack,delay(6000)]);
 if(early)return early;
 const controller=new AbortController();
 const direct=async()=>{
  try{return await unpack(await fetchFile(path,'arrayBuffer',controller))}
  catch(err){
   if(controller.signal.aborted||navigator.onLine===false)throw err;
   await delay(550);
   return unpack(await fetchFile(path,'arrayBuffer',controller));
  }
 };
 try{
  return await Promise.any([fromPack.then(clip=>{if(!clip)throw Error('No packed clip');return clip}),direct()]);
 }finally{controller.abort()}
}
function recording(path) {
 if(!cache.has(path)){
  const task=decode(path);
  cache.set(path,task);
  task.catch(()=>cache.delete(path));
 }
 return cache.get(path);
}
function preload(path) {recording(path).catch(()=>{})}
function tone(freq=700) {
 const note=ctx.createOscillator(),gain=ctx.createGain(),now=ctx.currentTime;
 note.frequency.value=freq;
 gain.gain.setValueAtTime(.001,now);
 gain.gain.linearRampToValueAtTime(.07,now+.015);
 gain.gain.exponentialRampToValueAtTime(.0001,now+.25);
 note.connect(gain);gain.connect(ctx.destination);
 note.start(now);note.stop(now+.26);
}
function stop() {
 runId++;
 cancelAnimationFrame(meter);
 if(source){source.stop();source=null}
 $('room').classList.remove('playing');
}
function transport(action,command,status) {
 const button=$('transport');
 button.dataset.action=action;button.disabled=action==='wait';
 $('command').textContent=command;
 if(status!==undefined)$('status').textContent=status;
 $('room').classList.toggle('playing',action==='pause');
}
async function play(buffer,id) {
 if(id!==runId)return;
 const node=ctx.createBufferSource();
 node.buffer=buffer;node.connect(ctx.destination);
 const at=ctx.currentTime;
 source=node;
 await new Promise(resolve=>{
  const tick=()=>{
   if(id!==runId||source!==node)return;
   $('progress').value=Math.min(1,(ctx.currentTime-at)/buffer.duration);
   meter=requestAnimationFrame(tick);
  };
  node.onended=()=>{
   if(source===node){
    source=null;cancelAnimationFrame(meter);
    $('progress').value=1;
   }
   resolve();
  };
  node.start();tick();
 });
}
function enable(enabled) {
 canAnswer=enabled;
 for(const b of $('options').children)b.setAttribute('aria-disabled',String(!enabled));
}
function pause(){
 if(!inRoom()||$('transport').dataset.action!=='pause')return;
 transport('resume','继续听');
 ctx.suspend().catch(()=>{if(inRoom())readCard(true)});
}
$('transport').onclick=async()=>{
 switch($('transport').dataset.action){
  case 'pause':pause();break;
  case 'resume':{
   const id=runId;
   try{await prepare();if(id===runId)transport('pause','暂停')}
   catch{if(id===runId)transport('retry','重新播放','请允许播放声音')}
   break;
  }
  case 'retry':readCard(false);break;
  case 'replay':readCard(true);break;
 }
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
window.addEventListener('pagehide',pause);

async function readCard(replay) {
 stop();
 const id=runId, q=items[pos], times=pos<5||replay?1:2;
 const announce=pos===0?'intro':pos===5?'section':null;
 const valid=()=>id===runId&&!busy;
 $('progress').value=0;
 transport('wait','调频中…','正在找这段乡音');
 const loading=(hint)=>transport('wait','调频中…',hint);
 try{
  await prepare();if(!valid())return;
  preload(q.audio);
  if(!replay)preload(wave(pos+1));
  if(pos+1<items.length){
   preload(items[pos+1].audio);preload(wave(pos+2));
   if(pos===4)preload(wave('section'));
  }
  if(!replay){
   // Intro and question numbers are optional when the connection is slow.
   const showCue=async(key,label)=>{
    loading(label);
    const buffer=await Promise.race([recording(wave(key)).catch(()=>null),delay(20000)]);
    if(!valid()||!buffer)return;
    transport('pause','暂停',label);
    if(document.hidden)pause();
    await play(buffer,id);
   };
   if(announce&&!reviewing){
    await showCue(announce,pos===0?'每段只放一遍':'每段播放两遍');
    if(!valid())return;
   }
   await showCue(pos+1,'第 '+(pos+1)+' 题');
   if(!valid())return;
  }
  loading('正在接收乡音');
  const buffer=await recording(q.audio);
  if(!valid())return;
  for(let i=1;i<=times;i++){
   // A suspended AudioContext freezes the recording even if the tab is hidden.
   if(!valid())return;
   enable(true);
   const paused=ctx.state!=='running';
   transport(paused?'resume':'pause',paused?'继续听':'暂停',replay?'正在重听':'原声  '+i+' / '+times);
   if(document.hidden)pause();
   await play(buffer,id);
   if(!valid())return;
   if(i<times){
    transport('wait','准备重听','再听一遍');
    await new Promise(r=>setTimeout(r,850));
   }
  }
  if(valid())transport('replay','再听一遍','听出来了吗？');
 }catch{
  if(valid())transport('retry','重新连接','录音没加载，请重试');
 }
}
function highlight(){
 [...$('options').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(answers[pos]===i)));
}
function show(i) {
 pos=i;busy=false;
 const q=items[pos];
 $('section').textContent='全国卷 '+letters[paper]+' · '+(pos<5?'短句':'情境');
 $('count').textContent=(pos+1)+' / '+items.length;
 $('dots').replaceChildren(...answers.map((a,n)=>make('i','',n===pos?'now':a>=0?'filled':'')));
 $('question').textContent=q.question;
 $('options').replaceChildren(...q.choices.map((text,j)=>{
  const b=make('button','');
  b.append(make('b',letters[j]),make('span',text));
  b.onclick=()=>choose(j);return b;
 }));
 const prev=$('prev');
 prev.disabled=!pos&&!reviewing;
 prev.lastChild.textContent=reviewing?'返回总览':'上一题';
 $('hint').textContent=reviewing?'点选答案，返回总览':pos?'点选或左滑答案，右滑返回':'点选或左滑答案';
 highlight();enable(answers[pos]>=0);
 $('question').focus({preventScroll:true});
 readCard(false);
}
function animate(frames,duration){
 if(reduced.matches||!$('card').animate)return Promise.resolve();
 return $('card').animate(frames,{duration,easing:'cubic-bezier(.4,0,.2,1)'}).finished.catch(()=>{});
}
async function flip(target,direction) {
 if(busy||!inRoom())return;
 busy=true;
 stop();
 const id=runId;
 resetGesture();
 transport('wait','翻页中…');
 await animate([{transform:'none',opacity:1},{transform:'translateX('+(direction*112)+'%) rotate('+(direction*14)+'deg)',opacity:0}],330);
 if(id!==runId)return;
 if(reviewing||target===items.length){summary();return}
 show(target);
 animate([{transform:'translateY(8px) scale(.94) rotate(2deg)'},{transform:'none'}],210);
}
function choose(i) {
 if(!inRoom()||busy||!canAnswer)return;
 answers[pos]=i;highlight();
 flip(pos+1,-1);
}
function back(){
 if(pos||reviewing)flip(pos-1,1);
}
$('prev').onclick=back;

// A horizontal gesture on an option commits it. The rest of the card stays
// scrollable, and a right swipe revisits the previous question.
let drag=null;
function resetGesture(){
 drag=null;$('card').style.transform='';
}
$('card').addEventListener('pointerdown',event=>{
 if(busy||!event.isPrimary||event.button!==0||event.target.closest('#transport'))return;
 const option=event.target.closest('#options button');
 drag={id:event.pointerId,x:event.clientX,y:event.clientY,choice:[...$('options').children].indexOf(option),moved:false};
});
$('card').addEventListener('pointermove',event=>{
 if(!drag||drag.id!==event.pointerId)return;
 const dx=event.clientX-drag.x,dy=event.clientY-drag.y;
 if(!drag.moved){
  if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){resetGesture();return}
  if(Math.abs(dx)<9)return;
  drag.moved=true;$('card').setPointerCapture(event.pointerId);
 }
 const allowed=dx>0?pos||reviewing:drag.choice>=0&&canAnswer;
 const x=Math.min(105,Math.max(-105,dx))*(allowed?.7:.09);
 $('card').style.transform='translateX('+x+'px) rotate('+(x*.07)+'deg)';
});
$('card').addEventListener('pointerup',event=>{
 if(!drag||event.pointerId!==drag.id)return;
 const {choice,x,moved}=drag;
 const dx=event.clientX-x;resetGesture();
 if(!moved||Math.abs(dx)<43)return;
 if(dx>0)back();else if(choice>=0)choose(choice);
});
$('card').addEventListener('pointercancel',resetGesture);
// Touch starts with implicit capture on a nested button. When the card takes
// over, that button's lostpointercapture bubbles here during the swipe.
$('card').addEventListener('lostpointercapture',event=>{
 if(event.target===$('card')&&event.pointerId===drag?.id)resetGesture();
});
document.addEventListener('keydown',e=>{
 if(!inRoom()||busy||e.ctrlKey||e.altKey||e.metaKey||e.repeat)return;
 const i=letters.indexOf(e.key.toUpperCase());
 if(i>=0&&e.key.length===1)choose(i);
 if(e.key==='ArrowLeft')back();
});
function summary(){
 busy=false;reviewing=true;
 $('sheet').replaceChildren(...answers.map((a,i)=>{
  const b=make('button','');
  b.append(make('small','第'+(i+1)+'题'),make('b',letters[a]));
  b.setAttribute('aria-label','第'+(i+1)+'题，已选'+letters[a]+'，点此修改');
  b.onclick=()=>{panel('room');show(i)};
  return b;
 }));
 panel('review');$('submit').focus({preventScroll:true});
}
$('quit').onclick=()=>{
 if(!confirm('退出会清空这次答题，确定退出吗？'))return;
 stop();resetGesture();busy=false;panel('desk');
};
$('submit').onclick=()=>{
 stop();
 let total=0,first=0;
 const cards=items.map((q,i)=>{
  const ok=answers[i]===q.answer;
  if(ok){total++;if(i<5)first++}
  const card=make('details',''),sum=make('summary','',ok?'':'bad');
  sum.append(make('b',(i+1)+(ok?' ✓ 答对':' × 答错')),q.city+' · '+q.question);
  card.append(sum);
  if(!ok)card.append(make('p','你选了 '+letters[answers[i]]+' '+q.choices[answers[i]]));
  card.append(make('strong','正确答案　'+letters[q.answer]+' '+q.choices[q.answer]),make('p',q.explain));
  const sound=make('audio','');sound.controls=true;sound.preload='none';
  if(raw.has(q.audio)){
   const type={wav:'audio/wav',mp3:'audio/mpeg',m4a:'audio/mp4'}[q.audio.split('.').pop()];
   sound.src=URL.createObjectURL(new Blob([raw.get(q.audio)],{type}));
   sound.onerror=()=>{sound.onerror=null;URL.revokeObjectURL(sound.src);sound.src=q.audio};
  }else sound.src=q.audio;
  sound.setAttribute('aria-label','重听第'+(i+1)+'题');
  sound.onplay=()=>document.querySelectorAll('#breakdown audio').forEach(a=>{if(a!==sound)a.pause()});
  card.ontoggle=()=>{if(!card.open)sound.pause()};
  const credit=make('p',q.credit+'　','credit');
  for(const [name,link] of [['原声出处',q.src],['许可说明',q.licenseUrl]]){
   if(!link)continue;
   const a=make('a',name);a.href=link;a.target='_blank';a.rel='noopener';credit.append(a,'　');
  }
  card.append(sound,make('p',q.lang+'　'+q.text),credit);
  return card;
 });
 $('score').textContent=(total*10)+' 分';
 $('stats').textContent='全国卷 '+letters[paper]+'　短句 '+first+'/5　情境 '+(total-first)+'/5';
 $('result-title').textContent=total===10?'耳朵开挂啦！':total>=8?'乡音顺风耳！':total>=5?'耳朵挺灵嘛！':'再给耳朵一次机会！';
 $('feedback').textContent='';$('breakdown').replaceChildren(...cards);
 panel('report');
};
$('again').onclick=()=>{
 panel('desk');
 for(const a of $('breakdown').querySelectorAll('audio'))if(a.src.startsWith('blob:'))URL.revokeObjectURL(a.src);
 $('breakdown').replaceChildren();select(1-paper);
};
$('share').onclick=async()=>{
 const url=new URL(location.href);url.hash='';url.search='?paper='+letters[paper];
 const text='全国方言听力测试 · 全国卷 '+letters[paper]+'，我拿了 '+$('score').textContent+'！十段乡音，你听得懂几句？ '+url.href;
 try{await navigator.clipboard.writeText(text);$('feedback').textContent='挑战口令已复制，快去考考朋友！'}
 catch{$('feedback').textContent=text}
};
const tip=$('message').textContent;
function lockDesk(locked){
 document.querySelectorAll('#desk button').forEach(b=>b.disabled=locked);
}
$('check').onclick=async()=>{
 lockDesk(true);
 try{
  stop();await prepare();tone();$('message').textContent='正在试音…';
  $('desk').classList.add('playing');
  await play(await recording(wave('1')),runId);
  $('message').textContent='听清“第一题”了？开听吧！';
 }catch{$('message').textContent='请检查声音权限或网络，再试一次。'}
 finally{lockDesk(false);$('desk').classList.remove('playing')}
};
$('begin').onclick=async()=>{
 lockDesk(true);
 try{
  stop();await prepare();tone(500);$('message').textContent='正在洗牌…';
  bank??=await questions();
  items=bank[paper].questions;
  answers=Array(items.length).fill(-1);reviewing=false;
  $('message').textContent=tip;panel('room');show(0);
 }catch{$('message').textContent='请检查声音权限或网络，再试一次。'}
 finally{lockDesk(false)}
};
