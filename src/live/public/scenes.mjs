import {normalize,sceneSnapshot,sceneName,sceneTemplates,maxCustomScenes,safeText,scenes,takeLayout,cardNames} from './core.mjs';
import {shadowSamples} from './shadows.mjs';

// Whitelist only design values from the three reference exports. Never ship
// personal text, files, active timers or handles to the original project.
const boxes=spec=>Object.fromEntries(Object.entries(spec).map(([id,[x,y,w,h,z]])=>[id,{x:x/1920,y:y/1080,w:w/1920,h:h/1080,z}]));
// Card shadows belong to each card, not to the transparent stack.
const projected=style=>({...style,dropShadow:{...shadowSamples.soft}});
const projectedCards=style=>Object.fromEntries(Object.keys(cardNames).map(type=>[type,projected(style)]));
const cardOptions=messageOn=>Object.fromEntries(Object.keys(cardNames).map(type=>[type,{
  on:type==='message'?messageOn:true,
  seconds:0,
  motion:type==='guard'?'pop':'slide',
  sound:'off'
}]));
function frosted(blur,...ids){
  // The name tag shares the scene's 21 px backdrop blur by default.
  const effects={nameTag:projected()};
  for(const id of ids)effects[id]=id==='cards'?{blur}:projected({blur});
  return effects;
}
const portrait={
  showGame:false,gallery:false,galleryItems:[],chat:false,
  cards:true,cardOptions:cardOptions(true),cardStyles:{...projectedCards(),message:projected({radius:15})},cardLimit:6,cardAnchor:'tl',
  lyricsStyle:{bgColor:'#ffffff',bgOpacity:66,radius:15,color:'#454545',activeColor:'#1c1c1c',fontSize:38,align:'left',shadow:1},
  widgetStyles:{lyrics:{lineHeight:1.2},music:{radius:15},chat:{alpha:82,radius:15,fontSize:26,lineHeight:1,letterSpacing:0,rowGap:10},clock:{alpha:0,fontSize:55}}
};
const portraitBoxes={gallery:[109,379,367,144,18],chat:[29,112,422,919,17],
  clock:[1411,16,498,89,13],game:[19,87,1440,810,11]};
