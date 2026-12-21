import {fileId,maxVideoBytes} from './widgets.mjs';
import {openStudio} from './scenes.mjs';
import {normalize,geometry,resolution,isHidden,sceneSnapshot} from './core.mjs';
import {mediaURL} from './stage.mjs';
const fileURL=file=>new Promise((yes,no)=>{const r=new FileReader();r.onload=()=>yes(r.result);r.onerror=no;r.readAsDataURL(file)});
export async function upload(blob,api,onDimensions){
  if(blob.size>12*1024*1024)throw Error('单张图片不能超过 12 MB');
  if(!/^image\/(png|jpeg|webp|gif)$/.test(blob.type))throw Error('请选择 PNG、JPEG、WebP 或 GIF 图片');
  const url=URL.createObjectURL(blob),im=new Image();
  try{im.src=url;await im.decode();if(!im.naturalWidth||im.naturalWidth*im.naturalHeight>48000000)throw Error();onDimensions?.(im.naturalWidth,im.naturalHeight)}
  catch{throw Error('图片无法解码或超过 4800 万像素')}
  finally{URL.revokeObjectURL(url)}
  return (await api('upload',blob,true)).id;
}
export async function uploadClip(blob,kind,api){
  if(kind==='gif'){
    const header=await blob.slice(0,6).text();
    if(!/^GIF8[79]a$/.test(header))throw Error('请选择 GIF 动图。');
    let aspect;
    const file=await upload(blob.slice(0,blob.size,'image/gif'),api,(w,h)=>aspect=w/h);
    return {file,aspect};
  }
  if(blob.size>maxVideoBytes)throw Error('单个视频不能超过 96 MB，可先用工具箱的视频处理压缩。');
  const header=new Uint8Array(await blob.slice(0,512).arrayBuffer());
  const sample=String.fromCharCode(...header);
  const type=sample.slice(4,8)==='ftyp'?'video/mp4':
    sample.startsWith('\x1a\x45\xdf\xa3')&&sample.includes('webm')?'video/webm':'';
  if(!type)throw Error('请选择 MP4 或 WebM 视频。');
  const clip=blob.slice(0,blob.size,type),video=document.createElement('video');
  video.muted=true;video.playsInline=true;video.preload='auto';
  const url=URL.createObjectURL(clip);
  try{
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('读取视频超时，请缩短片段后重试。')),16000);
      video.onerror=()=>{clearTimeout(timer);reject(Error('无法解码此视频，可先转为 H.264 MP4 或 VP9 WebM。'))};
      video.onloadeddata=()=>{clearTimeout(timer);resolve()};
      video.src=url;
    });
    const w=video.videoWidth,h=video.videoHeight;
    if(!w||!h||w*h>33554432)throw Error('视频尺寸无效或超过 8K。');
    return {file:(await api('upload',clip,true)).id,aspect:w/h};
  }finally{
    video.onerror=video.onloadeddata=null;video.removeAttribute('src');video.load();URL.revokeObjectURL(url);
  }
}
export async function decodeFile(file){
  if(file.size>200000)throw Error('歌词文件过大');
  const raw=await file.arrayBuffer();
  let lyrics;try{lyrics=new TextDecoder('utf-8',{fatal:true}).decode(raw)}catch{lyrics=new TextDecoder('gb18030').decode(raw)}
  if(lyrics.length>60000)throw Error('歌词最多支持 60000 字符');
  return lyrics;
}
export function mediaRefs(config){
  const scenes=[config,...Object.values(config.sceneLayouts||{}),...(config.sceneBook||[]).flatMap(e=>e.config?[e.config]:[])];
  const layers=scenes.flatMap(scene=>Object.values(scene.layers||{}));
  for(const preset of config.groupPresets||[])for(const {data} of preset.items)layers.push(data);
  const files=scenes.flatMap(s=>[s.avatarFile,s.customBg,...(s.galleryItems||[]),...Object.values(s.imageSlots||{})]);
  const ids=layers.flatMap(v=>[v.file,v.options?.avatarFile,v.options?.imageSlots?.chatIcon,...(v.options?.galleryItems||[])]);
  // Backups keep inactive lists as well, so switching a plate back on still
  // works after importing a scene, a copied layer or a group preset.
  for(const owner of [...scenes,...layers.map(v=>v.options),...(config.appearancePresets||[]).map(p=>p.values)]){
    for(const list of [owner?.alertPlates,owner?.cardPlates]){
      for(const item of list?.items||[])ids.push(item.file);
    }
  }
  return [...new Set([...files,...ids].filter(x=>fileId.test(x)))];
}
function requireMedia(path){
  if(globalThis.__puguaResources&&path.startsWith('/media/')&&!globalThis.__puguaResources[path]){
    const missing=/\.(?:webm|mp4)$/.test(path)?'视频':'原图';
    throw Error('草稿中的'+missing+'已丢失，请重新上传或恢复完整的 JSON 备份。');
  }
  return mediaURL(path);
}
export async function backup(c,name=''){
  if(name)c=sceneSnapshot(c);
  const data={app:name?'PuguaScene':'HoshiLive',version:1,config:c,media:{},...(name?{name}:{})};
  let bytes=0;
  for(const id of mediaRefs(c)){
    const r=await fetch(requireMedia('/media/'+id));
    if(!r.ok)throw Error('有素材已不存在，请重新上传后导出');
    const file=await r.blob();bytes+=file.size;
    if(bytes>150*1024*1024)throw Error(globalThis.__puguaResources?'素材合计大于 150 MB，请减少素材再导出。':'素材合计大于 150 MB，请直接备份项目 data 目录');
    data.media[id]=await fileURL(file);
  }
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  const suffix=name?name.replace(/[\\/:*?"<>|]/g,'-'):new Date().toISOString().slice(0,10);
  a.download='蒲瓜牌直播工具-'+suffix+'.json';a.href=url;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
export async function restore(file,api,confirmAction,setConfig){
  if(file.size>210*1024*1024)throw Error('配置文件过大');
  let data;
  try{data=JSON.parse(await file.text())}catch{throw Error('无法解析 JSON 文件')}
  if(data.app!=='HoshiLive'||data.version!==1||!data.config)throw Error('请选择蒲瓜牌直播工具的配置文件');
  const next=openStudio(data.config);
  confirmAction('导入配置','将切换到备份的布局、文案和素材。导入后可以撤销。','确认导入',async()=>{
    await restoreMedia(next,data.media,api);
    setConfig(next);
  });
}
async function restoreMedia(next,media,api){
    for(const id of mediaRefs(next)){
      const encoded=media?.[id];
      if(typeof encoded!=='string'||!/^data:(?:image\/(?:png|jpeg|gif|webp)|video\/(?:mp4|webm));base64,/.test(encoded))throw Error('备份中的媒体文件不完整');
      const bytes=Uint8Array.from(atob(encoded.split(',')[1]),x=>x.charCodeAt(0));
      const blob=new Blob([bytes],{type:encoded.slice(5,encoded.indexOf(';'))});
      const uploaded=blob.type.startsWith('video/')?(await uploadClip(blob,'video',api)).file:await upload(blob,api);
      if(uploaded!==id)throw Error('素材校验未通过，配置未切换');
    }
}
// Accept our own offline HTML export as a data container. Never execute or
// inject the uploaded document. Only the two terminal JSON literals are read.
export function parseSceneFile(text){
  let data;
  if(text.trimStart().startsWith('<')){
    const part=(start,end)=>{
      const from=text.lastIndexOf(start),to=text.indexOf(end,from+start.length);
      if(from<0||to<0)throw Error();
      return JSON.parse(text.slice(from+start.length,to));
    };
    try{
      const config=part('exportedScene.set(normalize(','),false);');
      const files=part('globalThis.__hoshiFiles=',';\nconst exportedScene=');
      data={config,media:Object.fromEntries(Object.entries(files).filter(([k])=>k.startsWith('/media/')).map(([k,v])=>[k.slice(7),v]))};
    }catch{throw Error('请选择由蒲瓜牌直播工具导出的独立 HTML 或场景 JSON。')}
  }else{
    try{data=JSON.parse(text)}catch{throw Error('无法解析 JSON 文件')}
    if(!['PuguaScene','HoshiLive'].includes(data?.app)||data.version!==1)throw Error('请选择蒲瓜牌直播工具的场景文件。');
  }
  if(!data.config||typeof data.config!=='object'||!Object.hasOwn(data.config,'scene')||!Object.hasOwn(data.config,'canvas'))
    throw Error('未找到完整的场景配置。');
  return {name:typeof data.name==='string'?data.name:'',config:sceneSnapshot(data.config),media:data.media};
}
export async function importScene(file){
  if(file.size>210*1024*1024)throw Error('配置文件过大');
  const {name,config,media}=parseSceneFile((await file.text()).replaceAll('\r\n','\n'));
  return {config,name:name||file.name.replace(/\.[^.]+$/,''),install:api=>restoreMedia(config,media,api)};
}

// Produce a self-contained, network-free HTML scene using the same renderer as live output.
// Only the selected scene's referenced files are included. There is no service URL or chat history.
export function standaloneConfig(settings){
  const conf=normalize(settings),{blocked,sceneLayouts,sceneBook,sceneBookVersion,currentScene,appearancePresets,groupPresets,groups,layoutGuides,...cfg}=conf;
  // A standalone source cannot edit or unhide layers. Backups, in contrast,
  // retain every source file, including hidden copies and inactive scenes.
  for(const flags of Object.values(cfg.layerState))delete flags.name;
  for(const [id,layer] of Object.entries(cfg.layers)){
    if(isHidden(cfg,id)){delete cfg.layers[id];continue}
    // The offline scene has no viewer messages, even in duplicate chat lists.
    if(layer.kind==='chat'){delete layer.options.imageSlots;delete layer.options.imageCrops}
    if(layer.kind==='avatar'&&layer.options.avatar!=='file')layer.options.avatarFile='';
  }
  if(isHidden(cfg,'avatar')||!geometry(cfg).hasSide&&!cfg.widgets.avatar)cfg.avatar='none';
  if(cfg.avatar!=='file')cfg.avatarFile='';
  if(cfg.scene==='game'||cfg.imageSlots[cfg.scene])cfg.customBg='';
  // Offline HTML has no editor. Avoid including an inactive private image list.
  const followed=new Set(),views=[cfg,...Object.values(cfg.layers).filter(v=>v.kind==='cards').map(v=>v.options)];
  for(const view of views){
    const shown=view!==cfg||cfg.cards&&!isHidden(cfg,'cards');
    if(!shown||view.cardPlates?.mode!=='image')delete view.cardPlates;
    if(shown&&view.cardInteractions==='alerts')followed.add(view.cardSource);
  }
  if(!(cfg.alerts&&!isHidden(cfg,'alerts')||followed.has('alerts'))||cfg.alertPlates.mode!=='image')delete cfg.alertPlates;
  for(const v of Object.values(cfg.layers))if(v.options?.alertPlates?.mode==='simple')delete v.options.alertPlates;
  if(!cfg.gallery)cfg.galleryItems=[];
  else if(isHidden(cfg,'gallery')&&cfg.galleryItems.length)cfg.galleryItems=['art:0'];
  const used=new Set([cfg.scene]);
  if(cfg.frameMode!=='default')used.add('frame');
  if(cfg.album&&cfg.music&&!isHidden(cfg,'music')||Object.values(cfg.layers).some(v=>v.kind==='vinyl'||v.kind==='music'&&v.options.album))used.add('cover');
  cfg.imageSlots=Object.fromEntries(Object.entries(cfg.imageSlots).filter(([name])=>used.has(name)));
  cfg.imageCrops=Object.fromEntries(Object.entries(cfg.imageCrops).filter(([name])=>used.has(name)||cfg.galleryItems.includes(name)));
  return cfg;
}
export async function standalone(settings){
  const cfg=standaloneConfig(settings);
  const assets={};
  const read=async(path)=>{
    const source=globalThis.__puguaSources?.[path.slice(1)];
    if(typeof source==='string')return new Response(source);
    const r=await fetch(requireMedia(path));
    if(!r.ok)throw Error('无法读取素材 '+path);
    return r;
  };
  let size=0;
  const embed=async path=>{
    const blob=await (await read(path)).blob();
    size+=blob.size;
    if(size>120*1024**2)throw Error('独立 HTML 的素材超过 120 MB，请减少图片或视频');
    return fileURL(blob);
  };
  const [shadows,widgets,plates,core,icons,resample,stream,extras,stage,css]=await Promise.all(['shadows.mjs','widgets.mjs','plates.mjs','core.mjs','icons.mjs','resample.mjs','stream.mjs','extras.mjs','stage.mjs','stage.css'].map(async name=>(await read('/'+name)).text()));
  const sources=[shadows,widgets,plates,core,icons,resample,stream,extras,stage].map(s=>s.replace(/^import\s.+;[ \t]*$/gm,'').replace(/^export\s+/gm,'')).join('\n');
  if(cfg.avatar==='default'||Object.values(cfg.layers).some(v=>v.kind==='avatar'&&v.options.avatar==='default')){
    assets['/art/hoshi.png']=await embed('/art/hoshi.png');
  }
  for(const id of mediaRefs(cfg))assets['/media/'+id]=await embed('/media/'+id);
  const sheet=cfg.useArt?await embed('/art/seasons.png'):'';
  const styles=css.replaceAll('url(./art/coast.png)','none').replaceAll('url(./art/seasons.png)','url('+sheet+')');
  const safe=value=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026');
  const {w,h}=resolution(cfg);
  const html=`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; media-src data:; connect-src 'none'; base-uri 'none'">
<title>蒲瓜 · ${w} × ${h} · 本地场景</title><style>${styles}</style></head>
<body class="obs"><main class="stage-host" id="overlay"></main>
<script type="module">
${sources}
globalThis.__hoshiFiles=${safe(assets)};
const exportedScene=new Stage(document.getElementById('overlay'));
exportedScene.set(normalize(${safe(cfg)}),false);
</script></body></html>`;
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
  a.download='蒲瓜牌直播工具-'+cfg.scene+'-'+w+'x'+h+'.html';a.href=url;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
