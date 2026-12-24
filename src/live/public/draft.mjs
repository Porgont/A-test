// Browser edition. No shared publisher, no requests to a local service or a music provider.
import {normalize,applySettings,safeText} from './core.mjs';
import {openStudio} from './scenes.mjs';
import {Playback} from './playback.mjs';
import {InteractionBoard} from './widgets.mjs';
import {mediaRefs} from './files.mjs';
import {PlateCounter} from './plates.mjs';
import {mediaURL} from './stage.mjs';
import {zipParts,fetchStudioZip} from './archive.mjs';
const key='pugua.live.scene.v1';
function openImages(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('pugua-live',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('images');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>reject(Error('请关闭其他编辑页后重试'));
  });
}
function imageDB(db,id,blob){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('images',blob?'readwrite':'readonly'),store=tx.objectStore('images');
    const r=blob?store.put(blob,id):store.get(id);
    tx.oncomplete=()=>resolve(r.result);
    tx.onabort=()=>reject(tx.error);
  });
}
export async function createDraft(){
  const memory=globalThis.__puguaResources??=Object.create(null);
  let db,config=openStudio(),revision=0,notify=()=>{},canSave=true,missing=0;
  try{db=await openImages()}catch{}
  try{
    const saved=localStorage.getItem(key);
    if(saved)config=openStudio(JSON.parse(saved));
    else localStorage.setItem(key,JSON.stringify(config));
  }catch{canSave=false}
  const temporary=new Set();
  function remember(id,blob){
    const path='/media/'+id;
    if(!memory[path])memory[path]=URL.createObjectURL(blob);
  }
  for(const id of mediaRefs(config)){
    const blob=db&&await imageDB(db,id).catch(()=>null);
    if(blob)remember(id,blob);else missing++;
  }
  const music=new Playback(view=>notify('music',view));
  const bili={mode:'idle',state:'idle',room:'',note:'浏览器草稿'};
  const access={draft:true,local:false,missing,canSave:canSave&&!missing};
  let messages=[];
  const plateCounter=new PlateCounter();
  const board=new InteractionBoard();
  const filtered=(rows=messages)=>{
    const words=config.blocked.toLowerCase().split(/[,，、\n]+/).map(w=>w.trim()).filter(Boolean);
    return rows.filter(m=>!words.some(w=>(m.user+' '+m.text).toLowerCase().includes(w)));
  };
  const state=()=>({config,version:revision,music:music.view(),bili,now:Date.now(),ranking:board.snapshot(),messages:filtered()});
  async function api(path,body){
    switch(path){
      case 'state?role=editor':return state();
      case 'connections':return access;
      case 'ranking/reset':board.reset();notify('ranking',board.snapshot());break;
      case 'config':{
        config=applySettings(config,body.patch);
        try{localStorage.setItem(key,JSON.stringify(config));canSave=true}catch{canSave=false}
        access.canSave=canSave&&!mediaRefs(config).some(id=>temporary.has(id)||!memory['/media/'+id]);
        messages=filtered();
        board.filter(row=>config.blocked.toLowerCase().split(/[,，、\n]+/).some(x=>x.trim()&&row.user.toLowerCase().includes(x.trim())));
        notify('ranking',board.snapshot());notify('messages',messages);
        return {config,version:++revision};
      }
      case 'upload':{
        if(!globalThis.crypto?.subtle)throw Error('请用 HTTPS 或本地版打开，再选择素材。');
        const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',await body.arrayBuffer()));
        const id=Array.from(hash.slice(0,16),n=>n.toString(16).padStart(2,'0')).join('')+'.'+body.type.split('/')[1].replace('jpeg','jpg');
        remember(id,body);
        try{if(!db)throw Error();await imageDB(db,id,body);temporary.delete(id)}
        catch{temporary.add(id)}
        return {id};
      }
      case 'chat/send':{
        const text=safeText(body.text,220).trim();
        if(!text)throw Error('请输入测试弹幕');
        const item={type:'test',user:safeText(body.user,32)||'主播',text,id:String(Date.now())+'-'+messages.length,ts:Date.now()};
        if(!filtered([item]).length)throw Error('这条消息已被关键词过滤');
        messages=[...messages,plateCounter.stamp(item)].slice(-32);
        board.add([{...item,type:'chat'}]);notify('ranking',board.snapshot());
        notify('messages',messages);break;
      }
      case 'chat/clear':messages=[];plateCounter.clear();notify('messages',messages);break;
      case 'music/manual':music.manual(body);break;
      case 'music/control':music.control(body.action,body.value,body.expectedTrack);break;
      case 'music/clear':music.clear();break;
      default:throw Error('这项功能需要本地版，请从 GitHub Releases 下载，或在接入指南中生成带当前场景的定制 ZIP。');
    }
    return {ok:true};
  }
  function listen(handler,status){
    notify=handler;status(true);
    return {readyState:1,close(){notify=()=>{}}};
  }
  return {api,listen};
}
export async function downloadStudio(c,include,progress){
  const seed=[];
  if(include){
    const config=normalize(c);
    seed.push({path:'PuguaLive/data/config.json',bytes:new TextEncoder().encode(JSON.stringify(config,null,2))});
    let total=0;
    for(const id of mediaRefs(config)){
      const src=mediaURL('/media/'+id);
      if(!src.startsWith('blob:'))throw Error('缺少草稿素材，请重新上传，或取消勾选以下载空白本地版。');
      const bytes=new Uint8Array(await (await fetch(src)).arrayBuffer());
      if((total+=bytes.length)>150*1024*1024)throw Error('素材合计超过 150 MB，请减少素材或在本地版重新上传。');
      seed.push({path:'PuguaLive/data/media/'+id,bytes});
    }
  }
  const zipName=document.documentElement.dataset.zipName||'PuguaLive.zip';
  const release=document.documentElement.dataset.release||'';
  const baseName='PuguaLive'+(release?'-'+release:'');
  const src=mediaURL('/'+zipName);
  let base;
  if(src.startsWith('data:application/zip;base64,')){
    const str=src.slice(src.indexOf(',')+1);
    base=new Uint8Array(str.length/4*3-(str.endsWith('==')?2:str.endsWith('=')?1:0));
    for(let i=0,j=0;i<str.length;i+=262144){
      const part=atob(str.slice(i,i+262144));
      for(let k=0;k<part.length;k++)base[j++]=part.charCodeAt(k);
    }
  }else{
    if(location.protocol==='file:')throw Error('缺少本地版资源，请从在线编辑页下载。');
    base=await fetchStudioZip(src,document.documentElement.dataset,progress);
  }
  const file=new Blob(zipParts(seed,base),{type:'application/zip'});
  const link=document.createElement('a');link.href=URL.createObjectURL(file);
  link.download=include?baseName+'-我的场景.zip':baseName+'.zip';
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
}
