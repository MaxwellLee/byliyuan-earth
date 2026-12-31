import {online,signIn as unlock,signOut,voiceURL,releaseVoice,pendingMessage} from './dialect-api.js';
import {communityRequest,renderVotes} from './community-votes.js?v=1212';
import {homePrompts,drawScope,rememberDraft,readDraft,forgetDraft} from './community-recording.js';
import {labels,voiceNames} from './voice-filters.js';
import {readPacked} from './atlas-fetch.js';

const $=id=>document.getElementById(id);
const form=$('upload-form');
const params=new URLSearchParams(location.search);
const statusLabels={pending:'待审核',published:'已上线',rejected:'未通过',hidden:'已撤下'};
const tabs=new Set(['listen','submit','mine','review']);
let area=params.get('region')||'',tab='listen',session=null,viewRevision=0,publicClips=[],publicLimit=12,offset=null;
let recorder=null,mediaStream=null,selectedFile=null,previewUrl='',timer=0,recordStart=0,recordEpoch=0,uploading=false;
let idempotencyKey=newKey(),activePrompt=params.get('prompt'),guides={},counts=new Map(),promptList=[],previousLanguage='',signingIn=false;
const listeningTopics=new Map();
function questions(region,counts){
 const items=homePrompts(region,counts),topic=listeningTopics.get(region);
 if(topic)items.push(['tongue','other','你家乡的弹舌音',topic]);
 return items;
}
const scope=drawScope($('wave'));
const languageHints=new Map();
const searchBox=$('region-dialog');
function filterRegions(){
 const query=$('search-region').value.trim().replace(/[·\s]/g,'');
 const rows=Array.from(form.elements.region.options).filter(opt=>opt.value&&
  (opt.value.replaceAll('·','').includes(query)||languageHints.get(opt.value)?.some(h=>h.includes(query))));
 const choices=rows.map(({value})=>{
  const button=action(value,()=>{
   form.elements.region.value=value;
   form.elements.region.dispatchEvent(new Event('change'));idempotencyKey=newKey();
   searchBox.close();
  });
  const hints=languageHints.get(value)||[];
  const hint=hints.find(h=>h.includes(query))||hints[0];
  if(hint)button.append(elem('small',hint));
  return button;
 });
 $('search-result').replaceChildren(...(choices.length?choices:[elem('p','没找到，试试附近的市县名称。','empty')]));
 $('search-result').scrollTop=0;
}
$('find-region').onclick=()=>{
 $('search-region').value='';filterRegions();searchBox.showModal();$('search-region').focus();
};
$('search-region').oninput=filterRegions;
$('search-region').onkeydown=e=>{
 if(e.key==='Enter'&&!e.isComposing)$('search-result').querySelector('button')?.click();
};
$('close-search').onclick=()=>searchBox.close();
function languageForRegion(){
 const fields=form.elements,r=fields.region.value;
 const hints=languageHints.get(r)||[];
 const city=r.split('·').at(-1);
 const suggestion=hints.includes(city+'话')?city+'话':hints[0]||(/语$/.test(city)?city:'');
 $('language-hints').replaceChildren(...hints.map(text=>new Option(text,text)));
 if(!fields.language.value.trim()||fields.language.value===previousLanguage)fields.language.value=suggestion;
 previousLanguage=suggestion;
}
async function loadLanguages(){
 // Reuse the compact map catalogue. Never download the full audio catalogue for an optional hint.
 const {records}=await readPacked('national/map-index.pack',()=>({records:[]}));
 for(const row of records){
  if(!row.earMode&&(!row.audio||!['supported','verified'].includes(row.languageStatus)))continue;
  const name=(row.language||'').split(/[ ·（(]/)[0];
  if(!/^[\u3400-\u9fff]{1,10}[话语]$/.test(name)||/普通话|家乡话|^汉语$/.test(name))continue;
  const list=languageHints.get(row.region)||[];
  if(!list.includes(name))list.push(name);
  languageHints.set(row.region,list);
 }
 if(!uploading)languageForRegion();
 if(searchBox.open)filterRegions();
}
function clock(t){
 return [Math.floor(t/60),Math.floor(t%60)].map(n=>String(n).padStart(2,'0')).join(':');
}
function uploadGate(){
 if(!online){$('submit-button').disabled=true;$('submit-button').textContent='投稿待开放';$('submit-gate').textContent=pendingMessage;return}
 $('submit-button').formNoValidate=false;
 $('submit-button').textContent=isAuthed()?'提交审核':'免注册提交审核';
 $('submit-gate').textContent=isAuthed()?'审核通过后，大家就能在家乡的地图上听到这句话。':'提交后可在本浏览器的「我的投稿」回听、查看进度和撤回。审核通过前，只有你和审核员能听。';
}
function showPeople(){
 const guide=guides[form.elements.region.value]||guides['荆州·江陵'];
 for(const [id,gender] of [['portrait-left','male'],['portrait-right','female']]){
  const img=$(id),src=guide?.[gender]?.image||'assets/regional-guides/zz-jiangling-'+gender+'.webp';
  img.onerror=()=>{img.hidden=true};
  img.onload=()=>{img.hidden=false};
  if(img.getAttribute('src')!==src)img.src=src;
 }
}
function showQuestion(id,keepCategory=false){
 const r=form.elements.region.value;
 const [key,category,title,description]=promptList.find(row=>row[0]===id)||promptList[0];
 activePrompt=key;$('form-heading').textContent=title;$('brief').textContent=description;
 if(!keepCategory)form.elements.category.value=category;
 $('share-status').hidden=true;
 if(r&&counts.get(r)?.[category]<3&&key!=='free'&&key!=='tongue'){
  $('brief').textContent='还想听「'+labels[category]+'」。'+description;
 }
 updateParams();
}
function chooseRegion(r,id,keepCategory=false){
 const fields=form.elements;
 fields.region.value=r;
 languageForRegion();
 promptList=questions(r,counts.get(r));
 showPeople();showQuestion(id,keepCategory);
}
function readyToLeave(){
 if(recorder||$('record').disabled||uploading){
  status($('service-status'),uploading?'投稿还在上传，请稍候。':'先停止录音，就可以登录并继续投稿。');return false;
 }
 return true;
}
let saveTimer,draftQueue=Promise.resolve();
function persistDraft(){
 clearTimeout(saveTimer);
 const fields=Object.fromEntries(new FormData(form));
 delete fields.consent;
 const draft={file:selectedFile,fields,prompt:activePrompt,requestKey:idempotencyKey};
 draftQueue=draftQueue.catch(()=>{}).then(()=>rememberDraft(draft));
 return draftQueue;
}
function scheduleDraft(){
 if(!selectedFile||uploading)return;
 clearTimeout(saveTimer);
 saveTimer=setTimeout(()=>persistDraft().catch(()=>{
  $('record-message').textContent='本机未能自动保存。离开前请先下载录音。';
 }),550);
}
async function relay(){
 if(!activePrompt)return;
 const r=form.elements.region.value;
 const url=new URL('./community.html',location.href);
 url.searchParams.set('tab','submit');
 if(r)url.searchParams.set('region',r);
 if(station&&r===params.get('region'))url.searchParams.set('station',station);
 url.searchParams.set('prompt',activePrompt);
 const title=(r||'家乡')+'来声',text=$('form-heading').textContent;
 try{
  if(navigator.share){await navigator.share({title,text,url:url.href});return}
  await navigator.clipboard.writeText(title+' · '+text+' '+url.href);
  status($('share-status'),'已复制题目和链接，发给老乡接力吧。');
 }catch(err){
  if(err.name!=='AbortError')status($('share-status'),'复制这个链接邀请老乡 '+url.href);
 }
}
$('share').onclick=relay;
$('swap').onclick=()=>{
 const i=promptList.findIndex(row=>row[0]===activePrompt);
 if(promptList.length){showQuestion(promptList[(i+1)%promptList.length][0],!!selectedFile);scheduleDraft()}
};
form.elements.region.onchange=e=>{
 area=e.target.value;$('area').value=area;
 const match=questions(area,counts.get(area)).find(q=>q[0]===activePrompt);
 chooseRegion(area,selectedFile||params.has('category')||params.has('prompt')?match?.[0]:null,!!selectedFile);
 scheduleDraft();
};
form.elements.category.onchange=()=>{
 const next=promptList.find(row=>row[1]===form.elements.category.value);
 if(next)showQuestion(next[0],true);
};
async function clearDraft(){
 selectedFile=null;idempotencyKey=newKey();
 releasePreview();$('upload-file').value='';
 $('record-time').textContent='00:00';$('indicator').textContent='待录音';
 $('record-message').textContent='限录 2 分钟，也可上传 3 MB 以内的录音。';
 clearTimeout(saveTimer);
 draftQueue=draftQueue.catch(()=>{}).then(forgetDraft).catch(()=>{});
 await draftQueue;
}

function newKey(){return crypto.randomUUID()}
function elem(tag,text,cls){
 const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;
}
function action(label,handler,cls=''){
 const b=elem('button',label,cls);b.type='button';b.onclick=handler;return b;
}
function status(node,msg){node.textContent=msg;node.hidden=!msg}
function gate(node,label){
 node.replaceChildren();node.hidden=false;
 if(!online){node.textContent='审核台暂未开放，当前没有连接云端。';return}
 const input=elem('input');input.type='file';input.hidden=true;
 const notice=elem('p','','status');
 input.onchange=async()=>{const file=input.files[0];input.value='';try{if(file)await unlock(file)}catch(e){notice.textContent=e.message}};
 node.append(action('选择审核凭证登录',()=>input.click(),'primary'),input,notice);
}
function errorPanel(node,error,retry){
 node.replaceChildren();
 if(error.status===401){gate(node,'登录后查看');return}
 node.append(elem('p',error.message,'status'));
 if(retry)node.append(action('重试',retry,'quiet'));
}
function safelyAudio(value){
 if(!value)return '';
 const u=new URL(value,new URL('./',location.href));return u.origin===location.origin ? u.href : '';
}
function updateParams(){
 const url=new URL(location.href);url.searchParams.set('tab',tab);
 const region=tab==='submit'?form.elements.region.value||area:area;
 if(region)url.searchParams.set('region',region);else url.searchParams.delete('region');
 if(tab==='submit'&&activePrompt){
  url.searchParams.set('prompt',activePrompt);
  if(params.has('category'))url.searchParams.set('category',form.elements.category.value);
 }else url.searchParams.delete('prompt');
 if(region!==params.get('region'))url.searchParams.delete('station');
 else if(station)url.searchParams.set('station',station);
 url.searchParams.delete('studio');
 history.replaceState(null,'',url);
}
function isAuthed(){return !!session?.signedIn}
function clearTracks(){if(mediaStream){for(const track of mediaStream.getTracks())track.stop();mediaStream=null}}
function stopRecording(){if(recorder?.state==='recording')recorder.stop()}
function releasePreview(){
 $('draft-tools').hidden=true;$('save-audio').removeAttribute('href');
 if(previewUrl)URL.revokeObjectURL(previewUrl);
 previewUrl='';$('preview').pause();$('preview').removeAttribute('src');$('preview').load();$('preview').hidden=true;
}
function selectFile(file,restore=false){
 if(!file||uploading)return;
 if(file.size>3*1024*1024||file.size<32){$('record-message').textContent='请选 3 MB 以内的有效录音。'+(selectedFile?'目前仍保留上一段。':'');return}
 releasePreview();selectedFile=file;idempotencyKey=newKey();
 previewUrl=URL.createObjectURL(file);$('preview').src=previewUrl;$('preview').hidden=false;
 $('save-audio').hidden=false;$('save-audio').href=previewUrl;$('save-audio').download=file.name;
 $('record').querySelector('span').textContent='重新录音';
 $('indicator').textContent='可试听';$('draft-tools').hidden=false;
 $('record-message').textContent='可以试听或重录。草稿仅在本标签页保留 24 小时。';
 if(!restore)persistDraft().catch(()=>{$('record-message').textContent='本机未能自动保存。离开前请先下载录音。'});
}
function recordingUi(live){
 const b=$('record');b.classList.toggle('recording',live);b.querySelector('span').textContent=live?'停止录音':selectedFile?'重新录音':'开始录音';
 $('indicator').textContent=live?'录音中':selectedFile?'可试听':'待录音';
 if(live){$('record-time').textContent='00:00';scope.start(mediaStream)}
 else scope.reset();
 $('discard').disabled=live;$('preview').hidden=live||!selectedFile;
 $('draft-tools').hidden=live||!selectedFile;
 $('upload-file').disabled=live;$('submit-button').disabled=live||uploading||!online;
}
async function record(){
 if(recorder?.state==='recording'){stopRecording();return}
 if(uploading||recorder)return;
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){$('record-message').textContent='此浏览器未提供录音，可选择已有的音频文件。';return}
 $('preview').pause();
 const epoch=++recordEpoch;$('record').disabled=true;$('upload-file').disabled=true;$('submit-button').disabled=true;
 try{
  const stream=await navigator.mediaDevices.getUserMedia({audio:true});
  if(epoch!==recordEpoch||tab!=='submit'){stream.getTracks().forEach(track=>track.stop());recordingUi(false);return}
  mediaStream=stream;
  const type=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
  const current=new MediaRecorder(stream,{audioBitsPerSecond:96000,...(type?{mimeType:type}:{})});recorder=current;
  const chunks=[];let bytes=0,failed=false;
  current.ondataavailable=e=>{if(e.data.size){chunks.push(e.data);bytes+=e.data.size;if(bytes>=3*1024*1024)stopRecording()}};
  current.onerror=()=>{failed=true;$('record-message').textContent='录音中断，请重录或选择文件。';stopRecording();clearTracks()};
  current.onstop=()=>{
   clearInterval(timer);clearTracks();recordingUi(false);recorder=null;
   if(!failed&&chunks.length){
    const mime=(current.mimeType||chunks[0].type||'audio/webm').split(';')[0];
    const ext=mime.includes('mp4')?'m4a':mime.includes('ogg')?'ogg':'webm';
    selectFile(new File(chunks,'我的方言.'+ext,{type:mime}));$('upload-file').value='';
   }
  };
  current.start(500);recordStart=Date.now();recordingUi(true);$('record-message').textContent='录好了就点停止，先听听自己的乡音。';
  timer=setInterval(()=>{const sec=Math.floor((Date.now()-recordStart)/1000);$('record-time').textContent=clock(sec);if(sec>=120)stopRecording()},500);
 }catch(e){recorder=null;clearTracks();recordingUi(false);$('record-message').textContent=e.name==='NotAllowedError'?'麦克风权限未开启，可允许录音或选择文件。':'无法启动麦克风，可选择音频文件。'}
 finally{$('record').disabled=false}
}
function playClip(r,host){
 if(r.id){const go=action('▶ 听这段',async()=>{go.disabled=true;go.textContent='加载中…';try{const url=await voiceURL('ugc:'+r.id);if(!go.isConnected){URL.revokeObjectURL(url);return}const a=elem('audio');a.controls=true;a.src=url;go.replaceWith(a);a.play().catch(()=>{});}catch(e){go.disabled=false;go.textContent='重试播放';go.title=e.message}},'quiet');host.append(go);return}
 const src=safelyAudio(r.audio||r.playbackAudio||r.target);if(!src)return;
 const a=elem('audio');a.controls=true;a.preload='none';a.src=src;a.setAttribute('aria-label','试听 '+(r.title||'录音'));host.append(a);
}
function clipCard(r,context){
 const card=elem('article',undefined,'clip');card.append(elem('h3',r.title||'方言录音'));
 const meta=[r.region,r.language,voiceNames[r.voice],labels[r.category],r.nickname].filter(Boolean);
 if(context!=='public'){
  const tag=elem('strong',statusLabels[r.status]||'待核实','clip-status');tag.dataset.state=r.status;
  card.prepend(tag);
  if(r.createdAt)meta.push(new Date(r.createdAt).toLocaleDateString('zh-CN'));
 }
 card.append(elem('p',meta.join(' · '),'meta'));if(r.meaning)card.append(elem('p',r.meaning));
 playClip(r,card);if(r.reason&&context!=='public')card.append(elem('p','审核说明：'+r.reason,'note'));
 if(context==='public'){
  const host=elem('div');card.append(host);renderVotes(host,r.target);
  card.append(action('我也说一句',()=>{
   if(!selectedFile&&!form.elements.title.value){
    area=r.region;$('area').value=area;
    const q=homePrompts(area,counts.get(area)).find(row=>row[1]===r.category);
    chooseRegion(area,q?.[0]);form.elements.language.value=r.language||form.elements.language.value;
   }
   switchTab('submit');$('record').focus();
  },'quiet'));
 }else if(context==='mine'){
  const result=elem('p','','status');
  card.append(action('撤回并删除',async e=>{
   if(!confirm('撤回并删除这段投稿及其音频？此操作无法恢复。'))return;
   e.currentTarget.disabled=true;
   try{await requestJson('/withdraw',{id:r.id});$('sent').hidden=true;await renderMine(viewRevision)}
   catch(err){result.textContent=err.message;card.querySelector('button').disabled=false}
  },'danger'),result);
 }else if(context==='review'){addModeration(card,r)}
 return card;
}
function requestJson(path,body){
 return communityRequest(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
}
function addModeration(card,r){
 const group=elem('div',undefined,'actions'),note=elem('input');note.maxLength=250;note.placeholder='给投稿人的审核说明';note.setAttribute('aria-label','审核说明');
 const result=elem('p','','status'),moderate=async(actionName,replacement)=>{
  if((actionName==='reject'||actionName==='hide')&&!note.value.trim()){
   result.textContent='请填写原因，方便投稿人修改或了解。';note.focus();return;
  }
  if(actionName==='replace'&&!confirm('发布所选新录音并撤下旧版？'))return;
  for(const b of group.querySelectorAll('button'))b.disabled=true;
  try{await requestJson('/moderation',{target:r.target,action:actionName,reason:note.value.trim(),replacement});await renderReview(viewRevision)}
  catch(err){result.textContent=err.message;for(const b of group.querySelectorAll('button'))b.disabled=false}
 };
 if(r.status!=='rejected')group.append(note);
 const ops={pending:[['通过并上线','approve'],['不通过','reject']],published:[['撤下','hide']],hidden:[['恢复','restore']],rejected:[['退回待审核','reopen']]};
 for(const [text,op] of (ops[r.status]||[]))group.append(action(text,()=>moderate(op),op==='approve'?'primary':''));
 if(r.status==='published'){
  const picker=action('选择替换录音',async()=>{
   picker.disabled=true;
   const select=elem('select'),choices=new Map(),audition=elem('div',undefined,'replacement');
   audition.hidden=true;
   select.setAttribute('aria-label','选择本地区待审投稿');
   select.onchange=()=>{
    for(const audio of audition.querySelectorAll('audio'))audio.pause();
    const choice=choices.get(select.value);
    audition.hidden=!choice;audition.replaceChildren();
    if(!choice)return;
    audition.append(elem('strong','候选录音 · '+choice.title),elem('p',[choice.language,choice.nickname,choice.meaning].filter(Boolean).join(' · '),'meta'));
    playClip(choice,audition);
   };
   select.add(new Option('选择本地区待审投稿',''));
   let nextPage=0;
   const load=async()=>{
    loadMore.disabled=true;
    try{
     const page=await communityRequest('/moderation?status=pending&region='+encodeURIComponent(r.region)+'&offset='+nextPage);
     for(const c of page.clips){choices.set(c.target,c);select.add(new Option(c.title,c.target))}
     nextPage=page.nextOffset;loadMore.hidden=nextPage===null;
     result.textContent=select.length===1?'本地区还没有可替换的待审投稿。':'';
    }catch(err){result.textContent=err.message}
    finally{loadMore.disabled=false}
   };
   const loadMore=action('更多待审投稿',load);
   group.append(select,loadMore,audition,action('确认替换',()=>{if(select.value)moderate('replace',select.value);else select.focus()}));
   picker.remove();await load();
  });
  group.append(picker);
 }
 card.append(group,result);
}
function publicRows(){
 const visible=publicClips.filter(r=>!area||r.region===area);
 const list=$('public-list');list.replaceChildren();
 if(!visible.length){
  const row=elem('p',area?'还没有来自这里的玩家投稿。':'第一段玩家原声，等你来录。','empty');
  row.append(action(area?'给'+area+'录一句':'录一句',()=>{if(!selectedFile&&!form.elements.title.value)chooseRegion(area);switchTab('submit')},'quiet'));list.append(row);
 }else for(const r of visible.slice(0,publicLimit))list.append(clipCard(r,'public'));
 $('more-public').hidden=visible.length<=publicLimit;
}
async function renderListen(rev){
 const list=$('public-list');list.textContent='正在载入投稿…';$('more-public').hidden=true;
 try{const {clips}=await communityRequest('/feed');if(rev!==viewRevision)return;publicClips=clips||[];publicRows()}
 catch(err){if(rev===viewRevision)errorPanel(list,err,()=>switchTab('listen'))}
}
async function renderMine(rev){
 const host=$('mine-list');if(!session){host.textContent='正在读取账号…';return}
 $('guest-notice').hidden=isAuthed();
 if(!isAuthed()&&!session.guest){host.replaceChildren(elem('p','此浏览器还没有访客投稿。','empty'),action('录下第一句',()=>switchTab('submit')));return}
 host.textContent='正在载入…';
 try{const {clips}=await communityRequest('/mine');if(rev!==viewRevision)return;host.replaceChildren();
  if(!clips.length){host.append(elem('p','还没有投稿。','empty'),action('录下第一句',()=>switchTab('submit')))}
  else{
   if(!$('sent').hidden)host.append(action('再录一句',()=>switchTab('submit'),'quiet'));
   for(const r of clips)host.append(clipCard(r,'mine'));
  }
 }catch(err){if(rev===viewRevision)errorPanel(host,err,()=>switchTab('mine'))}
}
async function renderReview(rev,more=false){
 const host=$('review-list');$('more-review').hidden=true;
 $('review-controls').hidden=!session?.admin;
 if(!session){host.textContent='正在读取账号…';return}
 if(!session.admin){if(!isAuthed())gate(host,'登录审核账号');else host.textContent='当前账号没有审核权限。';return}
 const choice=$('review-filter').value;
 $('archive-search').hidden=choice!=='archive';
 if(!more){offset=null;host.textContent='正在载入…'}
 try{
  const query=new URLSearchParams({status:choice,offset:String(more?offset:0)});
  if(choice==='archive')query.set('q',$('archive-query').value.trim());
  const data=await communityRequest('/moderation?'+query);
  if(rev!==viewRevision||choice!==$('review-filter').value)return;
  if(!more)host.replaceChildren();
  const rows=choice==='feedback'?data.flagged:data.clips;
  for(const r of rows||[]){
   if(choice==='feedback'){
    const card=elem('article',undefined,'clip');card.append(elem('h3',r.title||r.target),elem('p',[r.region,'赞 '+r.up,'踩 '+r.down].filter(Boolean).join(' · '),'meta'));
    if(r.reasons){const reasons=Array.isArray(r.reasons)?r.reasons.map(x=>typeof x==='string'?x:x.reason?x.reason+(x.count?' ×'+x.count:''):'').filter(Boolean).join('、'):Object.entries(r.reasons).map(([key,n])=>key+' ×'+n).join('、');if(reasons)card.append(elem('p',reasons,'feedback'))}
    playClip(r,card);addModeration(card,{...r,status:r.hidden?'hidden':'published'});host.append(card);
   }else host.append(clipCard(r,'review'));
  }
  if(!host.childElementCount)host.append(elem('p','暂无相关录音。','empty'));
  offset=data.nextOffset??null;$('more-review').hidden=offset===null;
 }catch(err){if(rev===viewRevision)errorPanel(host,err,()=>switchTab('review'))}
}
function switchTab(next){
 if(!tabs.has(next))next='submit';
 if(next!=='mine')$('sent').hidden=true;
 if(tab==='submit'&&next!=='submit'){recordEpoch++;stopRecording()}
 for(const a of document.querySelectorAll('audio')){a.pause();if(a.closest('.clip'))releaseVoice(a)}
 tab=next;updateParams();const rev=++viewRevision;
 for(const section of document.querySelectorAll('section.pane'))section.hidden=section.id!==tab;
 for(const b of document.querySelectorAll('button[data-tab]')){
  if(b.dataset.tab===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
 }
 if(tab==='listen'){publicLimit=12;renderListen(rev)}
 if(tab==='submit')uploadGate();
 if(tab==='mine')renderMine(rev);
 if(tab==='review')renderReview(rev);
}
async function loadSession(){
 try{
  session=await communityRequest('/session');status($('service-status'),'');
  const account=$('account');account.replaceChildren();
  if(session.admin)account.append(action('退出审核',signOut,'quiet'));else account.textContent=online?'免注册':'可录音';
  document.querySelector('[data-tab=review]').hidden=!session.admin;
  if(tab==='submit')uploadGate();else if(tab!=='listen')switchTab(tab);
 }catch(err){session=null;const box=$('service-status');box.hidden=false;box.replaceChildren(document.createTextNode('暂时无法读取账号。 '),action('重试',loadSession));if(tab==='submit')$('submit-gate').textContent='连接账号服务后即可投稿。';if(tab==='mine')$('mine-list').textContent='账号服务暂不可用。';if(tab==='review')$('review-list').textContent='账号服务暂不可用。'}
}
async function loadRegions(){
 const [res,draft]=await Promise.all([fetch('national/coverage.json'),readDraft().catch(()=>null)]);
 if(!res.ok)throw Error('地区列表加载失败。');
 const forEar=params.get('prompt')==='tongue';

 if(forEar||!area){
  const topics=await fetch('assets/ear-stations.json').then(r=>r.json()).catch(()=>[]);
  for(const item of topics)if(!item.unplaced){
    const phrase=item.examples?.split('（')[0];
    listeningTopics.set(item.region,(phrase?'试着说“'+phrase+'”。':'挑一个本地常用词。')+'先单说，再放进一句家乡话里，按平时的读法就好。');
  }
 }
 counts=new Map((await res.json()).filter(r=>r.audio>0||r.records>0).map(r=>[r.region,r.categories]));
 const names=Array.from(counts.keys()).sort((a,b)=>a.localeCompare(b,'zh-CN'));
 for(const name of names){$('area').add(new Option(name,name));form.elements.region.add(new Option(name,name))}
 if(!counts.has(area))area='';
 $('area').value=area;
 if(searchBox.open)filterRegions();
 const resume=draft&&draft.expires>Date.now()&&(tab!=='submit'||!area||area===draft.fields.region||params.has('studio'));
 const localPrompts=questions(area,counts.get(area));
 const requested=localPrompts.find(row=>row[0]===activePrompt)||localPrompts.find(row=>row[1]===params.get('category'));
 chooseRegion(resume?draft.fields.region:area,resume?draft.prompt:requested?.[0]);
 if(resume&&!selectedFile&&!recorder&&!form.elements.title.value){
  for(const [key,value] of Object.entries(draft.fields))if(['language','category','voice','nickname','title','meaning'].includes(key))form.elements[key].value=value;
  if(draft.file){
   selectFile(draft.file,true);
   $('record-message').textContent=params.has('studio')?'来自「鸡同鸭讲」。听一遍，再确认地区、方言和原话。':'已接回本机草稿，确认后再投稿。可随时清除。';
  }
  if(!draft.file){$('draft-tools').hidden=false;$('save-audio').hidden=true;}
  idempotencyKey=draft.requestKey||newKey();
 }
 loadLanguages().catch(()=>{});
 fetch('assets/regional-guides/guides.json').then(r=>r.json()).then(data=>{guides=data;showPeople()}).catch(()=>{});
}
form.addEventListener('input',()=>{idempotencyKey=newKey();$('upload-status').textContent='';scheduleDraft()});
form.onsubmit=async e=>{
 if(!online){e.preventDefault();$('upload-status').textContent=pendingMessage;return}
 e.preventDefault();if(uploading||recorder?.state==='recording')return;
 if(!form.reportValidity())return;
 if(!selectedFile){$('upload-status').textContent='请先录音或选择一个音频文件。';return}
 const data=new FormData(form);
 for(const [key,val] of data)if(typeof val==='string')data.set(key,val.trim());
 if(!data.get('title'))data.set('title',data.get('region')+' · '+data.get('language')+'原声');
 data.set('consent','yes');data.set('audio',selectedFile);data.set('idempotencyKey',idempotencyKey);
 uploading=true;const all=[...form.querySelectorAll('input,select,textarea,button')];all.forEach(el=>el.disabled=true);$('upload-status').textContent='正在上传…';
 try{
  if(!isAuthed()){
    await communityRequest('/guest',{method:'POST',headers:{'X-Guest-Intent':'submit'}});
    session=await communityRequest('/session');
    if(!session.guest&&!isAuthed())throw Error('浏览器未能保存投稿凭证。请允许本站保存数据，录音已保留。');
  }
  await communityRequest('/submissions',{method:'POST',body:data});
  area=form.elements.region.value;form.reset();if(area)form.elements.region.value=area;
  await clearDraft();recordingUi(false);chooseRegion(area);$('sent').hidden=false;$('upload-status').textContent='';
  switchTab('mine');
 }catch(err){$('upload-status').textContent=err.status===401?'投稿凭证已过期，请再次提交。':err.message;}
 finally{uploading=false;all.forEach(el=>el.disabled=false);uploadGate()}
};
for(const b of document.querySelectorAll('button[data-tab]'))b.onclick=()=>switchTab(b.dataset.tab);
$('area').onchange=e=>{area=e.target.value;publicLimit=12;updateParams();publicRows();if(!selectedFile&&!form.elements.title.value)chooseRegion(area)};
$('review-filter').onchange=()=>renderReview(++viewRevision);
$('more-public').onclick=()=>{publicLimit+=12;publicRows()};
$('more-review').onclick=()=>renderReview(viewRevision,true);
$('record').onclick=record;
$('upload-file').onchange=e=>{if(e.target.files[0]){selectFile(e.target.files[0]);e.target.value=''}};
$('preview').onloadedmetadata=e=>{if(Number.isFinite(e.target.duration))$('record-time').textContent=clock(Math.ceil(e.target.duration))};
$('preview').onerror=()=>{if(previewUrl)$('record-message').textContent='当前浏览器无法试听此音频。请换一个音频文件。'};
$('discard').onclick=async()=>{
 if(!confirm('清除这段录音和填写的内容？'))return;
 const original=form.elements.region.value;
 form.reset();await clearDraft();recordingUi(false);chooseRegion(original,activePrompt);$('upload-status').textContent='';
};
document.addEventListener('play',e=>{if(e.target.tagName==='AUDIO')for(const a of document.querySelectorAll('audio'))if(a!==e.target)a.pause()},true);
window.addEventListener('pagehide',e=>{recordEpoch++;stopRecording();clearTracks();scope.reset();if(!e.persisted&&previewUrl)URL.revokeObjectURL(previewUrl)});
const station=params.get('station');
if(station&&/^[a-z0-9-]{1,150}$/i.test(station))$('map-link').href='./#'+station;
switchTab(params.get('tab')||'submit');
loadSession();loadRegions().catch(err=>{status($('service-status'),err.message+' 请刷新后重试。')});

$('archive-search').onsubmit=e=>{e.preventDefault();renderReview(++viewRevision)};
