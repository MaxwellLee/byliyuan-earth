// Keep the map's recording identity independent of playback mirrors and list ordering.
export function attachVote(host,target){
 if(!host || host.dataset.target===(target||''))return;
 host.dataset.target=target||'';
 host.replaceChildren();
 if(target)import('./community-votes.js').then(({renderVotes})=>{
  if(host.dataset.target===target && host.isConnected)renderVotes(host,target);
 }).catch(()=>{delete host.dataset.target;});
}

export async function getStationFeed(){
 const {communityRequest}=await import('./dialect-api.js');
 return communityRequest('/feed');
}

export function stationRecord(clip,city){
 const match=city?.samples?.find(r=>r.language===clip.language);
 return {
  voteTarget:clip.target,region:clip.region,sourceRegion:clip.region,province:city?.province||'',
  title:clip.title,text:clip.title,quoteExcerpt:clip.title,listen:clip.meaning,translationZh:clip.meaning,
  meaning:[clip.nickname||'玩家',clip.meaning].filter(Boolean).join(' · '),
  user:clip.nickname||'玩家',language:clip.language,dialect:clip.language,
  family:match?.family||'',dialectGroup:match?.dialectGroup||'',
  languageStatus:'supported',platform:'家乡来声',category:clip.category,categories:[clip.category],
  voice:clip.voice,guideEligible:['male','female'].includes(clip.voice),audio:clip.audio,collection:'community'
 };
}
