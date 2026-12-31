import {createMapPortrait} from './map-portrait.js?v=20261129-jiangling';
import {regionalAudio} from './voice-filters.js?v=20261129-atlas2';
const quickSheet = 'assets/regional-guides/map-portraits-v3.webp';
const detailSheet = 'assets/regional-guides/map-portraits-160-v3.webp';
const decoded = new Map();

function decodePortrait(url) {
 let pending = decoded.get(url);
 if (!pending) {
  const image = new Image();
  image.fetchPriority = 'low';
  image.src = url;
  pending = image.decode().then(() => image).catch(() => {
   decoded.delete(url);
   return null;
  });
  decoded.set(url, pending);
  if (decoded.size > 20) decoded.delete(decoded.keys().next().value);
 }
 return pending;
}

function showOriginal(element, guide, enabled) {
 if (element.tagName === 'IMG') {
  const url = enabled ? guide?.image : guide?.thumb || guide?.image;
  if (url && element.getAttribute('src') !== url) element.src = url;
  return;
 }
 if (enabled) element.style.setProperty('--portrait-original', 'url("' + guide.image + '")');
 else element.style.removeProperty('--portrait-original');
 element.classList.toggle('portrait-original', enabled);
}

// Portraits share a geographic anchor with the map. Their ordering only affects overlap.
export function regionMarkers(layer,cities,project,onSelect){
 const stage=layer.parentElement,points=[],fragment=document.createDocumentFragment();
 const members=new Map(),cells=new Map(),cellSize=48;
 let activeId='',activeGender='',selectedPoint=null,hovered=null,rect=null;
 let latest=null,frame=0,hoverTimer=0,detailTimer=0;
 let disposed=false,quickReady=false,wantsDetail=false,detailLoading=false;
 let lastZoom=1,retryAfter=0;
 const connection=navigator.connection;
 const deferOverview=connection?.saveData||['slow-2g','2g'].includes(connection?.effectiveType)
  ||(connection?.effectiveType==='3g'&&matchMedia('(pointer:coarse)').matches);
 function loadDetailSheet(){
  if(disposed||!quickReady||detailLoading||Date.now()<retryAfter||layer.classList.contains('sharp-map'))return;
  detailLoading=true;
  decodePortrait(detailSheet).then(image=>{
   detailLoading=false;
   if(disposed)return;
   if(!image){retryAfter=Date.now()+3000;return;}
   layer.style.setProperty('--map-portrait-sheet','url("'+detailSheet+'")');
   layer.classList.add('sharp-map');
  });
 }
 // Let the small sheet reach the screen before any overview upgrade can use bandwidth.
 decodePortrait(quickSheet).then(()=>{
  if(disposed)return;
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   if(disposed)return;
   quickReady=true;
   if(wantsDetail)loadDetailSheet();
   else if(!deferOverview)detailTimer=setTimeout(loadDetailSheet,650);
  }));
 });
 function upgrade(p,isCurrent,element){
  const guide=p.city.guide?.[p.sex];
  if(!guide?.image)return;
  decodePortrait(guide.image).then(image=>{
   if(image&&!disposed&&isCurrent())showOriginal(element,guide,true);
  });
 }
 const cellKey=(col,row)=>col+','+row;
 function indexPoint(p){
  const left=Math.floor((p.hitX-p.h*.29)/cellSize),right=Math.floor((p.hitX+p.h*.29)/cellSize);
  const top=Math.floor((p.y-p.h)/cellSize),bottom=Math.floor((p.y+2)/cellSize);
  for(let row=top;row<=bottom;row++)for(let col=left;col<=right;col++){
   const key=cellKey(col,row);
   if(!cells.has(key))cells.set(key,[]);
   cells.get(key).push(p);
  }
 }

 const sexTitle={male:'男向导',female:'女向导'};
 for(const city of cities){
  const anchor=project([city.lng,city.lat]);
  for(const sex of ['male','female']){
   const button=document.createElement('button');button.type='button';button.className='city-marker map-guide';
   button.dataset.city=city.id;button.dataset.gender=sex;
   const hasVoice=city.samples?.some(r=>r.guideEligible&&r.voice===sex);
   const voiceCaption=city.topicCaption||(hasVoice?sexTitle[sex]:city.samples?.some(regionalAudio)?'地区原声':city.earCaption||sexTitle[sex]+' · 原声待补');
   const title=city.name+' · '+voiceCaption;
   button.setAttribute('aria-label',title+(hasVoice?'，播放本类下一段':''));
   const image=createMapPortrait(city.guide?.[sex]);
   const label=document.createElement('span');label.className='guide-label';label.textContent=city.name;label.dataset.caption=voiceCaption;
   button.append(image,label);fragment.append(button);
   const foot=project(city.mapAnchor?.[sex]||[city.lng,city.lat]);
   const p={city,sex,anchor,foot,button,x:0,y:0,h:0,visible:false};
   button.onclick=e=>{
    const target=e.detail?pick(e.clientX,e.clientY)||p:p;
    onSelect(target.city.id,target.sex);
   };
   points.push(p);members.set(city.id+'|'+sex,p);
  }
 }
 layer.replaceChildren(fragment);
 // Move one painted overlay over the static portrait layer. The hit map and keyboard
 // buttons stay in place, so an enlarged portrait cannot intercept its neighbour.
 const spotlight=document.createElement('div'),caption=document.createElement('span');
 spotlight.className='guide-spotlight';spotlight.hidden=true;spotlight.setAttribute('aria-hidden','true');
 caption.className='guide-label';spotlight.append(caption);layer.append(spotlight);
 let overlayImage=null;
 function positionSpotlight(p){
  spotlight.style.transform=`translate(${p.x}px,${p.y}px)`;
 }
 function highlight(p){
  if(p===hovered)return;
  clearTimeout(hoverTimer);
  hovered?.button.classList.remove('is-hovered');hovered=p;
  if(!p){
   spotlight.hidden=true;stage.classList.remove('over-guide');
   selectedPoint?.button.classList.remove('hide-caption');return;
  }
  p.button.classList.add('is-hovered');stage.classList.add('over-guide');
  selectedPoint?.button.classList.toggle('hide-caption',p!==selectedPoint);
  const source=p.button.firstElementChild;
  if(overlayImage?.tagName!==source.tagName){
   overlayImage?.remove();overlayImage=source.cloneNode(false);spotlight.prepend(overlayImage);
  }else if(source.tagName==='IMG'){
   if(overlayImage.src!==source.src)overlayImage.src=source.src;
  }else{
   overlayImage.style.backgroundPosition=source.style.backgroundPosition;
  }
  const guide=p.city.guide?.[p.sex];
  showOriginal(overlayImage,guide,false);
  if(guide?.image){
   const sharpen=()=>upgrade(p,()=>hovered===p,overlayImage);
   if(decoded.has(guide.image))sharpen();
   else hoverTimer=setTimeout(sharpen,100);
  }
  caption.textContent=p.city.name;
  caption.dataset.caption=p.button.lastElementChild.dataset.caption;
  positionSpotlight(p);spotlight.hidden=false;
 }
 function pick(clientX,clientY){
  if(!rect)rect=stage.getBoundingClientRect();
  const mx=clientX-rect.left,my=clientY-rect.top;
  let closest=null,best=Infinity;
  for(const p of cells.get(cellKey(Math.floor(mx/cellSize),Math.floor(my/cellSize)))||[]){
   const dx=mx-p.hitX,dy=my-(p.y-p.h*.48);
   if(Math.abs(dx)>p.h*.29||my<p.y-p.h||my>p.y+2)continue;
   const score=(dx*1.8)**2+dy**2;
   if(score<best){best=score;closest=p;}
  }
  if(!closest){
   const retained=[hovered,selectedPoint].find(p=>p?.visible&&Math.abs(mx-p.x)<p.h*.37&&my>=p.y-p.h*1.65&&my<=p.y);
   if(retained)closest=retained;
  }
  return closest;
 }
 function clearHover(){
  if(frame)cancelAnimationFrame(frame);
  frame=0;latest=null;highlight(null);
 }
 function updateHover(){
  frame=0;if(latest)highlight(pick(latest.clientX,latest.clientY));
 }
 function resetBounds(){rect=null;}
 window.addEventListener('scroll',resetBounds,{capture:true,passive:true});
 stage.addEventListener('pointerenter',resetBounds);
 stage.addEventListener('pointermove',e=>{
  if(e.pointerType==='touch'||e.buttons){clearHover();return;}
  latest=e;if(!frame)frame=requestAnimationFrame(updateHover);
 },{passive:true});
 stage.addEventListener('click',e=>{
  if(!e.detail||e.target.closest('.map-guide'))return;
  const p=pick(e.clientX,e.clientY);if(p)onSelect(p.city.id,p.sex);
 });
 stage.addEventListener('pointerleave',clearHover);
 stage.addEventListener('pointerdown',clearHover);
 function render(view){
  cells.clear();resetBounds();
  const {width,height,scale,tx,ty,k}=view,compact=width<560,overview=k<.9999;
  if(k>1&&k>lastZoom){wantsDetail=true;loadDetailSheet();}
  lastZoom=k;
  const h=Math.round(Math.min(41,Math.max(compact?19:25,Math.round(width*.029)))*Math.min(1.82,Math.max(.8,k**.38)));
  layer.style.setProperty('--guide-height',h+'px');stage.dataset.viewMode=overview?'overview':'all';
  let visible=0;
  for(const p of points){
   const selected=p.city.id===activeId&&p.sex===activeGender;
   // Both soles stay on the prechecked land segment, even when zoomed far in.
   const vx=(p.foot[0]-p.anchor[0])*scale,vy=(p.foot[1]-p.anchor[1])*scale;
   const compression=Math.min(1,(compact?5:8)/(Math.hypot(vx,vy)||1));
   const x=tx+scale*p.anchor[0]+vx*compression,y=ty+scale*p.anchor[1]+vy*compression;
   const representative=p.city.mapAnchor?.representative&&p.sex===(p.city.id===activeId?activeGender:(p.city.guideGender||'male'));
   const allowed=p.city.matchingVoices;
   const show=!(p.city.earType==='study'&&!p.city.samples?.length&&!p.city.earMatch)&&(!allowed||allowed.has(p.sex))&&(!overview||allowed||representative||selected)&&x>=-16&&x<=width+16&&y>=0&&y<=height+h;
   const separation=Math.hypot(vx,vy)*compression;
   const lean=(p.sex==='male'?-1:1)*Math.max(0,Math.min(9,9-separation*1.25));
   const hitX=x+Math.sin((selected?0:lean)*Math.PI/180)*h*.48;
   Object.assign(p,{x,y,hitX,h,visible:show});p.button.style.setProperty('--lean',lean+'deg');p.button.dataset.hitX=String(hitX);p.button.hidden=!show;
   p.button.classList.toggle('active',selected);p.button.setAttribute('aria-pressed',String(selected));
   if(!show)continue;
   indexPoint(p);visible++;
   p.button.style.left=x+'px';p.button.style.top=y+'px';
   const depth=String(100+Math.round(y*2)+(p.sex==='female'?1:0));p.button.style.zIndex=depth;p.button.style.setProperty('--guide-depth',depth);
  }
  if(hovered){if(hovered.visible)positionSpotlight(hovered);else highlight(null);}
  stage.dataset.visibleGuides=visible;
 }
 function select(id,sex){
  const next=members.get(id+'|'+sex);
  if(selectedPoint===next)return;
  if(selectedPoint){
   selectedPoint.button.classList.remove('hide-caption');
   showOriginal(selectedPoint.button.firstElementChild,selectedPoint.city.guide?.[selectedPoint.sex],false);
  }
  activeId=id;activeGender=sex;selectedPoint=next;
  if(next){
   next.button.classList.toggle('hide-caption',Boolean(hovered&&hovered!==next));
   upgrade(next,()=>selectedPoint===next,next.button.firstElementChild);
  }
 }
 function dispose(){
  disposed=true;clearHover();clearTimeout(detailTimer);
  window.removeEventListener('scroll',resetBounds,true);layer.replaceChildren();
 }
 return {render,select,dispose};
}