const portraitOrder=['rolling','lyrics','music','gallery','chat','title','nameTag','clock','liveBadge','game'];
const layouts={
  game:{
    cards:true,lyrics:true,rolling:true,
    cardOptions:cardOptions(false),
    cardStyles:projectedCards({radius:15}),cardLimit:3,cardAnchor:'tl',
    lyricsStyle:{bgColor:'#292929',bgOpacity:69,radius:15,color:'#ffffff',activeColor:'#ffffff',fontSize:35,align:'left',shadow:12},
    layerOrder:['rolling','lyrics','gallery','music','chat','cards','title','nameTag','clock','liveBadge','game'],
    widgets:boxes({rolling:[20,87,1440,265,23],cards:[877,936,583,144,19],lyrics:[1478,773,422,287,22],music:[20,916,835,144,20],gallery:[1478,512,422,246,21],chat:[1478,20,422,472,19]}),
    widgetFX:frosted(21,'cards','lyrics','music','gallery','chat'),
    widgetStyles:{music:{radius:15},gallery:{radius:15},chat:{radius:15,fontSize:23,lineHeight:1.2,rowGap:0,textShadow:0}}
  },
  sing:{
    ...portrait,lyric:false,lyrics:true,
    layers:{'ranking-1':{kind:'ranking',tone:'#eff7ff',ink:'#17345e',accent:'#2565ea',opacity:90,radius:15,metric:'gift',limit:7,bars:true,showFace:true}},
    layerOrder:['cards','ranking-1',...portraitOrder],
    widgets:boxes({...portraitBoxes,lyrics:[1411,343,498,641,20],music:[1411,225,498,98,19],cards:[20,105,427,435,24],'ranking-1':[22,571,425,459,23]}),
    widgetFX:frosted(21,'lyrics','music','cards','ranking-1')
  },
  chat:{
    ...portrait,
    layerOrder:['cards',...portraitOrder],
    widgets:boxes({...portraitBoxes,lyrics:[1411,345,498,641,20],music:[20,244,427,81,19],cards:[20,341,427,505,23]}),
    widgetFX:frosted(21,'lyrics','music','cards')
  }
};
export function sceneTemplate(id){
  if(!Object.hasOwn(layouts,id))throw Error('找不到这个预设。');
  return sceneSnapshot({maxLines:16,...layouts[id]});
}
const builtIn=id=>({id,name:sceneTemplates[id],config:sceneTemplate(id)});
export const customScenes=c=>c.sceneBook.filter(e=>e.id.startsWith('scene-'));
// Keep 3–9 mapped to the same custom scenes even with a third built-in.
export const sceneShortcuts={game:1,sing:2,chat:0};
export function sceneForKey(c,key){
  return Object.keys(sceneShortcuts).find(id=>String(sceneShortcuts[id])===key)||
    (/^[3-9]$/.test(key)?customScenes(c)[Number(key)-3]?.id:undefined);
}
const privateSlots=['wallpaper','logo','thumbGame','thumbChat','thumbAway','thumbEnd'];
function withEditor(c,snapshot){
  const value={...snapshot};
  for(const field of ['imageSlots','imageCrops']){
    value[field]={...value[field]};
    for(const key of privateSlots)if(c[field][key])value[field][key]=c[field][key];
  }
  return value;
}
export function openStudio(raw){
  if(!raw||typeof raw!=='object'||!Object.keys(raw).length)raw=sceneTemplate('game');
  const c=normalize(raw);
  if(c.sceneBook){
    // Older projects stored the singing preset even when it was never opened.
    // Match only its original clock. Versioned books can explicitly choose 19 px.
    if(raw.sceneBookVersion==null){
      const sing=sceneById(c,'sing'),fx=sing.widgetFX.clock,style=sing.widgetStyles.clock;
      if(fx?.blur===19&&Object.keys(fx).length===1&&style?.alpha===0&&Object.keys(style).length===1&&
          Object.entries(layouts.sing.widgets.clock).every(([key,value])=>sing.widgets.clock?.[key]===value)){
        delete sing.widgetFX.clock;
      }
    }
    // Add the new slot without replacing any saved or on-air layout, even at
    // the 24-custom-scene limit. The preset buttons can refresh them manually.
    if(!c.sceneBook.some(e=>e.id==='chat'))c.sceneBook.splice(2,0,builtIn('chat'));
    return c;
  }
  // An older project may have been left in a waiting scene. Keep it on air,
  // and make the previous game layout available without discarding any files.
  const game=c.scene==='game',currentScene=game?'game':'scene-1';
  const sceneBook=[{id:'game',name:sceneTemplates.game},builtIn('sing'),builtIn('chat')];
  if(!game){
    sceneBook[0].config=sceneSnapshot({...c,...c.sceneLayouts.game,scene:'game'});
    sceneBook.push({id:currentScene,name:scenes[c.scene].name});
  }
  return normalize({...c,currentScene,sceneBook,sceneLayouts:raw.sceneLayouts||{}});
}
export function sceneById(c,id){
  const entry=c.sceneBook.find(e=>e.id===id);
  if(!entry)throw Error('找不到这个场景，请重新选择。');
  return entry.config||c;
}
export function switchScene(c,id){
  if(id===c.currentScene)return {};
  const next=sceneById(c,id);
  const sceneBook=c.sceneBook.map(item=>item.id===id?{id,name:item.name}:
    item.id===c.currentScene?{...item,config:sceneSnapshot(c)}:item);
  return {...withEditor(c,next),currentScene:id,sceneBook};
}
function validateName(c,name,id){
  const value=safeText(name,32).trim();
  if(!value)throw Error('请填写场景名称。');
  if(c.sceneBook.some(e=>e.id!==id&&e.name.toLowerCase()===value.toLowerCase()))throw Error('场景名称已存在，请换一个名称。');
  return value;
}
export function suggestName(c,base=sceneName(c)){
  const prefix=safeText(base,28).trim()||'自定义';
  let name=prefix,n=2;
  while(c.sceneBook.some(e=>e.name.toLowerCase()===name.toLowerCase()))name=prefix+' '+n++;
  return name;
}
export function addScene(c,name,value=c){
  if(customScenes(c).length>=maxCustomScenes)throw Error('已保存 24 个自定义场景，请先导出并移除不用的场景。');
  let n=1;while(c.sceneBook.some(e=>e.id==='scene-'+n))n++;
  const entry={id:'scene-'+n,name:validateName(c,name),config:sceneSnapshot(value)};
  return switchScene({...c,sceneBook:[...c.sceneBook,entry]},entry.id);
}
export function renameScene(c,id,name){
  if(!id.startsWith('scene-'))throw Error('请选择自定义场景。');
  sceneById(c,id);
  const label=validateName(c,name,id);
  return {sceneBook:c.sceneBook.map(e=>e.id===id?{...e,name:label}:e)};
}
export function removeScene(c,id){
  if(!id.startsWith('scene-'))throw Error('请选择自定义场景。');
  sceneById(c,id);
  const patch=switchScene(c,id===c.currentScene?'game':c.currentScene);
  return {...patch,sceneBook:(patch.sceneBook||c.sceneBook).filter(e=>e.id!==id)};
}
export function applyTemplate(c,id){
  const template=sceneTemplate(id);
  return {...withEditor(c,template),streamer:c.streamer,title:c.title};
}
export function moveCustomScene(c,id,dir){
  const custom=customScenes(c),from=custom.findIndex(e=>e.id===id),to=from+dir;
  if(from<0||to<0||to>=custom.length)return {};
  const order=custom.map(e=>e.id);[order[from],order[to]]=[order[to],order[from]];
  const byId=Object.fromEntries(c.sceneBook.map(e=>[e.id,e]));let i=0;
  return {sceneBook:c.sceneBook.map(e=>e.id.startsWith('scene-')?byId[order[i++]]:e)};
}
export function copySceneDesign(c,id){
  const source=sceneById(c,id);
  return {...structuredClone(takeLayout(source)),galleryItems:source.galleryItems};
}
