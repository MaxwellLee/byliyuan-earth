import {communityRequest,online} from './dialect-api.js';
export {communityRequest};

function mountStyles(){
 if(document.getElementById('community-vote-styles'))return;
 const css=document.createElement('link');css.rel='stylesheet';css.id='community-vote-styles';
 css.href=new URL('community-votes.css?v=1212',import.meta.url);document.head.append(css);
}

export function renderVotes(host,target){
 if(!host||!online)return;
 if(host.firstElementChild?.dataset.clipVote===target&&target)return;
 host.replaceChildren();
 if(!target)return;
 mountStyles();
 const wrap=document.createElement('div');wrap.className='cv-votes';wrap.dataset.clipVote=target;
 wrap.setAttribute('role','group');wrap.setAttribute('aria-label','评价这段录音');
 const status=document.createElement('span');status.className='cv-status';status.setAttribute('role','status');
 const down=document.createElement('button'),up=document.createElement('button');
 const reason=document.createElement('select');reason.hidden=true;reason.setAttribute('aria-label','补充点踩原因');
 for(const text of ['补充原因（可选）','地区或方言标错','听起来像普通话','释义不准确','声音听不清','其他'])reason.add(new Option(text,text.startsWith('补充')?'':text));
 wrap.append(up,down,reason,status);host.append(wrap);
 let mine=0,busy=true,loaded=false;
 for(const [button,label] of [[up,'赞'],[down,'踩']]){
  button.type='button';button.disabled=true;button.setAttribute('aria-pressed','false');
  button.title=button===up?'点赞，听起来很地道':'点踩，反馈录音问题';
  const thumb=document.createElementNS('http://www.w3.org/2000/svg','svg');
  thumb.setAttribute('viewBox','0 0 24 24');thumb.setAttribute('aria-hidden','true');thumb.setAttribute('width','16');thumb.setAttribute('height','16');
  const path=document.createElementNS(thumb.namespaceURI,'path');
  path.setAttribute('d','M7 10H3v11h4V10Zm0 0c3-1 5-5 6-8 2 0 3 1 3 3l-1 4h4c2 0 2.6 1.1 2.2 3L19 19c-.3 1-1 2-2.5 2H7');
  thumb.append(path);
  const text=document.createElement('span');text.textContent=label;
  button.append(thumb,text);
 }
 function show(data){
  loaded=true;mine=Number(data.mine)||0;
  for(const [button,label,count,value] of [[up,'赞',data.up,1],[down,'踩',data.down,-1]]){
   button.lastElementChild.textContent=label+' '+(Number(count)||0);button.setAttribute('aria-pressed',String(mine===value));
  }
  reason.hidden=mine!==-1;if(reason.hidden)reason.value='';
 }
 function message(err){
  status.replaceChildren();
  
  status.textContent=err.message||'暂时无法评价。';
 }
 function ready(){busy=false;up.disabled=false;down.disabled=false;reason.disabled=false}
 async function vote(value,why=''){
  if(busy)return;
  busy=true;up.disabled=true;down.disabled=true;reason.disabled=true;status.replaceChildren();
  try{
   if(!loaded){show(await communityRequest('/votes?target='+encodeURIComponent(target)));}
   show(await communityRequest('/votes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({target,value,reason:why})}));
   status.textContent=why?'已反馈给审核员。':mine===-1?'可补充原因':mine===1?'已点赞':'已取消';
  }catch(err){if(why)reason.value='';message(err)}finally{ready()}
 }
 up.onclick=()=>vote(mine===1?0:1);down.onclick=()=>vote(mine===-1?0:-1);
 reason.onchange=()=>{if(reason.value)vote(-1,reason.value)};
 communityRequest('/votes?target='+encodeURIComponent(target)).then(show).catch(message).finally(ready);
}
