const el = id => document.getElementById(id);
const audio = el('audio');
const raw = (side, clip, ref, author, text) => ({
  side, src:'national/localvoices/audio/xy-'+clip+'.mp3',
  source:'https://web.xiangyin.mobi/#/xy//sentence/'+ref+'$'+clip, author, text
});
const ai = (name, side, text, meaning) => ({
  side, src:'assets/radio-play/'+name+'.mp3', text, meaning,
  author:'Qwen3-TTS · '+(side==='y'?'粤语指令演绎':'程川音色'),
  source:'https://huggingface.co/spaces/Qwen/Qwen3-TTS'
});
const scenes = [
  {id:'tea',short:'茶馆约茶',title:'茶馆里的一句客套',type:'AI 方言演绎',setup:'一位客人起身道别，另一位却拿出了日历。',turns:[
    ai('tea1','y','下次得閒飲茶吖！','下次有空一起喝茶啊。'),
    ai('tea2','s','要得！明天几点钟？我把位子订起。','好啊！明天几点？我先订位置。'),
    ai('tea3','y','我係話得閒再約，仲未定日子㗎。','我是说有空再约，日子还没定呢。')
  ],question:'两个人在哪件事上会错了意？',choices:['是不是已经约好了时间','喝的是哪一种茶','茶钱应该谁来付'],answer:0,explanation:'“得閒飲茶”在这场道别里是说有空再聚。对方当了真，连明天的位子都要订了。'},
  {id:'clock',short:'茶馆等人',title:'迟到的那一位',cities:['广州','成都'],setup:'茶都凉了，约好的人还没到。电话那头传来了一个时间。',turns:[
    raw('y',43372,309,'wogua','现在几点？'),
    raw('s',682,18,'瞬间就换了','醒醒吧，已经 9 点 10 分了。')
  ],question:'第二个人报的是什么时间？',choices:['差十分钟九点','十点零九分','九点十分'],answer:2,explanation:'先听到一声“醒醒吧”，再听数字，成都这位说的是“已经九点十分了”。'},
  {id:'phone',short:'街头来电',title:'电话里打哑谜',cities:['广州','成都'],setup:'一个人卖关子，另一个人急着找人。两句问话对上了吗？',turns:[
    raw('y',43367,396,'wogua','猜猜我是谁。'),
    raw('s',2368,108,'周大俠V5coolboy','你在哪里呢？')
  ],question:'两边各在问什么？',choices:['两人都在问路','一人问身份，一人问位置','一人问时间，一人问价格'],answer:1,explanation:'广州这位想让人猜“是谁”，成都那位只想知道人“在哪里”。'},
  {id:'dinner',short:'晚饭难题',title:'今晚厨房谁当班',cities:['哈尔滨','北京'],setup:'下班路上聊起了家里的厨房。一个人刚问完，另一个人就有了主意。',turns:[
    raw('y',28983,803,'小曲','你们家谁做饭？'),
    raw('s',10322,465,'魔界妖狐','今天晚上我们出去吃饭吧。'),
    raw('y',3314,11,'十步之内','怎么这么远啊？')
  ],question:'北京这位打算怎么解决晚饭？',choices:['自己下厨','出门下馆子','请对方做饭'],answer:1,explanation:'“你们家谁做饭？”问的是谁掌勺，回话的人干脆提议今晚出去吃。再听最后那句，饭馆可真够远的。'},
  {id:'game',short:'再来一局',title:'手柄还没放下',cities:['北京','成都'],setup:'家里传来几声游戏音效，门口突然站了个人。',turns:[
    raw('y',19812,112,'bjeva','一天到晚就知道打游戏！'),
    raw('s',14271,308,'猪咪咪子','我不敢啦，我错啦。')
  ],question:'挨了数落的人怎么接话？',choices:['赶紧认错','央求再玩一局','说是室友在玩'],answer:0,explanation:'成都这位连说两句“我不敢啦，我错啦”。想躲过下一句数落，先把态度拿出来了。'},
  {id:'night',short:'熄灯以后',title:'宿舍里的夜半交响曲',cities:['南京','哈尔滨'],setup:'宿舍熄灯了。一个人准备睡觉，另一个人还有一肚子苦水。',turns:[
    raw('y',25155,125,'夏天呼呼','睡觉了。'),
    raw('s',29380,888,'社','我室友每天晚上打鼾，吵得我睡不着。')
  ],question:'什么声音让人睡不着？',choices:['楼下在装修','闹钟一直响','室友打鼾'],answer:2,explanation:'哈尔滨的朋友抱怨室友每天晚上打鼾。第一句倒是干脆，两个字加个“了”，这就要睡了。'},
  {id:'look',short:'偷看一眼',title:'多看了你一眼',cities:['广州','成都'],setup:'对面的人一直盯着自己看，终于有人忍不住开口了。',turns:[
    raw('y',43375,700,'wogua','你看我干什么？'),
    raw('s',2366,142,'周大俠V5coolboy','我想和你处对象。')
  ],question:'成都这位到底想干什么？',choices:['问路','表白','借东西'],answer:1,explanation:'广州这声“你看我干什么”只想问个究竟，成都这位直接就说“我想和你处对象”。'}
].map(s => ({type:'真人原声拼接',cut:2,...s}));

