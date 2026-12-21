import {esc,layerStack,sceneName} from './core.mjs';
import {Stage} from './stage.mjs';
import {icon} from './icons.mjs';

const kinds={
  gameRatio:'透明画布比例',gameW:'透明画布比例',gameH:'透明画布比例',gameRadius:'透明画布圆角',gameBorder:'透明画布边框',
  layoutGuides:'调整参考线',clockFace:'时钟数字效果',clockIcon:'时钟图标',timerFace:'计时器数字效果',timerIcon:'计时器图标',
  timerHeld:'调整计时',timerStart:'调整计时',groups:'管理图层组',appearancePresets:'管理外观预设',groupPresets:'管理组合预设',
  widgetStyles:'编辑文字或底板',widgetFX:'图层效果',layerState:'图层设置',layerOrder:'调整图层顺序',widgets:'调整位置或大小',
  layers:'修改组件',sceneBook:'管理场景',canvas:'画布比例',height:'画布尺寸',layout:'画面预设',skin:'画面风格',
  accent:'主题色',blur:'背景模糊',glass:'底板不透明度',imageSlots:'替换素材',imageCrops:'裁剪图片',galleryItems:'修改图集',
  lyricsStyle:'歌词外观',cardStyles:'互动卡片外观',cardOptions:'互动卡片设置',streamer:'主播名称',title:'直播标题'
};
function describe(prev,next,keys){
  if(prev.currentScene!==next.currentScene)return '切换场景';
  const before=layerStack(prev),after=layerStack(next);
  if(before.length!==after.length)return before.length>after.length?'移除组件':'添加组件';
  if(keys.includes('layerState')){
    for(const key of ['locked','hidden','name']){
      const id=after.find(id=>prev.layerState[id]?.[key]!==next.layerState[id]?.[key]);
      if(id)return key==='name'?'重命名图层':key==='locked'?(next.layerState[id]?.locked?'锁定图层':'解锁图层'):(next.layerState[id]?.hidden?'隐藏图层':'显示图层');
    }
  }
  return kinds[Object.keys(kinds).find(key=>keys.includes(key))]||'修改场景设置';
}
// A single cursor permits a jump straight to an earlier configuration without
// broadcasting the intermediate steps. Slider changes are a single edit.
export class EditHistory{
  constructor(limit=60){this.limit=limit;this.items=[];this.at=0;this.merge=''}
  get canUndo(){return this.at>0}
  get canRedo(){return this.at+1<this.items.length}
  reset(c,time=Date.now()){
    this.items=[{label:'打开时的画面',config:c,time}];this.at=0;this.merge='';
  }
  push(prev,next,keys,{label,merge=''}={},time=Date.now()){
    if(!this.items.length)this.reset(prev,time);
    const current=this.items[this.at];
    const combine=merge&&merge===this.merge&&!this.canRedo&&time-current.time<=850;
    if(!combine){
      current.config=prev;
      this.items.splice(++this.at);
    }
    this.items[this.at]={label:label||describe(prev,next,keys),config:next,time};
    if(this.at>this.limit){this.items.shift();this.at--}
    this.merge=merge;
  }
  jump(index,current){
    if(!Number.isInteger(index)||!this.items[index]||this.at===index)return;
    this.items[this.at].config=current;
    this.at=index;this.merge='';
    return {...this.items[index].config,language:current.language};
  }
}
export function showHistory(history,dialog,restore){
  const items=history.items;
  const rows=items.map(({label,config,time},i)=>{
    const current=history.at===i,scene=sceneName(config);
    return `<button type="button" class="history-step" data-step="${i}" aria-current="${current?'step':'false'}">
      ${icon(current?'check':i>history.at?'forward':'back',16)}<span><b>${esc(label)}</b>
      <small ${config.currentScene?.startsWith('scene-')?'translate="no"':''}>${esc(scene)}</small></span>
      <time>${new Date(time).toLocaleTimeString('zh-CN',{hourCycle:'h23'})}</time></button>`;
  }).reverse().join('');
  dialog('历史记录',`<section class="history-body">
    <div><div class="stage-host" id="historySample"></div>
      <p class="note">指向记录可预览，点击后直接恢复。恢复后仍能重做，继续编辑会替换后续记录。</p>
      <p class="note">只保留本次打开后的最近 60 步。预览使用示例消息。</p></div>
    <div class="history-list" aria-label="历史记录">${rows}</div></section>`,'history-dialog');
  const parent=document.getElementById('historySample'),modal=parent.closest('dialog');
  const preview=new Stage(parent),list=modal.querySelector('.history-list');
  let active=-1,job=0;
  function show(index){
    if(index===active||!items[index])return;
    active=index;cancelAnimationFrame(job);
    job=requestAnimationFrame(()=>{
      const cfg=items[index].config;
      parent.style.aspectRatio='16/9';
      preview.set(cfg,true);preview.fit();
    });
  }
  show(history.at);
  const current=list.querySelector('[aria-current=step]');
  current?.scrollIntoView({block:'nearest'});
  for(const b of list.children){
    const index=Number(b.dataset.step);
    b.onpointerenter=b.onfocus=()=>show(index);
    b.onclick=()=>{modal.close();restore(index)};
    b.onkeydown=e=>{
      if(['ArrowDown','ArrowUp'].includes(e.key)){
        e.preventDefault();(e.key==='ArrowDown'?b.nextElementSibling:b.previousElementSibling)?.focus();
      }
    };
  }
  list.onpointerleave=()=>show(history.at);
  modal.addEventListener('close',()=>{cancelAnimationFrame(job);preview.destroy()},{once:true});
}
