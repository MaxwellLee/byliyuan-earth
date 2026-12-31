import {readJson} from './atlas-fetch.js';
import {createMap} from './map_20261110_V0.9.js?v=20261213-ear';
import {VoicePlayer} from './audio_20261105_V0.4.js';
import {getStationFeed} from './station-community.js';

const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el};
function btn(label,fn){const el=node('button',label);el.type='button';el.onclick=fn;return el}
function cite(name,url){
 const line=node('p',''),a=node('a',name+' ↗');a.href=url;a.target='_blank';a.rel='noopener noreferrer';line.append(a);$('credit').append(line);
}
const kinds={tap:'闪音',trill:'颤音',both:'闪音与颤音',check:'听辨线索'};
const refNames={tap:'舌尖闪音 [ɾ]',trill:'舌尖颤音 [r]',sakura:'日语 · さくら'};
const audio=$('audio'),selected=$('name');
let places=[],region,clip,category='all',map,slow=false,loop=false,mode='',lastRef='',ready=false;
const clock=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const pressed=(el,on)=>el.setAttribute('aria-pressed',String(on));
function formatLabel(p){
 if(p.type==='check')return p.clips.length?'原声待辨':'分布待核';
 return p.clips.length?kinds[p.type]:kinds[p.type]+' · 文献';
}
function playable(p){return p.clips.length>0}
function inFilter(p){
 return category==='all'||(category==='sound'?playable(p):category===p.type||(p.type==='both'&&['tap','trill'].includes(category)));
}
function pointText(p){return p.region+(p.language.endsWith('语')?' · '+p.language:'')}
const featured=['荆门·沙洋','荆门','拉萨','花莲','日照·莒县','绵阳·平武','凉山·甘洛','襄阳','荆门·钟祥'];
function drawList(){
 const q=$('query').value.trim().toLowerCase().replace(/[·\s]/g,'');
 const rows=places.filter(p=>[p.region,p.language,p.examples,p.province,p.note,kinds[p.type],...p.clips.map(c=>c.title)].join(' ').toLowerCase().replace(/[·\s]/g,'').includes(q));
 const host=$('choices');host.replaceChildren();
 for(const group of [true,false]){
  const sub=rows.filter(p=>playable(p)===group).sort((a,b)=>a.province.localeCompare(b.province,'zh-CN')||a.region.localeCompare(b.region,'zh-CN'));
  if(!sub.length)continue;
  host.append(node('strong',(group?'可试听':'文献与征集')+' · '+sub.length));
  for(const p of sub){
   const b=btn('',()=>{$('directory-pop').close();pick(p,false)});
   const left=node('span',pointText(p));left.append(node('small',p.province+' · '+formatLabel(p)));
   b.append(left,node('span',group?p.clips.length+' 段':'查看'));pressed(b,region===p);
   host.append(b);
  }
 }
 if(!rows.length)host.append(node('p','没有匹配的地点或词，换个说法试试。'));
}
function drawToolbar(){
 const matches=places.filter(inFilter);
 for(const el of document.querySelectorAll('[data-cat]'))pressed(el,category===el.dataset.cat);
 $('summary').textContent=matches.length+' 条地区线索 · '+matches.filter(playable).length+' 处可听';
 for(const p of places)p.matchingVoices=new Set(inFilter(p)?[p.guideGender]:[]);
 const list=matches.sort((a,b)=>{
   const priority=p=>featured.includes(p.region)?featured.indexOf(p.region):p.clips.length?50:100;
   return priority(a)-priority(b);
 });
 $('quick').replaceChildren(...list.map(p=>{
  const b=btn(p.region.split('·').at(-1),()=>pick(p,false));b.title=pointText(p);b.dataset.key=p.id;pressed(b,region===p);return b;
 }));
}
function setFilter(next){
 category=next;drawToolbar();
 pick(places.find(inFilter)||region,false);map?.home();
}
function highlight(){
 const rail=$('quick');
 for(const b of rail.children){
  pressed(b,b.dataset.key===region.id);
  if(b.dataset.key===region.id){
   const left=b.offsetLeft;
   if(left<rail.scrollLeft||left+b.offsetWidth>rail.scrollLeft+rail.clientWidth)rail.scrollLeft=Math.max(0,left-rail.clientWidth/3);
  }
 }
}
function updateButtons(){
 const current=mode==='clip'&&player.state==='playing';
 $('listen').textContent=current?'Ⅱ 暂停':mode==='video'?'↻ 重定位':clip?.audio?'▶ 听原声':clip?'▶ 听原片':'查看文献 ↗';
 $('speed').hidden=$('loop').hidden=!clip?.audio;
 $('close-frame').hidden=mode!=='video';
 $('picture').classList.toggle('show-frame',mode==='video');
 $('picture').classList.toggle('playing',current);
 document.querySelectorAll('[data-ref]').forEach(b=>pressed(b,mode==='ref'&&lastRef===b.dataset.ref&&player.state==='playing'));
}
const player=new VoicePlayer(audio,(state,phrase)=>{
 if(!ready)return;
 if(mode==='blind'){
  $('replay').classList.toggle('listening',state==='playing');
  if(state==='playing')for(const b of answerButtons)b.disabled=answered;
  if(state==='error')$('verdict').textContent='这段声音没能载入，点“再听一遍”重试。';
  return;
 }
 const label=mode==='ref'?refNames[lastRef]:clip?.title||'';
 if(state==='error')$('status').textContent='这段声音没能载入，请重试或查看出处。';
 if(state==='playing'){
  audio.playbackRate=mode==='clip'&&slow ? .65 : 1;
  $('status').textContent='正在播放 · '+label;
 }
 if(state==='paused')$('status').textContent='已暂停';
 if(state==='ended'){
  if(loop&&mode==='clip'){
   const id=player.generation;
   setTimeout(()=>{if(loop&&player.generation===id&&mode==='clip'&&!document.hidden)player.play(phrase)},420);
  }
  $('status').textContent=mode==='ref'?label+' · 听完了':(clip?.note||region.note);
 }
 updateButtons();
});
function stop(){
 mode='';player.stop();$('replay').classList.remove('listening');$('frame').replaceChildren();$('status').textContent='';updateButtons();
}
function play(){
 if(!clip){window.open(region.link,'_blank','noopener');return}
 if(mode==='clip'&&player.state==='playing'){player.toggle();return}
 stop();
 if(clip.audio){
  mode='clip';player.play({audio:clip.audio,start:clip.start||0,end:clip.end||0});return;
 }
 if(!clip.player)return;
 mode='video';updateButtons();
 // The original publisher serves the stream. Do not contact the player before a click.
 const el=document.createElement('iframe');
 el.title=region.region+'原片 · '+clip.title;el.allow='autoplay; fullscreen; picture-in-picture';el.allowFullscreen=true;
 el.src='https://player.bilibili.com/player.html?'+new URLSearchParams({bvid:clip.player,t:Math.floor(clip.at),autoplay:'1',muted:'0',danmaku:'0',p:1});
 $('frame').replaceChildren(el);
 $('status').textContent='听 '+clock(clip.at)+' 附近的“'+clip.title+'”。若未自动出声，点画面播放，或打开右侧原片。';
}
function loadClip(next,auto=false){
 stop();clip=next;
 const url=new URL(location.href);url.searchParams.set('region',region.region);
 if(clip&&clip!==region.clips[0])url.searchParams.set('word',clip.title);else url.searchParams.delete('word');
 history.replaceState(null,'',url);
 const title=clip?.title||region.examples||'征集本地读法';
 $('word').textContent=/^[lr]$/.test(title)?'字母 '+title:title;
 $('word').classList.toggle('long',title.length>=9);
 $('gloss').textContent=clip?.player&&!clip.audio?'原片 '+clock(clip.at)+' · '+(clip.ipa?'['+clip.ipa+']':clip.meaning||clip.author):clip?.audio?(clip.focus||clip.author)+' · '+region.language:'文献线索 · 待补当地原声';
 $('origin').href=clip?.url||region.link;
 $('origin').textContent=clip?.player?'原片 '+clock(clip.at)+' ↗':'出处 ↗';
 $('origin').hidden=!clip;
 $('clips').replaceChildren(...(region.clips.length<=1?[]:region.clips.map(entry=>{
  const b=btn(entry.title.split(' · ')[0],()=>loadClip(entry,true));
  if(/^[lr]$/.test(b.textContent))b.textContent='字母 '+b.textContent;
  if(b.textContent.length>13)b.textContent=b.textContent.slice(0,10).replace(/[、，]$/,'')+'…';
  b.title=entry.title;pressed(b,entry===clip);return b;
 })));
 $('status').textContent=clip?.note&&clip.note!==region.note?clip.note:'';
 $('credit').replaceChildren();
 if(clip)cite((clip.author?clip.author+' · ':'')+(clip.sourceTitle||clip.title)+(clip.player?' · '+clock(clip.at):''),clip.url);
 cite(region.study,region.link);
 if(region.extra){$('credit').append(node('p',region.extra.note));cite(region.extra.study,region.extra.link)}
 if(clip?.note&&clip.note!==region.note)$('credit').append(node('p',clip.note));
 updateButtons();
 if(auto)play();
}
function pick(p,auto=false){
 if(!p)return;
 if(!inFilter(p)){category='all';drawToolbar()}
 region=p;
 selected.textContent=p.region;
 $('region-note').textContent=[p.province,p.language,formatLabel(p)].filter(Boolean).join(' · ');
 $('note').textContent=p.note;
 const invite=$('invite');
 invite.textContent='给'+p.region+'录一句  ↗';
 invite.href='community.html?'+new URLSearchParams({region:p.region,tab:'submit',prompt:'tongue'});
 invite.hidden=!!p.unplaced;
 $('contribute-here').href=p.unplaced?'community.html?tab=submit':invite.href;
 $('citations').open=false;
 highlight();map?.select(p.id,p.guideGender);
 $('sound-panel').scrollTop=0;
 loadClip(p.clips[0],auto&&p.clips.length>0);
}
$('directory').onclick=()=>{$('query').value='';drawList();$('directory-pop').showModal();$('query').focus()};
$('query').oninput=drawList;
$('close-directory').onclick=()=>$('directory-pop').close();
$('listen').onclick=play;
$('speed').onclick=()=>{slow=!slow;pressed($('speed'),slow);$('speed').textContent=slow?'0.65×':'慢放';if(mode==='clip'&&player.state==='playing')audio.playbackRate=slow ? .65 : 1;else play()};
$('loop').onclick=()=>{loop=!loop;pressed($('loop'),loop);if(loop&&(mode!=='clip'||player.state!=='playing'))play()};
$('close-frame').onclick=stop;
for(const el of document.querySelectorAll('[data-ref]'))el.onclick=()=>{
 const pause=mode==='ref'&&lastRef===el.dataset.ref&&player.state==='playing';
 stop();if(pause)return;
 mode='ref';lastRef=el.dataset.ref;player.play({audio:'assets/ear-'+lastRef+'.mp3'});
};
// Only the identified tokens in Figure 5 enter the blind test.
const answerButtons=[...document.querySelectorAll('[data-sound]')];
let deck=[],round=0,score=0,answered=false;
const answerOf=c=>({r:'trill','ɾ':'tap','ɹ':'other','ʐ':'other'})[c.ipa];
function testClips(){
 return places.find(p=>p.region==='拉萨')?.clips.filter(c=>c.audio&&answerOf(c))||[];
}
function replay(){
 if(!$('blind').open||!deck[round])return;
 mode='blind';player.play({audio:deck[round].audio});
}
function ask(){
 answered=false;
 $('round').textContent='拉萨藏语　'+(round+1)+' / '+deck.length+'　·　答对 '+score+' 题';
 $('verdict').textContent='';$('next-round').hidden=true;
 for(const b of answerButtons){b.disabled=true;b.className=''}
 replay();
}
function startQuiz(){
 deck=testClips();
 if(!deck.length)return;
 for(let i=deck.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));[deck[i],deck[j]]=[deck[j],deck[i]];
 }
 score=round=0;stop();
 if(!$('blind').open)$('blind').showModal();
 ask();
}
$('challenge').onclick=startQuiz;
$('replay').onclick=replay;
$('blind-close').onclick=()=>$('blind').close();
$('blind').onclose=()=>{stop();$('replay').classList.remove('listening')};
for(const b of answerButtons)b.onclick=()=>{
 if(answered||b.disabled)return;
 answered=true;
 const c=deck[round],correct=answerOf(c),ok=correct===b.dataset.sound;
 if(ok)score++;
 for(const el of answerButtons){
  el.disabled=true;el.classList.toggle('correct',el.dataset.sound===correct);
 }
 b.classList.toggle('off',!ok);
 const last=round+1===deck.length;
 $('verdict').textContent=(ok?'听对了！':'再留意一下，')+'这是“'+c.title.split(' · ')[0]+'” ['+c.ipa+']。'+c.note;
 $('round').textContent='拉萨藏语　'+(round+1)+' / '+deck.length+'　·　答对 '+score+' 题';
 $('next-round').textContent=last?'答对 '+score+' / '+deck.length+'　再玩一次':'下一题 →';
 $('next-round').hidden=false;
};
$('next-round').onclick=()=>{if(++round===deck.length)startQuiz();else ask()};
function updateQuiz(){
 const items=testClips();
 $('challenge').hidden=items.length!==5;
 if($('blind').open&&deck.some(c=>!items.includes(c)))$('blind').close();
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
$('zoom-in').onclick=()=>map?.zoom(1.4);$('zoom-out').onclick=()=>map?.zoom(1/1.4);$('home').onclick=()=>map?.home();
try{
 const [data,guides,anchors]=await Promise.all(['assets/ear-stations.json','assets/regional-guides/guides.json','assets/city-anchors.json'].map(readJson));
 places=data.map((p,i)=>{
  const guide=guides[p.region],a=anchors[p.region];
  return {...p,id:'ear'+i,guide,guideGender:guide?.defaultGender||'male',mapAnchor:a,name:p.region,lng:a?.lon,lat:a?.lat,topicCaption:formatLabel(p)};
 });
 ready=true;
 updateQuiz();drawToolbar();
 $('loading').hidden=true;$('listening').hidden=false;
 const req=new URLSearchParams(location.search);
 pick(places.find(p=>p.region===req.get('region'))||places[0]);
 const linked=region.clips.find(c=>c.title===req.get('word'));
 if(linked&&linked!==clip)loadClip(linked);
 for(const el of document.querySelectorAll('[data-cat]'))el.onclick=()=>setFilter(el.dataset.cat);
 getStationFeed().then(feed=>{
  const hidden=new Set(feed.hidden);
  if(!hidden.size)return;
  for(const p of places)p.clips=p.clips.filter(c=>!hidden.has(c.target||c.audio));
  updateQuiz();drawToolbar();if(clip&&!region.clips.includes(clip))pick(region);
 }).catch(()=>{});
 map=await createMap({stage:$('map-stage'),container:$('map-canvas'),markerLayer:$('city-markers'),
  cities:places.filter(p=>!p.unplaced),onSelect:id=>pick(places.find(p=>p.id===id),true)});
 for(const p of places){
  for(const b of document.querySelectorAll('[data-city="'+p.id+'"]')){b.dataset.kind=p.type;b.classList.toggle('voiced',!!p.clips.length)}
 }
 map.select(region.id,region.guideGender);
 document.body.dataset.mapReady='true';
}catch(err){console.error(err);$('loading').hidden=false;$('loading').textContent='地图暂时没有展开，请刷新再试。'}
