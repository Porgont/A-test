// Typeface, paragraph metrics, basic colors and card contents live only here.
// Use the same native fields as the renderer, including for duplicated layers.
import {textWidgets,skins,instanceConfig,cardLooks} from './core.mjs';
import {beginLook,letteringState,isCaption,isPanel,lookPatch,restoreSection,duplicateCards} from './stylemodel.mjs';
import {fieldUI,fieldChange,updateField} from './styleinputs.mjs';
import {cardFields} from './cardstyle.mjs';
import {icon} from './icons.mjs';

const metrics={
  chat:[27,1.4,0,'正文色','昵称/标色',8],
  nameTag:[26,1.3,.5,'文字色','图标色'],
  clock:[33,1.2,1.5,'数字色','图标色'],
  timer:[33,1.2,1.5,'数字色','图标色'],
  title:[35,1.45,1,'标题色','图标色'],
  music:[31,1.36,0,'歌名/歌词','歌手/进度'],
  liveBadge:[27,1.2,2.5,'文字色','点缀色'],
  rolling:[36,1.28,.5,'固定文字色','昵称颜色'],
  lyrics:[38,1.26,0,'歌词颜色','高亮颜色',18]
};
function typeFields(ctx,ui){
  const {k,ly,c,card}=ctx,skin=skins[c.skin],{font,color,range,check}=ui;
  if(card)return cardFields(ctx,'words',ui);
  const align=(path,value)=>`<div class="layer-align">${Object.entries({left:'左对齐',center:'居中',right:'右对齐'}).map(([id,label])=>
    `<button type="button" data-type-align="${path}" data-side="${id}" aria-pressed="${value===id}">${label}</button>`).join('')}</div>`;
  const spacing=(owner,height,space)=>range(owner+'.lineHeight','行间距',.8,3.2,'',height,.05)+range(owner+'.letterSpacing','字间距',-10,60,' px',space,.5);
  if(isPanel(k)){
    const clock=k==='pomodoro',board=k==='board';
    return font('s')+range('s.fontSize',clock?'数字字号':board?'正文字号':'榜单字号',8,300,' px',clock?65:board?22:20)+
      spacing('s',clock?1.35:board?1.55:1.2,clock?-1.5:0)+
      (board?align('s.align',ctx.s.align||ctx.v.align||'left'):clock?'':range('s.rowGap','榜单行距',0,80,' px',8))+
      color('v.ink',board?'正文颜色':'文字颜色')+color('v.accent',board?'标题/图标色':'强调色')+(clock?color('v.restColor','休息颜色'):'');
  }
  if(isCaption(k))return font('v')+range('v.fontSize','字号',8,360)+spacing('v',k==='text'?1.22:1.1,0)+
    align('v.align',ctx.v.align)+color('v.color','文字颜色');
  const [size,lh,ls,label,secondary,gap]=metrics[k],roll=k==='rolling';
  const fields=font('s')+(ly?range('ly.fontSize','字号',12,140):roll?range('v.rollSize','文字大小',12,120):
    range('s.fontSize','字号',8,300,' px',k==='chat'?instanceConfig(c,ctx.id).chatSize:size))+
    spacing('s',lh,ls)+(gap===undefined?'':range('s.rowGap',k==='chat'?'消息间距':'行块间距',0,80,' px',gap));
  if(ly)return fields+align('ly.align',ly.align)+color('ly.color',label)+color('ly.activeColor',secondary);
  if(roll&&ctx.s.color)ctx.v.rollColor=false;
  const accent=k==='liveBadge'?'#ffffff':roll?'#c5eaff':
    (k==='music'||ctx.face)?ctx.s.color||skin.ink:
    c.skin==='night'&&(k==='title'||k==='chat')?skin.accent2:c.accent||skin.accent;
  return fields+(roll?check('v.rollColor','保留弹幕原色'):'')+
    color('s.color',label,roll?'#ffffff':k==='liveBadge'?'#ffffff':skin.ink,true)+
    color('s.subColor',secondary,accent,true)+
    (roll?'<p class="note">选取固定文字色会关闭原色。重新勾选后，跟随每条弹幕的颜色。</p>':'')+
    (ctx.face?check('face.blink','冒号闪烁')+
      (ctx.face.gradient&&ctx.face.start?'<p class="note">渐变已指定起点色。关闭渐变后显示数字色。</p>':'')+
      (ctx.face.blink&&!c.effects?'<p class="note">打开场景动效后冒号才会闪烁。</p>':''):'');
}
function typeStroke(ctx,ui){
  if(ctx.card)return cardFields(ctx,'stroke',ui);
  if(isCaption(ctx.k))return ui.range('v.stroke','文字描边',0,16)+ui.color('v.strokeColor','描边颜色');
  const roll=ctx.k==='rolling';
  return ui.range(roll?'v.rollStroke':'s.outline','文字描边',0,20)+
    ui.color('s.outlineColor','描边颜色',roll?'#0b152c':'#0d1e34',true);
}
function typeContent(ctx){
  const {k,card}=ctx,isCards=k==='cards',ui=fieldUI(ctx);
  const heading=(title,name)=>`<div class="parts-heading"><b>${title}</b><button type="button" class="btn linklike" data-reset-type="${name}">${icon('undo',14)}恢复默认</button></div>`;
  const copy=(scope,label)=>isCards?`<button type="button" class="btn secondary full" data-copy-type="${scope}">${icon('copy',15)}${label}</button>`:'';
  return heading('文字排版','words')+typeFields(ctx,ui)+typeStroke(ctx,ui)+copy('words','将排版应用到全部类型')+
    (card?heading('图标与信息','detail')+cardFields(ctx,'detail',ui)+copy('detail','将信息设置应用到全部类型'):'');
}
export function typeInspector(c,id,k,type){
  if(!textWidgets.includes(k))return '';
  return `<div class="type-inspector" data-owner="${id}">${typeContent(beginLook(c,id,type))}</div>`;
}
// Continuous edits leave the input node mounted, preserving the caret and scroll.
export function installTypeInspector(get,commit,getKind,report){
  let colorTimer=0,pendingColor=null;
  function flushColor(){
    if(!pendingColor)return;
    clearTimeout(colorTimer);colorTimer=0;
    const {patch,opts}=pendingColor;pendingColor=null;
    commit(patch,opts);
  }
  function edit(e){
    const box=e.target.closest('#partFields .type-inspector');
    if(!box||e.isComposing)return;
    const id=box.dataset.owner;
    if(box.closest('#partFields').dataset.id!==id)return;
    try{
      let redraw=false,key='';
      const ctx=beginLook(get(),id,getKind());
      if(e.type==='click'){
        flushColor();
        const b=e.target.closest('button')?.dataset;
        if(!b)return;
        if(b.typeAlign)updateField(ctx,b.typeAlign,b.side);
        else if('avatarFrame'in b)updateField(ctx,'card.avatarFrame',b.avatarFrame);
        else if(b.autoColor){
          const [target,name]=b.autoColor.split('.');
          updateField(ctx,b.autoColor,target==='card'?cardLooks.frost[name]:undefined);
        }else if(b.resetType)restoreSection(ctx,b.resetType);
        else if(b.copyType)duplicateCards(ctx,b.copyType);
        else return;
        redraw=true;
      }else{
        const change=fieldChange(e);if(!change)return;
        key=change.key;
        updateField(ctx,key,change.value);
        if(key==='s.weight'){
          box.querySelector('select[data-field="s.weight"]').value=String(change.value);
          box.querySelector('[data-toggle-weight]').checked=letteringState(ctx.look).bold;
        }
        if(key==='s.color'&&!ctx.s.subColor&&(ctx.k==='music'||ctx.face)){
          // The inherited swatch follows the primary color without resetting the open picker.
          box.querySelector('[data-field="s.subColor"]').value=change.value;
          box.querySelector('[data-hex-value="s.subColor"]').value=change.value.toUpperCase();
        }
        if(ctx.k==='rolling'){
          if(key==='v.rollColor'&&change.value)delete ctx.s.color;
          if(key==='s.color'){
            ctx.v.rollColor=false;
            box.querySelector('[data-field="v.rollColor"]').checked=false;
          }
        }
        redraw=key.endsWith('.font')||key==='v.rollColor'||key==='card.picture';
      }
      const patch=lookPatch(ctx),opts={render:false,merge:key?id+'-'+ctx.type+'-'+key:'',label:'组件管理'};
      if(e.type==='input'&&(e.target.type==='color'||e.target.type==='range')&&!redraw){
        pendingColor={patch,opts};
        if(!colorTimer)colorTimer=setTimeout(flushColor,55);
        return;
      }
      clearTimeout(colorTimer);colorTimer=0;pendingColor=null;
      commit(patch,opts);
      if(redraw)box.innerHTML=typeContent(beginLook(get(),id,getKind()));
    }catch(error){report(error)}
  }
  for(const name of ['input','change','compositionend','click'])document.addEventListener(name,edit);
}
