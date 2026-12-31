import {readJson,readPacked} from './atlas-fetch.js';
import {getStationFeed} from './station-community.js';

const $=id=>document.getElementById(id);
const sound=$('sample'), listen=$('listen'), labels='ABC';
const total=5;
const pos=row=>[(row.lon-73)*14+19,(54-row.lat)*17+8];
let library,rounds,answers,seed,heard=false,advance=false,attempt=0,review=-1;
const active=()=>rounds[answers.length-Number(advance)];
const found=new Set();
try{
 const saved=JSON.parse(localStorage.getItem('tune-cities')||'[]');
 if(Array.isArray(saved))saved.forEach(city=>found.add(city));
}catch{}
function album(){
 const list=$('album').querySelector('div');list.replaceChildren();
 const unique=[...new Set(library.map(row=>row.city))];
 $('album').querySelector('summary').textContent='我的城市邮册　'+unique.filter(s=>found.has(s)).length+' / '+unique.length;
 for(const city of unique.sort((a,b)=>Number(found.has(b))-Number(found.has(a))||a.localeCompare(b,'zh'))){
  const known=found.has(city);
  const stamp=document.createElement(known?'a':'span');
  stamp.textContent=city;
  if(known){stamp.href='index.html?station='+encodeURIComponent(city);stamp.title='去当地电台'}
  list.append(stamp);
 }
}
const score=()=>answers.filter(Boolean).length*20;
const fmt=n=>String(n+1).padStart(2,'0');
function button(text,action){
 const el=document.createElement('button');el.textContent=text;el.onclick=action;return el;
}
function prepare(code){
 // A short room code reproduces the same route and the same ordering for friends.
 seed=code||crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
 history.replaceState(null,'',location.pathname+'?trip='+seed);
 let state=parseInt(seed,36)>>>0;
 function random(){state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296}
 function shuffle(items){
  const a=items.slice();
  for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
 }
 const chosen=[],visited=new Set();
 for(const row of shuffle(library)){
  const root=row.city.split('·')[0];
  if(visited.has(root))continue;
  visited.add(root);chosen.push(row);if(chosen.length===total)break;
 }
 rounds=chosen.map((row,index)=>{
   const pool=shuffle(library),choices=[row];
   // Keep map pins apart on small screens. Avoid near-identical dialects early on.
   for(const gap of [index<2?206:136,122,100]){
    for(const alt of pool){
     if(choices.length===3)break;
     const [x,y]=pos(alt);
     if(choices.every(a=>Math.hypot(pos(a)[0]-x,pos(a)[1]-y)>gap&&a.city!==alt.city&&a.lang.slice(0,2)!==alt.lang.slice(0,2)))choices.push(alt);
    }
   }
   return {row,choices:shuffle(choices)};
 });
 if(rounds.length<total||rounds.some(r=>r.choices.length<3))throw Error('stations');
 answers=[];advance=false;review=-1;
 $('round').hidden=false;$('finish').hidden=true;$('url').hidden=true;$('shared').textContent='';
}
function progress(){
 document.querySelector('.score').textContent=score()+' 分';
 const bar=document.querySelector('.stops');bar.replaceChildren();
 for(let i=0;i<total;i++){
  const stop=document.createElement('span');
  stop.className=i<answers.length?(answers[i]?'hit':'miss'):i===answers.length&&!advance?'here':'';
  stop.textContent=i<answers.length?(answers[i]?'✓':'×'):fmt(i);bar.append(stop);
 }
}
function playback(label,playing=false){
 listen.lastElementChild.textContent=label;
 $('listening').classList.toggle('playing',playing);
 listen.disabled=false;
}
function start(auto){
 advance=false;heard=false;attempt++;sound.pause();
 const {row,choices}=active();
 $('result').hidden=true;$('warn').textContent='';
 $('step').textContent='第 '+fmt(answers.length)+' 站';progress();
 $('answers').replaceChildren();$('pins').replaceChildren();
 choices.forEach((a,i)=>{
   const select=()=>guess(a);
   const btn=button('',select),pin=button(labels[i],select);
   const label=document.createElement('b');label.textContent=labels[i];btn.append(label,document.createTextNode(a.city));
   pin.setAttribute('aria-label',labels[i]+' '+a.city);
   const [x,y]=pos(a);pin.style.left=x/9.2+'%';pin.style.top=y/6.5+'%';
   for(const [b,other] of [[btn,pin],[pin,btn]]){
    b.disabled=true;
    b.onpointerenter=b.onfocus=()=>other.classList.add('over');
    b.onpointerleave=b.onblur=()=>other.classList.remove('over');
   }
   $('answers').append(btn);$('pins').append(pin);
 });
 playback('听原声');
 sound.preload='metadata';sound.src=row.audio;
 if(auto)play();
}
async function play(){
 const request=++attempt;
 if(!sound.paused){sound.pause();playback('从头听');return}
 if(sound.error)sound.load();
 sound.currentTime=0;playback('调频中…');
 try{await sound.play()}
 catch(e){
  if(request!==attempt||e.name==='AbortError')return;
  playback('再试一次');$('warn').textContent='暂时没有声音，请再点一次。';
 }
}
sound.onplaying=()=>{
 if(!$('finish').hidden)return;
 heard=true;$('warn').textContent='';playback('停止',true);
 if(!advance)for(const el of document.querySelectorAll('#answers button,#pins button'))el.disabled=false;
};
function stopped(){
 if(!$('finish').hidden){
   for(const b of $('stamps').children)b.classList.remove('on');
   review=-1;
 }else if(heard)playback('再听一遍');
}
sound.onended=stopped;
sound.onerror=()=>{
 if($('round').hidden){stopped();$('shared').textContent='这段录音没有载入，请再试一次。';return}
 playback('重新收听');$('warn').textContent='录音载入失败，请检查网络。';
};
listen.onclick=play;
function guess(a){
 if(!heard||advance||answers.length>=total)return;
 const {row,choices}=active(),ok=row===a;
 advance=true;answers.push(ok);progress();
 if(ok){
  found.add(row.city);
  try{localStorage.setItem('tune-cities',JSON.stringify([...found]))}catch{}
 }
 for(const id of ['answers','pins']){
  [...$(id).children].forEach((b,i)=>{
    b.disabled=true;b.classList.remove('over');
    b.classList.add(choices[i]===row?'right':choices[i]===a?'wrong':'faded');
  });
 }
 $('result').hidden=false;
 $('result').classList.toggle('correct',ok);
 $('reveal').textContent=(ok?'听出来了！ +20':'差一点！答案是 ')+ (ok?'　':'')+row.city+' · '+row.lang;
 $('what').textContent=row.text;
 $('source').textContent=(row.credit||'原声出处')+' ↗';
 $('source').href=row.src;
 $('station').href='index.html?station='+encodeURIComponent(row.city);
 $('forward').textContent=answers.length===total?'领取成绩单 →':'下一站 →';
 $('forward').focus({preventScroll:true});
 requestAnimationFrame(()=>{
  if($('result').getBoundingClientRect().bottom>innerHeight)$('result').scrollIntoView({block:'nearest'});
 });
}
function finish(){
 attempt++;sound.pause();$('round').hidden=true;$('finish').hidden=false;
 let high=score();
 try{
  high=Math.max(score(),Number(localStorage.getItem('tune-best'))||0);
  localStorage.setItem('tune-best',String(high));
 }catch{}
 $('postcard').textContent='保存声音明信片';
 $('points').textContent=score()+' 分';
 $('best').textContent='答对 '+score()/20+' / 5 站 · 本机最佳 '+high+' 分';
 $('rank').textContent=['初次调频','乡音新耳朵','方言探路人','城市听音师','金耳朵','满分！乡音通'][score()/20];
 const stamps=$('stamps');stamps.replaceChildren();
 rounds.forEach(({row},i)=>{
  const b=button('',()=>{
   if(review===i&&!sound.paused){sound.pause();stopped();return}
   review=i;
   for(const el of stamps.children)el.classList.toggle('on',el===b);
   sound.src=row.audio;
   sound.play().catch(()=>{if(review===i)stopped()});
  });
  b.className=answers[i]?'hit':'miss';
  const mark=document.createElement('b');mark.textContent=answers[i]?'✓':'×';
  b.append(mark,document.createTextNode(row.city));
  b.setAttribute('aria-label','重听 '+row.city);
  stamps.append(b);
 });
 $('album').open=false;album();
 $('replay').focus({preventScroll:true});window.scrollTo(0,0);
}
$('forward').onclick=()=>{
 if(!advance)return;
 if(answers.length===total)finish();
 else{start(true);window.scrollTo(0,0)}
};
$('replay').onclick=()=>{prepare();start(true);window.scrollTo(0,0)};
$('challenge').onclick=async()=>{
 const url=location.href;
 const msg='听声辩位，我拿了 '+score()+' 分！同一组乡音，你能听出几站？';
 try{
  if(navigator.share){await navigator.share({title:'听声辩位',text:msg,url});return;}
  await navigator.clipboard.writeText(msg+' '+url);
  $('shared').textContent='已复制同一局的链接';
 }catch(e){
  if(e.name==='AbortError')return;
  $('url').hidden=false;$('url').value=url;$('url').select();
 }
};
document.addEventListener('visibilitychange',()=>{if(document.hidden){sound.pause();stopped()}});
document.addEventListener('keydown',e=>{
 if(e.repeat||e.altKey||e.metaKey||e.ctrlKey||$('round').hidden)return;
 const n=labels.indexOf(e.key.toUpperCase());
 if(n>=0&&n<3&&e.key.length===1)guess(active().choices[n]);
 if(e.key===' '&&document.activeElement===document.body){e.preventDefault();play()}
});
async function draw(){
 const paths=await readPacked('assets/geography.pack',async()=>[]);
 const svg=document.querySelector('#geo svg');
 for(const d of paths[1]||[]){
  const p=document.createElementNS('http://www.w3.org/2000/svg','path');
  p.setAttribute('d',d);p.setAttribute('transform','translate(19 8)');svg.append(p);
 }
 if(!svg.children.length)throw Error('geometry');
}
draw().catch(()=>{$('geo').hidden=true});
try{
 const [deck,feed]=await Promise.all([readJson('assets/sound-stops.json'),getStationFeed().catch(()=>({hidden:[]}))]);
 const hidden=new Set(feed.hidden);
 library=deck.filter(x=>!hidden.has(x.target||x.audio));
 const trip=new URLSearchParams(location.search).get('trip');
 prepare(trip&&/^[a-z0-9]{1,7}$/.test(trip)?trip:null);
 start(false);
}catch{$('round').hidden=true;$('failed').hidden=false}

$('postcard').onclick=async()=>{
 const button=$('postcard');button.disabled=true;
 try{
  const link=new URL('tune.html',location.href);link.searchParams.set('trip',seed);
  const {postcard}=await import('./sound-card.js');
  await postcard(rounds,answers,$('rank').textContent,link.href);
 }catch{$('shared').textContent='明信片生成失败，可改用挑战链接。'}
 finally{button.disabled=false}
};