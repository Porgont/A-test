import { Stage, listen } from './stage.mjs';

const parts=new URLSearchParams(location.search).get('parts');
const stage=new Stage(document.getElementById('overlay'),{parts,audio:true});
// Only editor previews contain demo content. Retain the last real frame on reconnect.
listen('viewer',(event,value)=>{
  if(event==='snapshot'||event==='config'){
    const logo=value.config.imageSlots?.logo;
    document.querySelector('link[rel="icon"]').href=logo?'./media/'+logo:'./art/pugua.png';
    stage.set(value.config,false);
  }
  stage.receive(event,value);
});
