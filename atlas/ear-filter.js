import {readJson} from './atlas-fetch.js';
import {VoicePlayer} from './audio_20261105_V0.4.js';

const $=id=>document.getElementById(id);
const make=(tag,text,cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;return n};
const names={all:'弹舌',tap:'闪音',trill:'颤音',check:'待辨'};
const heading={tap:'闪音',trill:'颤音',check:'待辨线索',both:'闪音和颤音'};
const labels={all:'弹舌',tap:'闪音 ɾ',trill:'颤音 r',check:'待辨'};
const hints={all:'只看有闪音或颤音依据的地区',tap:'舌尖轻触一下',trill:'连续颤动',check:'只有线索，发音尚待核实'};
const match=(p,kind)=>kind==='all'?p.type!=='check':p.type===kind||(p.type==='both'&&kind!=='check');
function clipMatches(p,clip,kind){
 // In mixed stations only explicitly tagged tokens are eligible. Exclude
 // the approximant and fricative used as controls in the Lhasa blind test.
 if(p.type!=='both')return true;
 const token=clip.ipa==='ɾ'?'tap':clip.ipa==='r'?'trill':'';
 return Boolean(token&&(kind==='all'||kind===token));
}
function link(text,href){
 const a=make('a',text);a.href=href;
 if(/^https?:/.test(href)){a.target='_blank';a.rel='noopener noreferrer'}
 return a;
}
function button(text,onClick){
 const b=make('button',text);b.type='button';b.onclick=onClick;return b;
}