const current = () => scenes[index];
const city = k => (current().cities||['粤语','四川话'])[k==='y'?0:1];
const scoreKey = 'fy-radio-play-answers-v2';
let solved = {};
try { solved=JSON.parse(localStorage.getItem(scoreKey))||{}; } catch {}
let index=0, answered=false, caption=false, mode='idle', epoch=0, job=null;
let queue=[], position=0, completion='';
const counter = n => String(n).padStart(2,'0');
const isBuiltIn = s => Boolean(s.id);
const progress = () => scenes.filter(isBuiltIn).reduce((acc,s)=>{
  if(solved[s.id]===true) acc.right++;
  if(typeof solved[s.id]==='boolean') acc.done++;
  acc.total++;
  return acc;
},{done:0,right:0,total:0});

function renderPrograms() {
  const {right,total}=progress();
  el('score').textContent='答对 '+right+' / '+total;
  el('stamps').replaceChildren(...scenes.filter(isBuiltIn).map(s=>{
    const mark=document.createElement('i');
    mark.className=solved[s.id]===true?'right':solved[s.id]===false?'wrong':'';
    return mark;
  }));
  const strip=el('programs');
  strip.replaceChildren(...scenes.map((s,i)=>{
    const button=document.createElement('button');
    button.type='button';
    const number=document.createElement('small');
    const state=s.id && solved[s.id];
    number.textContent=state===true?'✓':state===false?'×':counter(i+1);
    if(typeof state==='boolean') button.dataset.state=state?'right':'wrong';
    button.append(number,s.short||'即兴剧场');
    button.setAttribute('aria-pressed',String(i===index));
    button.setAttribute('aria-label','第'+(i+1)+'场 '+(s.short||'即兴剧场')+(state===true?' 已答对':state===false?' 待重试':''));
    button.onclick=()=>showScene(i);
    return button;
  }));
  const tab=strip.children[index];
  if(!tab) return;
  const box=strip.getBoundingClientRect(), chosen=tab.getBoundingClientRect();
  if(chosen.left<box.left||chosen.right>box.right)strip.scrollLeft+=(chosen.left+chosen.right-box.left-box.right)/2;
}
for(let n=0;n<70;n++){
  const bar=document.createElement('i');
  bar.style.setProperty('--h',Math.round(12+Math.abs(Math.sin(n*.41)*Math.cos(n*1.34))*84)+'%');
  bar.style.setProperty('--d',-(n*.91%1)+'s');
  el('meter').append(bar);
}
function setMode(value,label){
  mode=value;
  el('play').classList.toggle('playing',mode==='playing');
  el('play-label').textContent=label;
  document.body.classList.toggle('playing',mode==='playing');
  el('audition').textContent=value==='playing' && queue.some(t=>t.side==='me')?'停止合演':'听合演';
}
function stop(message='点播放，听两地接话'){
  ++epoch;
  audio.onended=audio.onplaying=audio.onerror=null;
  audio.pause();
  if(audio.hasAttribute('src')) { audio.removeAttribute('src');audio.load(); }
  setMode('idle','听对白');
  for(const k of ['y','s']) el('person-'+k).classList.remove('active');
  el('subtitle').hidden=true;
  el('status').textContent=message;
}
function subtitle(){
  const t=queue[position];
  el('subtitle').hidden=!caption||mode==='idle'||!t;
  el('subtitle').textContent=t?city(t.side)+' · '+t.text:'';
}
function play(lines,end='听完了，选一个答案'){
  stop();
  queue=lines;
  completion=end;
  position=0;
  advance(epoch);
}
function advance(token){
  if(token!==epoch)return;
  const line=queue[position];
  if(!line){
    stop(completion);
    el('play-label').textContent='重听';
    return;
  }
  const speaker=line.side==='me'?'我':city(line.side);
  setMode('playing','暂停');
  el('status').textContent='正在接通 '+speaker;
  for(const k of ['y','s'])el('person-'+k).classList.toggle('active',k===line.side);
  audio.onplaying=()=>{if(token===epoch)el('status').textContent=speaker+' · 第 '+(position+1)+' / '+queue.length+' 句';};
  audio.onended=()=>{if(token===epoch){position++;advance(token);}};
  audio.onerror=()=>{
    if(token!==epoch)return;
    stop('播放失败，请重试');
    if(el('booth').open)el(el('booth-preview').hidden?'mic-status':'save-status').textContent='播放失败，请重新点播。';
  };
  subtitle();
  audio.src=line.src;
  audio.play().catch(e=>{if(token===epoch && e.name!=='AbortError')audio.onerror?.();});
}
function playScene(){
  const s=current();
  play(s.turns.slice(0,answered?s.turns.length:s.cut), answered?'本场播完':'听完了，选一个答案');
}
el('play').onclick=()=>{
  if(mode==='playing'){
    audio.pause();
    setMode('paused','继续听');
    el('status').textContent='已暂停';
    return;
  }
  if(mode==='paused'){
    setMode('playing','暂停');
    const token=epoch;
    audio.play().catch(()=>{if(token===epoch)stop('请重新点播');});
    return;
  }
  playScene();
};
el('captions').onclick=()=>{
  caption=!caption;
  el('captions').setAttribute('aria-pressed',String(caption));
  subtitle();
};
for(const k of ['y','s'])el('person-'+k).onclick=()=>{
  const s=current();
  play(s.turns.slice(0,answered?s.turns.length:s.cut).filter(t=>t.side===k),city(k)+' · 单听结束');
};

