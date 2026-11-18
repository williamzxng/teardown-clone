let shared:AudioContext|undefined;
export function existingGameAudio(){return shared;}
export function unlockGameAudio():AudioContext|undefined{
  if(typeof AudioContext==='undefined')return;
  try{
    if(!shared||shared.state==='closed')shared=new AudioContext();
    if(shared.state==='suspended')void shared.resume().catch(()=>{});
    return shared;
  }catch{return;}
}
