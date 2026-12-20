import {normalize,sceneSnapshot,sceneName,sceneTemplates,maxCustomScenes,safeText,scenes,takeLayout} from './core.mjs';

// Only geometry and design values from the two reference exports. The original
// scripts, files and any uploaded images are never part of a shared template.
const boxes=spec=>Object.fromEntries(Object.entries(spec).map(([id,[x,y,w,h,z]])=>[id,{x:x/1920,y:y/1080,w:w/1920,h:h/1080,z}]));
const layouts={
  game:{
    rolling:true,alerts:true,avatar:'none',
    lyricsStyle:{bgColor:'#292929',bgOpacity:69,radius:18,color:'#ffffff',activeColor:'#ffffff',fontSize:35,align:'left',shadow:12},
    layerOrder:['lyrics','gallery','music','chat','alerts','rolling','avatar','title','nameTag','clock','liveBadge','game'],
    widgets:boxes({alerts:[877,916,583,144,18],lyrics:[1478,773,422,287,22],music:[20,916,835,144,20],gallery:[1478,512,422,246,21],chat:[1478,20,422,472,19]}),
    widgetFX:{lyrics:{blur:14}},widgetStyles:{chat:{fontSize:23,lineHeight:1.2,rowGap:0,textShadow:0}}
  },
  sing:{
    showGame:false,avatar:'obs',lyric:false,gallery:false,galleryItems:[],
    lyricsStyle:{bgColor:'#ffffff',bgOpacity:66,radius:20,color:'#454545',activeColor:'#1c1c1c',fontSize:38,align:'left',shadow:1},
    layers:{'ranking-1':{kind:'ranking',tone:'#eff7ff',ink:'#17345e',accent:'#2565ea',opacity:90,radius:16,metric:'gift',limit:5,bars:true,showFace:true}},
    layerOrder:['ranking-1','alerts','rolling','lyrics','music','gallery','chat','avatar','title','nameTag','clock','liveBadge','game'],
    widgets:boxes({alerts:[1369,724,540,322,22],lyrics:[1411,221,498,474,20],music:[1411,112,498,98,19],
      gallery:[109,379,367,144,18],chat:[29,112,422,919,17],avatar:[484,111,896,943,16],clock:[1411,16,498,89,13],
      game:[19,87,1440,810,11],'ranking-1':[1411,713,498,341,23]}),
    widgetFX:{lyrics:{blur:12}},
    widgetStyles:{lyrics:{shadow:11,lineHeight:1.2},music:{radius:20},chat:{alpha:82,radius:20,fontSize:26,lineHeight:1,letterSpacing:0,rowGap:10},clock:{alpha:0}}
  }
};
export function sceneTemplate(id){
  if(!Object.hasOwn(layouts,id))throw Error('找不到这个预设。');
  return sceneSnapshot({lyrics:true,maxLines:16,avatarLast:'obs',...layouts[id]});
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
    return c;
  }
  // An older project may have been left in a waiting scene. Keep it on air,
  // and make the previous game layout available without discarding any files.
  const game=c.scene==='game',currentScene=game?'game':'scene-1';
  const sceneBook=[{id:'game',name:sceneTemplates.game},{id:'sing',name:sceneTemplates.sing,config:sceneTemplate('sing')}];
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
  if(c.sceneBook.length>=maxCustomScenes+2)throw Error('已保存 24 个自定义场景，请先导出并移除不用的场景。');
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
export function copySceneDesign(c,id){
  const source=sceneById(c,id);
  return {...structuredClone(takeLayout(source)),galleryItems:source.galleryItems,avatarFile:source.avatarFile};
}