function reveal(button,n){
  if(answered)return;
  const s=current(), right=n===s.answer;
  answered=true;
  for(const option of el('choices').children)option.disabled=true;
  button.setAttribute('aria-pressed','true');
  const correct=el('choices').children[s.answer];
  correct.classList.add('right');
  correct.firstChild.textContent='✓';
  if(!right){button.classList.add('wrong');button.firstChild.textContent='×';}
  if(s.id){
    solved[s.id]=right;
    try{localStorage.setItem(scoreKey,JSON.stringify(solved));}catch{}
    renderPrograms();
  }
  const {done,total,right:hits}=progress();
  el('question').hidden=true;
  el('result').textContent=right?(hits===total?'全听懂了，'+total+' 场全对！':'听懂了！'):'再听听这一句';
  el('feedback').textContent=s.explanation;
  el('reveal').hidden=el('after').hidden=el('next').hidden=false;
  el('next').textContent=hits===total?'再玩一遍 ↻':done===total?'再听错题 ↻':'下一场 →';
  if(s.cut<s.turns.length)play(s.turns.slice(s.cut),'结尾播完，点重听');
  else if(!right)play(s.turns,'点重听，听完整对白');
  else stop('点播放，听完整对白');
  el('next').focus({preventScroll:true});
  if(el('after').getBoundingClientRect().bottom>window.innerHeight)el('after').scrollIntoView({block:'nearest'});
}
function showScene(i){

  stop();index=i;answered=false;
  const s=current();
  el('credits').closest('details').open=false;
  renderPrograms();
  for(const [id,value] of Object.entries({
    'number':'第 '+counter(i+1)+' 场','production':s.type,'scene-title':s.title,'setup':s.setup,
    'question':s.question,'feedback':'','label-y':city('y'),'label-s':city('s')
  }))el(id).textContent=value;
  for(const k of ['y','s'])el('person-'+k).setAttribute('aria-label','单独听'+city(k));
  el('question').hidden=false;
  el('after').hidden=el('reveal').hidden=el('next').hidden=true;
  el('choices').replaceChildren(...s.choices.map((label,n)=>{
    const button=document.createElement('button');
    button.type='button';
    const key=document.createElement('b');
    key.textContent='ABC'[n];
    button.append(key,label);
    button.onclick=()=>reveal(button,n);
    return button;
  }));
  el('credits').replaceChildren(...s.turns.map(t=>{
    const li=document.createElement('li');
    li.textContent=city(t.side)+' · '+t.text+(t.meaning?'　'+t.meaning:'')+' ';
    if(t.source){
      const a=document.createElement('a');
      a.href=t.source;a.target='_blank';a.rel='noopener';a.textContent=t.author;li.append(a);
    }
    return li;
  }));
  el('notice').textContent=s.cities?'对白由「乡音」独立投稿拼接，文字依投稿题意整理。插画人物为虚构主持人。':'由通义千问合成方言对白。发音为模拟演绎，插画人物为虚构主持人。';
}
el('next').onclick=()=>{
  const {done,total,right}=progress();
  if(right===total){
    solved={};
    try{localStorage.removeItem(scoreKey);}catch{}
  }
  const inOrder=scenes.map((s,i)=>right===total?i:(i+index+1)%scenes.length);
  const next=inOrder.find(i=>{
    const id=scenes[i].id;
    return id&&(done<total?typeof solved[id]!=='boolean':solved[id]!==true);
  });
  showScene(next??0);
  el('programs').scrollIntoView({block:'nearest'});
  el('play').focus({preventScroll:true});
  playScene();
};
showScene(0);
async function applyModeration(){
  let hidden;
  try {
    const {getStationFeed}=await import('./station-community.js');
    hidden=(await getStationFeed()).hidden;
  } catch {}
  if(!Array.isArray(hidden)||!hidden.length)return;
  const previous=current();
  const blocked=new Set(hidden);
  for(let i=scenes.length-1;i>=0;i--){
    if(scenes[i].cities&&scenes[i].turns.some(t=>blocked.has(t.src)))scenes.splice(i,1);
  }
  if(!scenes.includes(previous)){
    el('booth').close();
    showScene(0);
  }else{
    index=scenes.indexOf(previous);
    el('number').textContent='第 '+counter(index+1)+' 场';
    renderPrograms();
  }
}
applyModeration();

