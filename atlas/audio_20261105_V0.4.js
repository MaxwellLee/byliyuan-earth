export class VoicePlayer {
 constructor(element,onState){this.audio=element;this.onState=onState;this.generation=0;this.phrase=null;this.timer=null;this.state='idle';
  element.addEventListener('playing',()=>{if(this.phrase){this.setState('playing');this.watchEnd();}});
  element.addEventListener('waiting',()=>{if(this.phrase)this.setState('loading');});
  element.addEventListener('pause',()=>{if(this.state==='playing')this.setState('paused');});
  element.addEventListener('ended',()=>this.finish());
  element.addEventListener('error',()=>{if(this.phrase&&this.state!=='idle')this.setState('error');});
 }
 setState(state){this.state=state;this.onState(state,this.phrase);}
 stop(){this.generation++;clearInterval(this.timer);this.timer=null;this.audio.pause();this.phrase=null;this.setState('idle');}
 async play(phrase){
  this.stop();this.phrase=phrase;const generation=this.generation;
  if(!phrase?.audio){this.setState('missing');return false;}
  let src=phrase.audio;
  if(src.startsWith('ugc:')){
   this.setState('loading');try{src=await (await import('./dialect-api.js')).voiceURL(src)}catch{if(this.generation===generation)this.setState('error');return false}
   if(this.generation!==generation){URL.revokeObjectURL(src);return false}
  }
  const url=new URL(src,globalThis.location?.href||'http://localhost');if(!['http:','https:'].includes(url.protocol)&&!(phrase.audio.startsWith('ugc:')&&url.protocol==='blob:')){this.setState('error');return false;}
  this.setState('loading');if(this.audio.src.startsWith('blob:'))URL.revokeObjectURL(this.audio.src);this.audio.src=src;this.audio.load();
  try{
   if(phrase.start){await new Promise((resolve,reject)=>{if(this.audio.readyState>=1)return resolve();const done=()=>{cleanup();resolve();};const fail=()=>{cleanup();reject(new Error('load'));};const timeout=setTimeout(fail,12000);const cleanup=()=>{clearTimeout(timeout);this.audio.removeEventListener('loadedmetadata',done);this.audio.removeEventListener('error',fail);};this.audio.addEventListener('loadedmetadata',done);this.audio.addEventListener('error',fail);});if(generation!==this.generation)return false;this.audio.currentTime=phrase.start;}
   await this.audio.play();if(generation!==this.generation)return false;return true;
  }catch(error){if(generation===this.generation&&error.name!=='AbortError')this.setState('error');return false;}
 }
 watchEnd(){clearInterval(this.timer);if(this.phrase?.end)this.timer=setInterval(()=>{if(this.phrase&&this.audio.currentTime>=this.phrase.end)this.finish();},40);}
 finish(){clearInterval(this.timer);this.audio.pause();if(this.phrase)this.setState('ended');}
 toggle(){if(!this.phrase?.audio)return;if(this.state==='playing'||this.state==='loading'){this.audio.pause();this.setState('paused');}else if(this.state==='paused'){this.audio.play().catch(()=>this.setState('error'));}else this.play(this.phrase);}
}
