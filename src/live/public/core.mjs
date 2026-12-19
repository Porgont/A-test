// Shared between the editor, the standalone browser source and the server.
export const scenes = {
  game:  {name:'游戏直播', art:0, icon:'game', en:'GAME ON', field:'title'},
  chat:  {name:'自由杂谈', art:1, icon:'coffee', en:'JUST CHATTING', field:'chatTitle'},
  away:  {name:'暂时离开', art:2, icon:'cup', en:'BE RIGHT BACK', field:'awayTitle'},
  end:   {name:'直播结束', art:3, icon:'moon', en:'SEE YOU NEXT TIME', field:'endTitle'}
};
export const canvases=['16:9','16:10','21:9','4:3','1:1','3:4','9:16','custom'];
export const ratios=['16:9','16:10','21:9','4:3','5:4','3:2','1:1','3:4','9:16','custom'];
export const skins = {
  ice:   {name:'晴空蓝', bg:'#c1ddff', paper:'#f5fbff', ink:'#183660', accent:'#326be4', accent2:'#7eafff', soft:'#98ede5'},
  lilac: {name:'风信紫', bg:'#daceff', paper:'#fbf9ff', ink:'#382866',accent:'#8160db', accent2:'#ae99ff',soft:'#8edcea'},
  mint:  {name:'薄荷绿', bg:'#bcefe5', paper:'#f6fffe', ink:'#124a52', accent:'#088389',accent2:'#5fc6be',soft:'#f4d098'},
  rose:  {name:'樱花粉', bg:'#ffdae9', paper:'#fff9fa',ink:'#672c4e', accent:'#d14f86',accent2:'#ff95b1',soft:'#a9e5d8'},
  night: {name:'星夜蓝', bg:'#182b55', paper:'#1a2851', ink:'#eff6ff',accent:'#5679dc',accent2:'#8dbeff',soft:'#84eedf'}
};
export const defaults = {
  scene:'game', title:'夏日列车 · 沿着海岸线出发', chatTitle:'来聊聊天吧', awayTitle:'去倒杯水，马上回来', endTitle:'今天也谢谢你来',
  streamer:'Conium Acid', canvas:'16:9', height:1080, customW:1920,customH:1080, gameRatio:'16:9', gameW:16,gameH:9,
  layout:'right',sideSize:22, padding:20, skin:'ice',accent:'',glass:86,blur:20,decor:true, clock:true, nameTag:true,
  chat:true,chatSize:27, showUser:true, showFaces:true, showTitles:true, showMedals:true, showIcons:true, showGift:true,maxLines:7, blocked:'', expire:0,
  music:true, lyric:true, offset:0, album:true, idleText:'暂无播放', gallery:true, seconds:10, effects:true, fit:'cover',
  avatar:'default', avatarFile:'', zoom:100, dx:0, dy:0, mirrored:false,
  galleryItems:['art:0','art:1','art:2','art:3'],galleryPause:false,galleryEpoch:0,galleryIndex:0,customBg:'',breakMinutes:0,breakUntil:0,
  imageSlots:{},imageCrops:{},useArt:false,pinCover:false,
  layers:{},layerOrder:[],frameMode:'auto',widgets:{},showGame:true,showTitle:true,liveBadge:true,clockMode:'wall',timerStart:0,timerHeld:0,avatarLast:'default'
};
// Geometry is saved as fractions of the canvas. Limits use the short side as a 1080-unit ruler.
export function setPortrait(available){
  defaults.avatar=defaults.avatarLast=available?'default':'obs';
}
export const widgetTypes={
  music:  {label:'正在播放',icon:'note',selector:'.now-playing',limits:[265,72,1.9,21]},
  gallery:{label:'滚动图集',icon:'images',selector:'.photo-strip',limits:[112,60,.24,25]},
  chat:   {label:'直播弹幕',icon:'chat',selector:'.chat',limits:[196,144,.14,5]},
  avatar: {label:'虚拟形象',icon:'person',selector:'.actor',limits:[108,120,.2,4]},
  title:  {label:'直播标题',icon:'text',selector:'.show-title',flag:'showTitle',limits:[115,28,1.8,48]},
  nameTag:{label:'主播名牌',icon:'spark',selector:'.header-name',limits:[105,28,1.65,25]},
  clock:  {label:'时钟与计时器',icon:'clock',selector:'.show-clock',limits:[110,25,2.1,12]},
  liveBadge:{label:'直播状态',icon:'signal',selector:'.live-flag',limits:[65,24,1.8,7]},
  game:{label:'游戏画面',icon:'game',selector:'.view-port.game-window',flag:'showGame'}
};
// The order is independent from the automatic layout. The first row paints on top.
// Older scenes with only widgets[id].z are read in that same visual order.
export const layerTypes={
  countdown:{label:'倒计时',icon:'timer',hint:'设置时长，开始或暂停',limits:[56,24,.3,60]},
  text:{label:'文字',icon:'text',hint:'自定义文字、描边和阴影',limits:[28,18,.03,100]},
  glass:{label:'毛玻璃矩形',icon:'rectangle',hint:'模糊下方的网页图层',limits:[14,14,.002,500]},
  image:{label:'图片',icon:'picture',hint:'保留透明背景，默认等比缩放',limits:[4,4,.001,1000]}
};
export const maxLayers=48;
const extraKey=/^(text|countdown|glass|image)-([1-9]\d{0,3})$/;
function cleanLayer(id,v){
  const kind=id.match(extraKey)?.[1];
  if(!kind||!v||typeof v!=='object')return;
  const bool=(k,d)=>typeof v[k]==='boolean'?v[k]:d;
  const num=(k,d,l,h)=>Number.isFinite(v[k])?clamp(Math.round(v[k]),l,h):d;
  const color=(k,d)=>typeof v[k]==='string'&&/^#[a-f0-9]{6}$/i.test(v[k])?v[k]:d;
  if(kind==='image'){
    if(typeof v.file!=='string'||!mediaId.test(v.file))return;
    return {kind,file:v.file,lock:bool('lock',true),opacity:num('opacity',100,0,100),
      aspect:Number.isFinite(v.aspect)&&v.aspect>0?clamp(v.aspect,1/48000000,48000000):1};
  }
  if(kind==='glass')return {kind,color:color('color','#e4f1ff'),opacity:num('opacity',36,0,100),blur:num('blur',24,0,80)};
  const style={kind,color:color('color','#ffffff'),fontSize:num('fontSize',kind==='text'?56:84,8,360),
    stroke:num('stroke',1,0,16),strokeColor:color('strokeColor','#183660'),
    shadow:num('shadow',8,0,48),shadowColor:color('shadowColor','#103372'),
    bold:bool('bold',true),align:['left','center','right'].includes(v.align)?v.align:'center'};
  if(kind==='text')return {...style,text:typeof v.text==='string'?safeText(v.text,600):'自定义文字'};
  const duration=num('duration',300,1,359999);
  return {...style,duration,remaining:num('remaining',duration*1000,0,duration*1000),deadline:num('deadline',0,0,9999999999999)};
}
export function remainingMs(v,now){
  return v.deadline?clamp(v.deadline-now,0,v.duration*1000):v.remaining;
}
export function changeCountdown(v,op,now,seconds){
  if(op==='duration'){
    if(!Number.isFinite(seconds)||seconds<1||seconds>359999)throw Error('请输入 1 秒到 99 小时 59 分 59 秒之间的时长。');
    return {...v,duration:Math.round(seconds),deadline:0,remaining:Math.round(seconds)*1000};
  }
  if(op==='reset')return {...v,deadline:0,remaining:v.duration*1000};
  const left=remainingMs(v,now);
  if(v.deadline&&left)return {...v,deadline:0,remaining:left};
  const start=left||v.duration*1000;
  return {...v,deadline:now+start,remaining:start};
}
export function widgetInfo(c,id){
  return Object.hasOwn(widgetTypes,id)?widgetTypes[id]:layerTypes[c.layers?.[id]?.kind];
}
export function layerStack(c,all=false){
  const valid=[...Object.keys(widgetTypes),...Object.keys(c.layers||{})];
  const legacy=id=>c.widgets?.[id]?.z??5;
  const saved=(Array.isArray(c.layerOrder)?c.layerOrder:[]).filter(id=>valid.includes(id));
  const ids=[...new Set([...saved,...valid.sort((a,b)=>legacy(b)-legacy(a))])];
  return all?ids:ids.filter(id=>widgetOn(c,id));
}
export function layerDepth(c,id){
  const order=layerStack(c,true);
  return 10+order.length-order.indexOf(id);
}
export function reorderPatch(c,order){
  const layerOrder=layerStack({...c,layerOrder:order},true),widgets={...c.widgets};
  for(const [i,id] of layerOrder.entries())if(widgets[id])widgets[id]={...widgets[id],z:10+layerOrder.length-i};
  return {layerOrder,widgets};
}
export function createLayer(c,kind,options={}){
  if(!Object.hasOwn(layerTypes,kind))throw Error('未识别的图层种类');
  if(Object.keys(c.layers||{}).length>=maxLayers)throw Error('已添加 48 个自定义图层，请先移除不需要的图层。');
  let n=1;
  while(c.layers?.[kind+'-'+n])n++;
  const id=kind+'-'+n,layer=cleanLayer(id,options);
  if(!layer)throw Error('请选择有效的图片');
  const layers={...c.layers,[id]:layer};
  return {id,patch:{layers,...reorderPatch({...c,layers},[id,...layerStack(c,true)])}};
}
function initialLayerRect(c,id,g){
  const v=c.layers[id],u=g.u;
  let [w,h]=({countdown:[470,130],text:[590,116],glass:[650,240],image:[430,380]})[v.kind];
  w*=u;h*=u;
  if(v.kind==='image'){w=Math.min(w,h*v.aspect);h=w/v.aspect}
  const shift=((Number(id.split('-')[1])-1)%7)*36*u;
  const area=g.game||{x:0,y:0,w:g.w,h:g.h};
  const x=area.x+area.w*(v.kind==='image'?.21:.5);
  const y=area.y+area.h*({countdown:.28,text:.51,glass:.76,image:.51})[v.kind];
  return rect(x-w/2+shift,y-h/2+shift,Math.max(1,w),Math.max(1,h));
}
// Resize the bounding box about the opposite corner. A side handle controls only
// its own axis when unlocked, or controls the scale with the opposite side fixed.
export function fitImage(r,g,aspect,edge=''){
  const west=edge.includes('w'),north=edge.includes('n');
  const right=r.x+r.w,bottom=r.y+r.h;
  const maxW=west?right:edge.includes('e')?g.w-r.x:g.w;
  const maxH=north?bottom:edge.includes('s')?g.h-r.y:g.h;
  const full=Math.min(maxW,maxH*aspect);
  // Width and height round independently. Restore a size that rounds to both
  // saved dimensions, or fit inside the box if its aspect changed with the canvas.
  const lo=Math.max(r.w-.5,(r.h-.5)*aspect),hi=Math.min(r.w+.5,(r.h+.5)*aspect);
  const wanted=edge==='n'||edge==='s'?r.h*aspect:edge==='e'||edge==='w'?r.w:
    edge?(r.w*aspect+r.h)/(aspect+1/aspect):lo<hi?(lo+hi)/2:Math.min(r.w,r.h*aspect);
  const size=clamp(wanted,Math.min(full,12*g.u*Math.max(1,aspect)),Math.max(0,full));
  const w=clamp(Math.round(size),1,g.w),h=clamp(Math.round(size/aspect),1,g.h);
  return rect(clamp(west?right-w:r.x,0,g.w-w),clamp(north?bottom-h:r.y,0,g.h-h),w,h);
}
export function gameAspect(c){
  const [w,h]=c.gameRatio==='custom'?[c.gameW,c.gameH]:(c.gameRatio||'16:9').split(':').map(Number);
  return clamp(w/h,.125,8);
}
// Presets reflow the built-in regions. Preserve user-created layers and their artwork.
export function layoutPreset(c,layout){
  const widgets=Object.fromEntries(Object.entries(c.widgets).filter(([id])=>c.layers[id]));
  const extras=layerStack(c,true).filter(id=>c.layers[id]);
  const avatar=c.avatar==='none'?c.avatarLast:c.avatar;
  return {layout,widgets,layerOrder:extras.length?[...extras,...Object.keys(widgetTypes)]:[],
    sideSize:defaults.sideSize,padding:defaults.padding,showGame:true,chat:true,
    avatar:avatar==='none'?defaults.avatar:avatar,music:true,gallery:true,
    showTitle:true,nameTag:true,clock:true,liveBadge:true};
}
export function widgetOn(c,id){
  if(id==='game')return c.scene==='game'&&c.showGame!==false;
  if(!Object.hasOwn(widgetTypes,id))return !!c.layers&&Object.hasOwn(c.layers,id);
  if(id==='avatar'||id==='chat'){
    if(c.layout==='solo'&&!c.widgets?.[id])return false;
    return id==='avatar'?c.avatar!=='none':c.chat;
  }
  if(id==='gallery')return c.gallery&&c.galleryItems.length>0;
  if(id==='nameTag')return c.nameTag&&!!c.streamer;
  return !!c[widgetTypes[id].flag||id];
}
export function fitWidget(id,r,g,edge='',c={}){
  if(id==='game')return fitImage(r,g,gameAspect(c),edge);
  const extra=c.layers?.[id];
  if(extra?.kind==='image'&&extra.lock)return fitImage(r,g,extra.aspect,edge);
  const [minW,minH,low,high]=widgetInfo(c,id).limits;
  const right=r.x+r.w,bottom=r.y+r.h,west=edge.includes('w'),north=edge.includes('n');
  const mw=Math.ceil(minW*g.u),mh=Math.ceil(minH*g.u);
  const maxW=west?right:edge.includes('e')?g.w-r.x:g.w;
  const maxH=north?bottom:edge.includes('s')?g.h-r.y:g.h;
  let w=clamp(r.w,mw,Math.max(mw,maxW)),h=clamp(r.h,mh,Math.max(mh,maxH));
  if(edge==='n'||edge==='s')h=clamp(h,w/high,w/low);
  else if(edge==='w'||edge==='e')w=clamp(w,h*low,h*high);
  else if(w/h>high)w=h*high;
  else if(w/h<low)h=w/low;
  w=clamp(Math.round(w),mw,g.w);h=clamp(Math.round(h),mh,g.h);
  return rect(clamp(west?right-w:r.x,0,g.w-w),clamp(north?bottom-h:r.y,0,g.h-h),w,h);
}
export function widgetRect(c,id,g=geometry(c)){
  const r=c.widgets?.[id];
  const box=r?{x:r.x*g.w,y:r.y*g.h,w:r.w*g.w,h:r.h*g.h}:c.layers?.[id]?initialLayerRect(c,id,g):null;
  return box?fitWidget(id,box,g,'',c):null;
}
export function widgetValue(r,g,z=10){
  return {x:r.x/g.w,y:r.y/g.h,w:r.w/g.w,h:r.h/g.h,z};
}
export const imageLabels={cover:'默认专辑封面',preview:'游戏预览图',frame:'直播边框底图',chat:'自由杂谈背景',away:'暂时离开背景',end:'直播结束背景',thumbGame:'游戏直播缩略图',thumbChat:'自由杂谈缩略图',thumbAway:'暂时离开缩略图',thumbEnd:'直播结束缩略图',chatIcon:'弹幕头像',logo:'控制台标志',wallpaper:'控制台壁纸'};
export function slideSize(c,g=geometry(c)){
  const custom=widgetRect(c,'gallery',g);
  if(custom)return {w:Math.round(custom.w-8*g.u),h:Math.round(custom.h-8*g.u)};
  const width=g.foot.w*(c.music?.255:1)-8*g.u;
  return {w:Math.max(1,Math.round(width)),h:Math.max(1,Math.round(136*g.u))};
}
export const mediaId = /^[a-f0-9]{32}\.(?:png|jpg|gif|webp)$/;
export const builtin = /^art:[0-3]$/;
export const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
export const safeText=(text,n=100)=>typeof text==='string'?text.replace(/[\x00-\x08\x0B-\x1F\x7F]/g,'').slice(0,n):'';
// Keep the public display fields only, including when a relay submits its own JSON.
export function chatProfile(value){
  if(!value||typeof value!=='object')return {};
  const profile={};
  const face=typeof value.face==='string'&&value.face.length<=512?value.face.trim().split(/[?#]/,1)[0]:'';
  const match=face.match(/^(?:https?:)?\/\/(i[012]\.hdslb\.com\/bfs\/face\/[a-zA-Z0-9_-]{1,160}\.(?:jpe?g|png|webp|gif|avif)(?:@[A-Za-z0-9_.!-]{1,100})?)$/i);
  if(match&&!/\/noface\./i.test(face))profile.face='https://'+match[1];
  const label=(v,n)=>safeText(v,n).replace(/[\s\u202a-\u202e\u2066-\u2069]+/g,' ').trim();
  const medal=label(value.medal,16),title=label(value.title,12);
  const flag=n=>n===true||n===1||n==='1';
  const level=n=>typeof n==='string'&&/^\d{1,3}$/.test(n)?Number(n):n;
  if(medal){
    profile.medal=medal;
    const n=level(value.level);
    if(Number.isInteger(n)&&n>0&&n<=999)profile.level=n;
  }
  if(flag(value.admin))profile.admin=true;
  if([1,2,3].includes(level(value.guard)))profile.guard=level(value.guard);
  if(title&&!/^(?:title[-_]?\d+|\d+|0x[\da-f]+)$/i.test(title))profile.title=title;
  return Object.keys(profile).length?{profile}:{};
}
export const esc = s=>String(s??'').replace(/[&<>"']/g, x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const nums = {
  timerStart:[0,9999999999999],timerHeld:[0,999999999],
  customW:[320,7680],customH:[320,7680],gameW:[1,10000],gameH:[1,10000],sideSize:[17,32],padding:[8,40],glass:[20,100],
  blur:[0,45],chatSize:[18,44],maxLines:[1,16],expire:[0,3600],offset:[-600,600],seconds:[2,240],
  zoom:[30,220],dx:[-90,90],dy:[-90,90],breakMinutes:[0,90],breakUntil:[0,9999999999999],galleryEpoch:[0,9999999999999],galleryIndex:[0,23]
};
const choice = {scene:Object.keys(scenes),layout:['right','left','solo'],height:[720,1080,1440,2160],skin:Object.keys(skins),
  frameMode:['auto','default'],clockMode:['wall','elapsed'],avatarLast:['default','file','obs'],
  canvas:canvases,gameRatio:ratios,avatar:['default','file','obs','none'],fit:['cover','contain']};
export function normalize(c={}) {
  const out=structuredClone(defaults);
  for(const k of Object.keys(out)){
    const v=c?.[k];
    if(v===undefined||v===null) continue;
    if(k==='layers'){
      for(const [id,item] of Object.entries(v).slice(0,maxLayers)){
        const layer=cleanLayer(id,item);
        if(layer)out.layers[id]=layer;
      }
    }else if(k==='layerOrder'){
      if(Array.isArray(v))out.layerOrder=[...new Set(v.slice(0,64).filter(id=>typeof id==='string'&&(Object.hasOwn(widgetTypes,id)||Object.hasOwn(out.layers,id))))];
    }else if(k==='widgets'){
      for(const id of [...Object.keys(widgetTypes),...Object.keys(out.layers)]){
        const r=v[id];
        if(!r||![r.x,r.y,r.w,r.h].every(Number.isFinite)||r.w<=0||r.h<=0)continue;
        out.widgets[id]={x:clamp(r.x,0,1),y:clamp(r.y,0,1),w:clamp(r.w,0,1),h:clamp(r.h,0,1),
          z:Number.isFinite(r.z)?clamp(Math.round(r.z),1,10000):10};
      }
    }else if(k==='imageSlots'){
      for(const slot of Object.keys(imageLabels))if(typeof v[slot]==='string'&&mediaId.test(v[slot]))out[k][slot]=v[slot];
    }else if(k==='imageCrops'){
      for(const [name,clip] of Object.entries(v).slice(0,90)){
        if(!Object.hasOwn(imageLabels,name)&&!mediaId.test(name)&&!builtin.test(name))continue;
        if(!clip||![clip.x,clip.y,clip.z].every(Number.isFinite))continue;
        out[k][name]={x:clamp(clip.x,0,1),y:clamp(clip.y,0,1),z:clamp(clip.z,1,6)};
      }
    }else if(k==='galleryItems'){
      if(Array.isArray(v))out[k]=[...new Set(v.filter(x=>typeof x==='string'&&(mediaId.test(x)||builtin.test(x))))].slice(0,24);
    }else if(choice[k]){
      if(choice[k].includes(v))out[k]=v;
    }else if(nums[k]){
      if(Number.isFinite(Number(v)))out[k]=clamp(Math.round(v*(k==='offset'?10:1))/(k==='offset'?10:1),...nums[k]);
    }else if(k==='accent'){
      if(typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v))out[k]=v;
    }else if(k==='avatarFile'||k==='customBg'){
      if(typeof v==='string'&&mediaId.test(v))out[k]=v;
    }else if(typeof out[k]==='boolean'){
      if(typeof v==='boolean')out[k]=v;
    }else out[k]=safeText(v,k==='blocked'?600:k==='streamer'?32:80);
  }
  if(out.avatar==='file'&&!out.avatarFile)out.avatar=defaults.avatar;
  if(defaults.avatar!=='default'){
    if(out.avatar==='default')out.avatar='obs';
    if(out.avatarLast==='default')out.avatarLast='obs';
  }
  for(const id of Object.keys(out.imageCrops))if(!Object.hasOwn(imageLabels,id)&&!out.galleryItems.includes(id))delete out.imageCrops[id];
  out.customW=clamp(out.customW,Math.ceil(out.customH/3),out.customH*3);
  return out;
}
const ratioOf = str=>{const [a,b]=str.split(':').map(Number);return a/b};
export function resolution(c){
  if(c.canvas==='custom')return {w:c.customW,h:c.customH};
  const r=ratioOf(c.canvas), h=c.height;
  return r>=1?{w:Math.round(h*r/2)*2,h}:{w:h,h:Math.round(h/r/2)*2};
}
export function rect(x,y,w,h){
  return {x:Math.round(x),y:Math.round(y),w:Math.round(w),h:Math.round(h)};
}
export function fitBox(area,r,ratioPair){
  // Prefer integer, even source dimensions at the exact aspect ratio.
  // Custom ratios with a large denominator may need single-pixel rounding.
  if(ratioPair){
    const [a,b]=ratioPair;
    let first=a,second=b;
    while(second)[first,second]=[second,first%second];
    const x=a/first,y=b/first,fit=Math.min(area.w/x,area.h/y);
    const step=Math.floor(fit/2)*2;
    const scale=step>=fit*.975?step:Math.floor(fit);
    if(scale>0&&scale>=fit*.975)return rect(area.x+(area.w-x*scale)/2,area.y+(area.h-y*scale)/2,x*scale,y*scale);
  }
  const w=Math.min(area.w,area.h*r),h=w/r;
  return rect(area.x+(area.w-w)/2,area.y+(area.h-h)/2,w,h);
}
// All sizes are in actual OBS source pixels. The preview scales the same coordinates.
export function geometry(c) {
  const {w,h}=resolution(c), short=Math.min(w,h),u=short/1080;
  const p=Math.round(c.padding*u), gap=Math.max(1,Math.round(18*u)),header=Math.round(86*u);
  const footer=(c.music||c.gallery&&c.galleryItems.length)?Math.round(144*u):0;
  const hasSide=(c.chat||c.avatar!=='none')&&c.layout!=='solo';
  const portrait=w/h<1.15, left=c.layout==='left';
  // Round the main column on the 1080p design grid before scaling the result.
  // This keeps the 720p, 1080p, 1440p and 2160p versions of the default game view proportional.
  const mainWidth=Math.round(Math.round(w/u*(1-c.sideSize/100)-2*c.padding-18)*u);
  const sw=hasSide&&!portrait?w-2*p-gap-mainWidth:0;
  let space, chat, avatar, top, foot;
  const parts = c.chat && c.avatar!=='none';
  if(portrait){
    // Reserve room under the video for the live chat and the avatar in vertical scenes.
    const panel=hasSide?Math.round(h*(w/h<0.8?.38:.32)):0;
    const rowY=h-panel-p;
    const chatW=parts?Math.round((w-2*p-gap)*.56):w-2*p, avaW=parts?w-2*p-gap-chatW:w-2*p;
    chat=rect(left?w-p-chatW:p,rowY,chatW,panel);
    avatar=rect(left?p:w-p-avaW,rowY,avaW,panel);
    top=rect(p,0,w-2*p,header);
    foot=rect(p,rowY-(panel?gap:0)-footer,w-2*p,footer);
  }else{
    const x=p+(hasSide&&left?sw+gap:0), mw=w-2*p-(hasSide?sw+gap:0);
    top=rect(x,0,mw,header);
    foot=rect(x,h-p-footer,mw,footer);
    const sx=left?p:w-p-sw, ch=parts?Math.round((h-2*p)*.51):h-2*p;
    chat=rect(sx,p,sw,ch);
    const avY=parts?chat.y+chat.h+gap:p;
    avatar=rect(sx,avY,sw,h-p-avY);
  }
  space=rect(top.x,header,top.w,foot.y-header-(footer?gap:0));
  const pair=c.gameRatio==='custom'?[c.gameW,c.gameH]:c.gameRatio.split(':').map(Number);
  const r=pair[0]/pair[1];
  const canvas={w,h,u};
  const game=widgetRect(c,'game',canvas)||fitBox(space,gameAspect(c),r>=.125&&r<=8?pair:null);
  chat=widgetRect(c,'chat',canvas)||chat;
  avatar=widgetRect(c,'avatar',canvas)||avatar;
  return {w,h,u,portrait,hasSide,game,chat,top,foot,avatar,space,gap,p};
}
export const fmt=s=>{
  const total=Math.max(0,Math.floor(s||0)), pad=n=>String(n).padStart(2,'0');
  return (total>=3600?pad(Math.floor(total/3600))+':':'')+pad(Math.floor(total/60)%60)+':'+pad(total%60);
};
export function parseTime(s){
  const p=String(s).trim().replaceAll('：',':').split(':');
  return p.length>3||!p.every(t=>/^\d+(?:\.\d+)?$/.test(t))?NaN:p.reduce((sum,n)=>sum*60+Number(n),0);
}
export function parseLrc(src='') {
  let out=[], offset=Number(src.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1]??0)/1000;
  for(const row of src.split(/\r?\n/)){
    const tags=[...row.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if(!tags.length)continue;
    const word=row.slice(tags.at(-1).index+tags.at(-1)[0].length).replace(/<\d+:\d+(?:\.\d+)?>/g,'').trim().slice(0,320);
    for(const m of tags)out.push({at:Number(m[1])*60+Number(m[2])+Number('0.'+(m[3]||0))-offset,word});
  }
  return out.sort((a,b)=>a.at-b.at);
}
export function lyricAt(lines,pos){
  let lo=0,hi=lines.length;
  while(lo<hi){let i=(lo+hi)>>1;if(lines[i].at<=pos)lo=i+1;else hi=i}
  return lines[lo-1]?.word||'';
}
export function progress(t,now=Date.now()){
  if(!t)return 0;
  const pos=t.position+(t.playing?(now-t.stamp)/1000*(t.rate||1):0);
  return clamp(pos,0,t.duration||86400);
}
export const titleOf=c=>c[scenes[c.scene].field];
export function slideIndex(c,now=Date.now()){
  const n=c.galleryItems.length;
  const elapsed=c.galleryPause?0:Math.max(0,Math.floor((now-c.galleryEpoch)/(1000*c.seconds)));
  return n?(c.galleryIndex+elapsed)%n:0;
}
export const cleanTrack=t=>({
  title:safeText(t.title,100).trim(),artist:safeText(t.artist,100).trim(),
  position:clamp(+t.position||0,0,86400),duration:clamp(+t.duration||0,0,86400),
  playing:!!t.playing,stamp:Date.now(),rate:1,source:['netease','qq'].includes(t.source)?t.source:'manual',
  lyrics:safeText(t.lyrics,60000),cover:validCover(t.cover)?t.cover:'',timing:'timer'
});
export function validCover(s){
  return typeof s==='string'&&s.length<400&&/^https:\/\/(?:y\.gtimg\.cn|p\d+\.music\.126\.net|p\d+\.music\.163\.com)\/[a-zA-Z0-9/_.?&=%-]+$/.test(s);
}
export const providers = {netease:'网易云音乐',qq:'QQ 音乐',both:'自动识别',manual:'手动计时',example:'示例歌曲'};