// The user's take stays local until they choose to carry it to the submission form.
const booth=el('booth');
let mic, ticks, take, takeURL, session=0;
function clearMic(){
  session++;
  clearInterval(ticks);
  if(mic){
    if(mic.state==='recording')mic.stop();
    mic.stream.getTracks().forEach(track=>track.stop());
    mic=null;
  }
  if(takeURL)URL.revokeObjectURL(takeURL);
  take=takeURL=null;
}
function askForTake(){
  stop();
  clearMic();
  el('booth-preview').hidden=true;
  el('booth-take').hidden=false;
  el('record').disabled=el('cue-line').disabled=false;
  el('record').classList.remove('recording');
  el('record').textContent='开始录音';
  el('mic-status').textContent='用家乡话回一句，最长 30 秒。';
  el('save-status').textContent='会替换投稿页的旧草稿，核对后再提交。';
  el('download').hidden=true;
}
function alternative(){
  askForTake();
  el('record').disabled=!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder;
  const link=document.createElement('a');
  link.href='community.html?tab=submit';
  link.textContent='去投稿页选择音频文件 →';
  link.style.textDecoration='underline';
  el('mic-status').replaceChildren('暂时无法录音，请检查麦克风权限，或',link);
}
el('join').onclick=async()=>{
  askForTake();
  el('cue-line').textContent='▶  '+city('y')+' · '+current().turns[0].text;
  el('words').value='';
  booth.showModal();
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)alternative();
  if(!el('cities').childElementCount){
    try{
      const inventory=await (await fetch('national/coverage.json')).json();
      const regions=Array.from(new Set(inventory.map(row=>row.region)));
      el('cities').replaceChildren(...regions.map(name=>new Option(name,name)));
    }catch{}
  }
};
el('cue-line').onclick=()=>play([current().turns[0]]);
el('redo').onclick=askForTake;
el('close').onclick=()=>booth.close();
booth.onclose=()=>{stop();clearMic();};
el('record').onclick=async()=>{
  if(mic?.state==='recording'){
    mic.stop();
    clearInterval(ticks);
    return;
  }
  stop();
  const token=++session;
  const record=el('record');
  record.disabled=el('cue-line').disabled=true;
  el('mic-status').textContent='正在连接麦克风…';
  let stream;
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:{noiseSuppression:true,echoCancellation:true},video:false});
    if(session!==token || !booth.open){
      stream.getTracks().forEach(track=>track.stop());
      return;
    }
    const chunks=[];
    const type=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
    mic=new MediaRecorder(stream,type?{mimeType:type}:{});
    const started=performance.now();
    const timer=()=>{
      const seconds=Math.floor((performance.now()-started)/1000);
      el('mic-status').textContent='录音中 · '+counter(seconds)+' / 30 秒';
      if(seconds>=30&&mic?.state==='recording')mic.stop();
    };
    mic.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    mic.onerror=()=>{if(session===token)alternative();};
    mic.onstop=()=>{
      stream.getTracks().forEach(track=>track.stop());
      if(token!==session)return;
      clearInterval(ticks);
      if(!chunks.length || performance.now()-started<600){
        askForTake();
        el('mic-status').textContent='刚才太短了，请再说一遍。';
        return;
      }
      const mime=(mic.mimeType||chunks[0].type||'audio/webm').split(';')[0];
      const ext=mime==='audio/mp4'?'m4a':mime==='audio/ogg'?'ogg':'webm';
      take=new File(chunks,'即兴对答.'+ext,{type:mime});
      takeURL=URL.createObjectURL(take);
      el('cue-line').disabled=false;
      el('booth-take').hidden=true;
      el('booth-preview').hidden=false;
      el('audition').focus();
    };
    mic.start();
    record.disabled=false;
    record.textContent='停止录音';
    record.classList.add('recording');
    timer();
    ticks=setInterval(timer,200);
  }catch{
    stream?.getTracks().forEach(track=>track.stop());
    if(token===session)alternative();
  }
};
el('audition').onclick=()=>{
  if(mode==='playing'&&queue.some(t=>t.side==='me')){stop();return;}
  play([current().turns[0],{side:'me',src:takeURL,text:el('words').value}],'合演结束');
};
el('send').onclick=async()=>{
  if(!take)return;
  const token=session;
  const region=el('city').value.trim(),title=el('words').value.trim();
  el('send').disabled=true;
  try{
    const {rememberDraft}=await import('./community-recording.js');
    if(session!==token)return;
    await rememberDraft({file:take, fields:{region,title,category:'daily'},prompt:'free'});
    if(session!==token)return;
    const destination=new URL('community.html',location.href);
    destination.searchParams.set('tab','submit');
    destination.searchParams.set('studio','1');
    if(region)destination.searchParams.set('region',region);
    location.assign(destination.href);
  }catch{
    if(session!==token)return;
    el('save-status').textContent='草稿保存失败，可先下载自己的录音，再到投稿页选文件。';
    el('download').href=takeURL;
    el('download').download=take.name;
    el('download').hidden=false;
  }finally{
    el('send').disabled=false;
  }
};
window.addEventListener('pagehide',()=>{
  if(booth.open)booth.close();
  clearMic();stop();job?.abort();
});