export function mountEarFilter({cities,getRecords,getMap,enter,leave,toast}){
 const host=$('language-filters'),panel=$('sound-panel');
 const row=make('div','','tax-row ear-tax');
 row.setAttribute('role','group');row.setAttribute('aria-label','弹舌听辨');
 const controls=make('div','','tax-options');
 row.append(make('strong','听辨'),controls);host.append(row);
 const detail=make('section','','ear-info');
 detail.id='ear-panel';detail.hidden=true;panel.append(detail);
 const booth=make('audio','');booth.preload='none';document.body.append(booth);
 let stations,request,kind='',pending='',revision=0,selection,entries=[];
 const buttons={},byName=new Map(cities.map(c=>[c.name,c])),resting=new Map();
 let playButton=null;
 const player=new VoicePlayer(booth,state=>{
  if(playButton){
   playButton.dataset.state=state;
   playButton.setAttribute('aria-pressed',String(state==='playing'));
   playButton.querySelector('b').textContent=({playing:'暂停',loading:'载入中',paused:'继续',ended:'再听',error:'重试'})[state]||'听听';
  }
  if(state==='error')toast('声音加载失败，请重试或查看原片。');
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden)booth.pause()});
 window.addEventListener('pagehide',()=>booth.pause());
 for(const [key,title] of Object.entries(labels)){
  const b=button(title,()=>activate(key));buttons[key]=b;b.dataset.ear=key;
  b.title=hints[key];
  b.setAttribute('aria-pressed','false');b.setAttribute('aria-controls','ear-panel');
  controls.append(b);
 }
 function renderControls(){
  for(const [key,b] of Object.entries(buttons)){
   b.setAttribute('aria-pressed',String(key===kind));
   b.setAttribute('aria-busy',String(key===pending));
  }
 }
 function clear(){
  revision++;pending='';
  if(!kind){renderControls();return}
  kind='';selection=null;player.stop();renderControls();
  for(const c of cities)c.earMatch=false;
  for(const [b,[title,caption]] of resting){
   b.setAttribute('aria-label',title);b.lastElementChild.dataset.caption=caption;delete b.dataset.earKind;
  }
  resting.clear();
  panel.classList.remove('ear-listening');detail.hidden=true;
 }
 function exit(){clear();leave()}
 async function activate(next){
  if((pending||kind)===next){exit();return}
  const version=++revision;
  pending=next;renderControls();
  try{
   request??=readJson('assets/ear-stations.json');
   stations??=(await request).filter(p=>!p.unplaced&&byName.get(p.region)?.mapAnchor);
   if(version!==revision)return;
   if(!stations.length)throw Error('missing map');
   pending='';kind=next;renderControls();enter();refresh(true);
  }catch{
   request=null;
   if(version===revision){
    exit();toast('弹舌资料暂未载入，请再点一次。');
   }
  }
 }
 function refresh(home=false){
  if(!kind)return;
  const available=new Set(getRecords().map(r=>r.audio).filter(Boolean));
  entries=stations.filter(p=>match(p,kind)).map(p=>{
   const clips=p.clips.filter(c=>clipMatches(p,c,kind)&&(!c.audio||available.has(c.target||c.audio)));
   const city=byName.get(p.region);
   const caption=(p.type==='both'&&kind!=='all'?heading[kind]:heading[p.type])+
    (clips.some(c=>c.audio)?' · 可听':clips.length?' · 原片':' · 资料');
   return {p,city,caption,clips,sex:city.guideGender||'male'};
  });
  if(!entries.length){exit();toast('暂无符合条件的弹舌资料。');return}
  const index=new Map(entries.map(e=>[e.city.id,e]));
  for(const c of cities){
   const e=index.get(c.id);
   c.earMatch=Boolean(e);
   c.matchingVoices=new Set(e?[e.sex]:[]);
   c.matchingDialects=e?[e.p.language,e.caption,e.p.examples].join(' '):'';
  }
  for(const b of $('city-markers').querySelectorAll('.map-guide')){
   const e=index.get(b.dataset.city);
   if(!e||e.sex!==b.dataset.gender)continue;
   if(!resting.has(b))resting.set(b,[b.getAttribute('aria-label'),b.lastElementChild.dataset.caption]);
   b.dataset.earKind=e.p.type;b.lastElementChild.dataset.caption=e.caption;
   b.setAttribute('aria-label',e.p.region+' · '+e.caption);
  }
  panel.classList.remove('empty-scope');panel.classList.add('ear-listening');detail.hidden=false;
  // Prioritize local playback over an outside video or a literature-only entry.
  entries.sort((a,b)=>priority(a)-priority(b));
  const first=index.get(selection?.city.id)||entries[0];
  if(home)getMap()?.home();
  pick(first.city.id);
 }
 function priority(e){return e.clips.some(c=>c.audio)?0:e.clips.length?1:2}
 function pick(id,speak=false,focus=false){
  const e=entries.find(item=>item.city.id===id);if(!e)return;
  player.stop();playButton=null;selection=e;
  const {p,city,caption,clips,sex}=e;
  getMap()?.select(id,sex);if(focus)getMap()?.focus(city.lng,city.lat);
  const count=entries.length+' 地 · '+entries.filter(a=>a.clips.length).length+' 地有音源';
  const top=make('div','','ear-top');
  top.append(make('strong',names[kind]+'　'+count),button('退出筛选 ×',exit));
  const area=make('select','');area.setAttribute('aria-label','选择弹舌地点');
  for(const item of entries)area.append(new Option(item.p.region+' · '+item.caption,item.city.id));
  area.value=id;area.onchange=()=>pick(area.value,false,true);
  const title=make('div','','ear-heading');
  title.append(make('h2',p.region),make('span',p.language+' · '+caption));
  const note=make('p',p.note);
  if(kind==='tap'||kind==='trill')note.prepend(make('strong',hints[kind]+'。'));
  detail.replaceChildren(top,area,title,note);
  const words=make('div','','ear-words');
  for(const clip of clips){
   const row=make('div','','ear-word');
   const label=clip.ipa==='ɾ'?'闪音':clip.ipa==='r'?'颤音':'';
   const title=clip.title+((label&&p.type==='both')?' · '+label:'');
   if(clip.audio){
    const b=button('',()=>{
     if(playButton===b&&player.state!=='error'&&player.state!=='idle'){player.toggle();return}
     player.stop();playButton=b;player.play(clip);
    });
    b.append(make('span',title),make('b','听听'));row.append(b);
   }else{
    const a=link('',clip.url);a.append(make('span',title),make('b','原片 ↗'));row.append(a);
   }
   words.append(row);
  }
  if(clips.length)detail.append(words);
  else detail.append(make('p',(p.examples?'例词　'+p.examples+'。':'')+'这里还缺当地录音。','ear-needed'));
  const refs=make('details','');refs.append(make('summary','听辨依据与来源'));
  refs.append(link(p.study+' ↗',p.link));
  for(const clip of clips){
   if(clip.note&&clip.note!==p.note)refs.append(make('p',clip.note));
   refs.append(link([clip.title,clip.author,clip.sourceTitle].filter(Boolean).join(' · ')+' ↗',clip.url));
  }
  const compare=link('进入弹舌地图，慢放对比 ↗','tongue.html?'+new URLSearchParams({region:p.region,word:clips[0]?.title||''}));
  compare.className='ear-compare';
  const invite=link('给'+p.region+'录一句家乡话 ＋','community.html?'+new URLSearchParams({region:p.region,tab:'submit',prompt:'tongue'}));
  invite.className='invite';$('contribute-here').href=invite.href;
  detail.append(refs,compare,invite);panel.scrollTop=0;
  if(speak)words.querySelector('button')?.click();
 }
 return {get active(){return Boolean(kind)},clear,refresh,pick};
}
