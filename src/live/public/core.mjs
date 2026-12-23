// Shared between the editor, the standalone browser source and the server.
import {cleanProjection,cleanTypeGlow} from './shadows.mjs';
import {cleanPlates,plateDefaults} from './plates.mjs';
import {extraTypes,cleanExtra,extraLookFields,isPictureLayer,isClip} from './widgets.mjs';
export const scenes = {
  game:  {name:'游戏', art:0, icon:'game', en:'GAME ON', field:'title'},
  chat:  {name:'自由杂谈', art:1, icon:'coffee', en:'JUST CHATTING', field:'chatTitle'},
  away:  {name:'暂时离开', art:2, icon:'cup', en:'BE RIGHT BACK', field:'awayTitle'},
  end:   {name:'直播结束', art:3, icon:'moon', en:'SEE YOU NEXT TIME', field:'endTitle'}
};
export const canvases=['16:9','16:10','21:9','4:3','1:1','3:4','9:16','custom'];
export const ratios=['16:9','16:10','21:9','4:3','5:4','3:2','1:1','3:4','9:16','custom'];
// Embedded browser sources may predate CSS color-mix. Work in sRGB with
// normalized hex inputs, preserving the alpha of each individual surface.
export function stageColor(hex,percent,base){
  const rgb=value=>[1,3,5].map(i=>parseInt(value.slice(i,i+2),16));
  const a=rgb(hex),weight=clamp(percent,0,100)/100;
  if(!base)return 'rgba('+a.join(',')+','+Number(weight.toFixed(4))+')';
  return '#'+rgb(base).map((v,i)=>Math.round(a[i]*weight+v*(1-weight)).toString(16).padStart(2,'0')).join('');
}
export const skins = {
  ice:   {name:'晴空蓝', bg:'#c1ddff', paper:'#f5fbff', ink:'#183660', accent:'#326be4', accent2:'#7eafff', soft:'#98ede5'},
  lilac: {name:'风信紫', bg:'#daceff', paper:'#fbf9ff', ink:'#382866',accent:'#8160db', accent2:'#ae99ff',soft:'#8edcea'},
  mint:  {name:'薄荷绿', bg:'#bcefe5', paper:'#f6fffe', ink:'#124a52', accent:'#088389',accent2:'#5fc6be',soft:'#f4d098'},
  rose:  {name:'樱花粉', bg:'#ffdae9', paper:'#fff9fa',ink:'#672c4e', accent:'#d14f86',accent2:'#ff95b1',soft:'#a9e5d8'},
  night: {name:'星夜蓝', bg:'#182b55', paper:'#1a2851', ink:'#eff6ff',accent:'#5679dc',accent2:'#8dbeff',soft:'#84eedf'}
};
export const eventNames={gift:'礼物',guard:'上舰',sc:'醒目留言',follow:'关注'};
export const cardNames={message:'普通弹幕',...eventNames};
export const rollPresets={
  quiet:{rollSpeed:145,rollDensity:3,rollArea:25},
  normal:{rollSpeed:205,rollDensity:6,rollArea:45},
  lively:{rollSpeed:285,rollDensity:9,rollArea:75}
};
const initialCardOptions=Object.fromEntries(Object.keys(cardNames).map(type=>[type,{
  on:true,seconds:0,motion:type==='guard'?'pop':'slide',sound:'off'
}]));
export const cardFonts={
  system:['系统黑体','"Segoe UI","Microsoft YaHei UI","PingFang SC",sans-serif'],
  round:['圆体','"YouYuan","幼圆","Yuanti SC","Microsoft YaHei",sans-serif'],
  serif:['宋体','"SimSun","Songti SC","Noto Serif CJK SC",serif'],
  kai:['楷体','"KaiTi","STKaiti","Kaiti SC",serif'],
  mono:['等宽体','"Cascadia Mono","Consolas","Microsoft YaHei",monospace'],
  local:['指定字体','sans-serif']
};
// Only native booleans are accepted from imported scenes. The three lines
// can coexist and never carry arbitrary CSS values into the live output.
const letterFlags={italic:false,underline:false,strike:false,overline:false};
export function textLines(s){
  return [s.underline&&'underline',s.strike&&'line-through',s.overline&&'overline'].filter(Boolean).join(' ')||'none';
}
// Unset keeps the heavier body of legacy membership cards.
export const cardBodyBold=(style,type)=>style.bold??(type==='guard');
export const avatarFrames=[
  ['','无'],['ring','流光蓝环'],['gold','尊贵金冠'],['sakura','樱粉花环'],
  ['neon','霓虹紫青'],['mint','薄荷双环'],['ribbon','星愿彩带']
];
const frostedCard={
  ...letterFlags,bold:null,
  fill:'',tint:'',rank1:'',rank2:'',rank3:'',edge:'',nameInk:'',textInk:'',valueInk:'',shadowInk:'#07224e',outlineInk:'#0d1e34',
  alpha:94,radius:15,border:2,blur:-1,shadow:15,washed:true,ornament:true,
  font:'system',fontName:'',nameSize:28,textSize:24,valueSize:32,weight:750,align:'left',valign:'center',letterSpacing:0,rowGap:0,outline:0,textShadow:0,
  picture:'auto',fallbackIcon:false,avatarFrame:'',iconSize:64,square:false,pictureSide:'left',showName:true,showTitles:true,showMedals:true,showValue:true,showBadge:true,
  showSeconds:true,showProgress:true,progressSize:4,plates:{...plateDefaults,items:[]}
};
export const cardLooks={
  frost:frostedCard,
  midnight:{...frostedCard,fill:'#0a1732',edge:'#5683be',nameInk:'#f9fdff',textInk:'#d5e8ff',valueInk:'#f4f8ff',
    alpha:82,border:1,shadow:22,radius:16,iconSize:58,ornament:false},
  clean:{...frostedCard,fill:'#ffffff',nameInk:'#102344',textInk:'#3e5573',edge:'#cddbed',alpha:97,washed:false,
    square:true,radius:6,shadow:6,border:1,iconSize:56,ornament:false,progressSize:6},
  bare:{...frostedCard,alpha:0,radius:0,border:0,shadow:0,blur:0,nameInk:'#ffffff',textInk:'#ffffff',valueInk:'#fff1a8',
    outline:3,textShadow:6,washed:false,ornament:false,picture:'off',showProgress:false}
};
const cardNums={alpha:[0,100],radius:[0,120],border:[0,24],blur:[-1,80],shadow:[0,80],nameSize:[12,120],textSize:[12,120],
  valueSize:[12,120],rowGap:[0,80],outline:[0,20],textShadow:[0,48],iconSize:[20,160],progressSize:[1,24]};
const cardChoices={font:Object.keys(cardFonts),weight:[400,500,600,700,750,900],align:['left','center','right'],valign:['top','center','bottom'],picture:['auto','icon','off'],pictureSide:['left','right'],avatarFrame:avatarFrames.map(([id])=>id)};
export function cleanCard(input){
  const card={...frostedCard};
  if(!input||typeof input!=='object')return card;
  for(const key of ['typeShadow','dropShadow']){
    const shadow=cleanProjection(input[key]);if(shadow)card[key]=shadow;
  }
  const glow=cleanTypeGlow(input.typeGlow);if(glow)card.typeGlow=glow;
  for(const k of Object.keys(frostedCard)){
    const v=input[k];
    if(cardNums[k]){
      if(Number.isFinite(v))card[k]=clamp(Math.round(v),...cardNums[k]);
    }else if(k==='letterSpacing'){
      if(Number.isFinite(v))card[k]=Math.round(clamp(v,-10,60)*2)/2;
    }else if(cardChoices[k]){
      if(cardChoices[k].includes(v))card[k]=v;
    }else if(k==='plates')card.plates=cleanPlates(v,mediaId);
    else if(k==='fontName')card[k]=safeText(v,60).replace(/[^\p{L}\p{M}\p{N} ._-]/gu,'').trim();
    else if(k==='bold'||typeof card[k]==='boolean'){
      if(typeof v==='boolean')card[k]=v;
    }else if(typeof v==='string'&&/^#[\da-f]{6}$/i.test(v))card[k]=v;
  }
  return card;
}
const initialCards=Object.fromEntries(Object.keys(cardNames).map(type=>[type,{...frostedCard}]));
export const defaultLyricsStyle={
  bgColor:'#0c1b36',bgOpacity:0,radius:15,color:'#ffffff',activeColor:'#ffffff',
  fontSize:38,align:'left',shadow:12
};
const lyricsNums={bgOpacity:[0,100],radius:[0,120],fontSize:[12,140],shadow:[0,64]};
export function cleanLyricsStyle(input){
  const out={...defaultLyricsStyle};
  if(!input||typeof input!=='object')return out;
  for(const k of Object.keys(out)){
    const v=input[k];
    if(lyricsNums[k]){
      if(Number.isFinite(v))out[k]=clamp(Math.round(v),...lyricsNums[k]);
    }else if(k==='align'){
      if(['left','center','right'].includes(v))out[k]=v;
    }else if(typeof v==='string'&&/^#[\da-f]{6}$/i.test(v))out[k]=v;
  }
  return out;
}
export const defaultWidgetStyle={
  ...letterFlags,
  fill:'',alpha:-1,radius:-1,border:-1,borderColor:'',shadow:-1,shadowColor:'#07224e',
  font:'system',fontName:'',weight:0,fontSize:0,lineHeight:0,letterSpacing:-99,rowGap:-1,
  color:'',subColor:'',outline:-1,outlineColor:'',textShadow:-1,textShadowColor:'#07224e',align:''
};
export const widgetLooks={
  auto:{},
  frost:{fill:'#f5fbff',alpha:88,radius:15,border:2,borderColor:'#ffffff',shadow:16,shadowColor:'#0e326e',color:'#183660',subColor:'#326be4',outline:0,textShadow:0},
  midnight:{fill:'#0a1732',alpha:82,radius:15,border:1,borderColor:'#5683be',shadow:22,shadowColor:'#040c22',color:'#f4f9ff',subColor:'#98c3ff',outline:0,textShadow:0},
  clean:{fill:'#ffffff',alpha:96,radius:8,border:1,borderColor:'#cddbed',shadow:8,shadowColor:'#0d254a',color:'#142a4f',subColor:'#46648c',outline:0,textShadow:0},
  bare:{fill:'',alpha:0,radius:0,border:0,borderColor:'',shadow:0,color:'#ffffff',subColor:'#dcebff',outline:2,outlineColor:'#0b1930',textShadow:6,textShadowColor:'#06142a'}
};
const widgetStyleNums={
  alpha:[-1,100],radius:[-1,120],border:[-1,24],shadow:[-1,80],fontSize:[0,300],
  rowGap:[-1,80],outline:[-1,20],textShadow:[-1,48]
};
export function cleanWidgetStyle(input){
  const out={};
  if(!input||typeof input!=='object')return out;
  for(const k of Object.keys(defaultWidgetStyle)){
    const v=input[k],def=defaultWidgetStyle[k];
    if(v===undefined||v===null||v===def)continue;
    if(widgetStyleNums[k]){
      if(Number.isFinite(v)){
        const n=clamp(Math.round(v),...widgetStyleNums[k]);
        if(n!==def)out[k]=n;
      }
    }else if(k==='lineHeight'){
      if(Number.isFinite(v)&&v>0){
        const n=Math.round(clamp(v,.8,3.2)*20)/20;
        if(n!==def)out[k]=n;
      }
    }else if(k==='letterSpacing'){
      if(Number.isFinite(v)&&v>-90){
        const n=Math.round(clamp(v,-10,60)*2)/2;
        if(n!==def)out[k]=n;
      }
    }else if(typeof def==='boolean'){
      if(typeof v==='boolean')out[k]=v;
    }else if(k==='weight'){
      if([400,500,600,700,750,900].includes(v))out[k]=v;
    }else if(k==='font'){
      if(Object.hasOwn(cardFonts,v)&&v!==def)out[k]=v;
    }else if(k==='fontName'){
      const name=safeText(v,60).replace(/[^\p{L}\p{M}\p{N} ._-]/gu,'').trim();
      if(name)out[k]=name;
    }else if(k==='align'){
      if(['left','center','right'].includes(v))out[k]=v;
    }else if(typeof v==='string'&&/^#[\da-f]{6}$/i.test(v)&&v.toLowerCase()!==def.toLowerCase()){
      out[k]=v.toLowerCase();
    }
  }
  return out;
}
export function widgetFontFamily(font,fontName){
  if(font==='local'&&fontName)return `"${fontName}",${cardFonts.system[1]}`;
  return cardFonts[font]?.[1]||cardFonts.system[1];
}
const defaultDigits={gradient:false,end:'#6dd9ff',angle:115,glow:'#328cff',power:0,blur:12,blink:false};
export const defaults = {
  language:'zh',scene:'game', title:'夏日列车 · 沿着海岸线出发', titleIcon:true, chatTitle:'来聊聊天吧', awayTitle:'去倒杯水，马上回来', endTitle:'今天也谢谢你来',
  streamer:'Conium Acid', nameDecor:true, canvas:'16:9', height:1080, customW:1920,customH:1080, gameRatio:'16:9', gameW:16,gameH:9,gameBorder:true,gameRadius:0,
  layout:'right',sideSize:22, padding:20, skin:'ice',accent:'',glass:86,blur:21,decor:true, clock:true, nameTag:true,
  chat:true,chatSize:27, showUser:true, showFaces:true, showTitles:true, showMedals:true, showIcons:false, showGift:true,maxLines:7, blocked:'', expire:0,
  chatHeader:true,chatHeading:'直播弹幕',chatSubtitle:'CHAT',chatBubble:true,chatStar:true,chatOrder:'bottom',chatMinMedal:0,
  chatRowStyle:'flat',chatRowBg:'',chatRowAlpha:64,chatRowRadius:14,chatRowGap:8,chatRowPadY:6,chatRowPadX:10,chatRowBlur:0,chatRowBorder:true,chatRowBorderW:1,chatRowBorderColor:'',chatRowShadow:true,chatFaceShape:'circle',chatTagPill:false,
  rolling:false,...rollPresets.normal,rollSize:33,rollAlpha:94,rollStroke:3,rollColor:true,rollNames:true,rollFaces:true,rollTitles:true,rollMedals:true,rollGifts:true,
  rollPlates:{mode:'simple',order:'cycle',index:0,items:[]},rollBg:'#10264a',rollBgAlpha:0,rollRadius:99,rollBorder:3,rollBorderColor:'#ffffff',
  rollSafe:false,safeX:34,safeY:32,safeW:32,safeH:36,
  cards:false,cardPlates:{...plateDefaults,items:[]},cardVolume:25,cardOptions:initialCardOptions,cardStyles:initialCards,cardGap:10,cardHeight:98,cardLimit:5,cardAnchor:'bl',fromAlerts:'',
  cardMinPrice:0,cardMinGift:1,giftVerb:'',guardVerb:'',followText:'',
  clockIcon:true,clockFace:{...defaultDigits},clock24:true,clockSeconds:true,clockDate:false,albumStyle:'square',albumPeriod:12,
  timer:false,timerIcon:true,timerFace:{...defaultDigits},timerFromClock:false,timerStart:0,timerHeld:0,
  music:true, lyric:true, musicArtist:true, musicWave:true, musicProgress:true, musicHideIdle:false,
  lyrics:false, lyricsStyle:defaultLyricsStyle, lyricsMode:'both', lyricsHideIdle:false, lyricsFade:16, lyricsActiveScale:116, lyricsDimOpacity:40,
  offset:0, album:true, idleText:'暂无播放', gallery:true, seconds:10, effects:true, fit:'cover',
  badgeText:'', badgeDot:true, badgeDotColor:'',
  galleryItems:['art:0','art:1','art:2','art:3'],galleryPause:false,galleryEpoch:0,galleryIndex:0,customBg:'',breakMinutes:0,breakUntil:0,
  imageSlots:{},imageCrops:{},useArt:false,pinCover:false,
  layoutGuides:[],layers:{},layerState:{},groups:[],groupPresets:[],appearancePresets:[],layerOrder:[],frameMode:'auto',widgets:{},widgetFX:{},widgetStyles:{},customCSS:'',widgetCSS:{},showGame:true,showTitle:true,liveBadge:true
};
// Geometry is saved as fractions of the canvas. Limits use the short side as a 1080-unit ruler.
export function setPortrait(){}
export const widgetTypes={
  rolling:{label:'全屏弹幕',icon:'fly',selector:'.roll-region',limits:[174,56,.2,70]},
  lyrics: {label:'滚动歌词',icon:'lyrics',selector:'.lyric-wall',limits:[220,120,.25,8]},
  music:  {label:'歌曲卡片',icon:'note',selector:'.now-playing',limits:[265,72,1.9,21]},
  gallery:{label:'滚动图集',icon:'images',selector:'.photo-strip',limits:[112,60,.24,25]},
  chat:   {label:'弹幕列表',icon:'chat',selector:'.chat',limits:[196,144,.14,5]},
  title:  {label:'直播标题',icon:'text',selector:'.show-title',flag:'showTitle',limits:[115,28,1.8,48]},
  nameTag:{label:'主播名牌',icon:'spark',selector:'.header-name',limits:[105,28,1.65,25]},
  clock:  {label:'时钟',icon:'clock',selector:'.show-clock:not(.show-timer)',limits:[110,25,2.1,12]},
  timer:  {label:'计时器',icon:'timer',hint:'正计时，可暂停、继续和归零',selector:'.show-timer',limits:[110,25,2.1,12]},
  liveBadge:{label:'直播状态',icon:'signal',selector:'.live-flag',limits:[65,24,1.8,7]},
  cards:{label:'互动卡片',icon:'gift',selector:'.message-stack',limits:[198,70,.15,9]},
  game:{label:'透明画布',icon:'scan',selector:'.view-port.game-window',flag:'showGame'}
};
// The order is independent from the automatic layout. The first row paints on top.
// Older scenes with only widgets[id].z are read in that same visual order.
export const layerTypes={
  ...extraTypes,
  songtitle:{label:'当前播放的歌名',icon:'note',hint:'只显示歌名，切歌时自动更新',limits:[54,20,.4,80]},
  countdown:{label:'倒计时',icon:'timer',hint:'设置时长，开始或暂停',limits:[56,24,.3,60]},
  text:{label:'文字',icon:'text',hint:'自定义文字、描边和阴影',limits:[28,18,.03,100]},
  glass:{label:'矩形',icon:'rectangle',hint:'模糊下方的网页图层',limits:[14,14,.002,500]},
  image:{label:'图片',icon:'picture',hint:'保留透明背景，默认等比缩放',limits:[4,4,.001,1000]}
};
export const maxLayers=48;
// The original, unnumbered widgets retain their V3.18 keys. Numbered
// instances share the input stream, never a mutable block of display options.
const instanceKeys={
  rolling:['rollSize','rollStroke','rollAlpha','rollSpeed','rollDensity','rollArea','rollColor','rollNames','rollFaces','rollTitles','rollMedals','rollGifts','rollPlates','rollBg','rollBgAlpha','rollRadius','rollBorder','rollBorderColor','rollSafe','safeX','safeY','safeW','safeH'],
  chat:['imageSlots','imageCrops','chatHeader','chatHeading','chatSubtitle','chatBubble','chatStar','chatOrder','chatMinMedal','chatRowStyle','chatRowBg','chatRowAlpha','chatRowRadius','chatRowGap','chatRowPadY','chatRowPadX','chatRowBlur','chatRowBorder','chatRowBorderW','chatRowBorderColor','chatRowShadow','chatFaceShape','chatTagPill','showUser','showFaces','showMedals','showIcons','showTitles','showGift','maxLines','chatSize','expire'],
  cards:['cardOptions','cardStyles','cardPlates','cardGap','cardHeight','cardLimit','cardAnchor','cardVolume','cardMinPrice','cardMinGift','giftVerb','guardVerb','followText','fromAlerts'],
  music:['lyric','album','albumStyle','albumPeriod','idleText','musicArtist','musicWave','musicProgress','musicHideIdle'],
  lyrics:['lyricsStyle','lyricsMode','lyricsHideIdle','lyricsFade','lyricsActiveScale','lyricsDimOpacity'],
  nameTag:['streamer','nameDecor'],title:['title','titleIcon'],
  gallery:['galleryItems','imageCrops','seconds','fit','galleryEpoch','galleryPause','galleryIndex'],
  clock:['clockIcon','clockFace','clock24','clockSeconds','clockDate'],timer:['timerStart','timerHeld','timerIcon','timerFace','timerFromClock'],
  game:['gameRatio','gameW','gameH','gameBorder','gameRadius'],liveBadge:['badgeText','badgeDot','badgeDotColor']
};
const extraKey=new RegExp('^('+[...Object.keys(layerTypes),...Object.keys(widgetTypes)].join('|')+')-([1-9]\\d{0,3})$');
const fieldsOf=(source,keys)=>Object.fromEntries(keys.filter(k=>Object.hasOwn(source||{},k)).map(k=>[k,source[k]]));
export const layerKind=(c,id)=>c.layers?.[id]?.kind||id;
export const captionKinds=['text','countdown','songtitle'];
export const textWidgets=['chat','title','nameTag','music','clock','timer','liveBadge',...captionKinds,'lyrics','cards','ranking','pomodoro','board','rolling'];
export const isInstance=(c,id)=>!!c.layers?.[id]&&Object.hasOwn(widgetTypes,c.layers[id].kind);
export const isHidden=(c,id)=>c.layerState?.[id]?.hidden===true;
export const isLocked=(c,id)=>c.layerState?.[id]?.locked===true;
// Coordinates are fractions of the output canvas. The controller's own
// ruler visibility is a local preference, never part of a scene.
export const maxGuides=64;
export function cleanGuides(input){
  if(!Array.isArray(input))return [];
  const out=[];
  for(const item of input.slice(0,maxGuides)){
    if(!item||!['x','y'].includes(item.axis)||!Number.isFinite(item.position))continue;
    const position=clamp(item.position,0,1);
    if(!out.some(g=>g.axis===item.axis&&Math.abs(g.position-position)<1e-7))out.push({axis:item.axis,position});
  }
  return out;
}
export function cleanPose(input,kind){
  const out={};
  if(kind!=='game'&&Number.isFinite(input?.turn)){
    const turn=Math.round(clamp(input.turn,-180,180)*10)/10;
    if(turn)out.turn=turn;
  }
  if(Number.isInteger(input?.pivot)&&input.pivot!==4&&input.pivot>=0&&input.pivot<=8)out.pivot=input.pivot;
  return out;
}
export function layerFlagPatch(c,id,prop,value){
  const layerState={...c.layerState},flags={...layerState[id]};
  if(value)flags[prop]=true;else delete flags[prop];
  if(Object.keys(flags).length)layerState[id]=flags;else delete layerState[id];
  return {layerState};
}
function cleanOptions(kind,value){
  const keys=instanceKeys[kind];
  if(!keys.length)return {};
  // Whitelist before normalizing, so nesting a layer cannot recurse.
  const src=fieldsOf(value,keys);
  if(kind==='chat')for(const key of ['imageSlots','imageCrops'])src[key]=fieldsOf(src[key],['chatIcon']);
  return fieldsOf(normalizeFields(src,keys),keys);
}
export function instanceConfig(c,id){
  if(!isInstance(c,id))return c;
  const {kind,options}=c.layers[id];
  const view={...c,...options};
  view[widgetTypes[kind].flag||kind]=true;
  if(kind==='title')view[scenes[c.scene].field]=options.title;
  for(const prop of ['widgetFX','widgetStyles','widgets']){
    view[prop]={...c[prop],[kind]:c[prop]?.[id]};
  }
  if(kind==='gallery'&&!view.widgets[kind]){
    const g=geometry(c);view.widgets[kind]=widgetValue(widgetRect(c,id,g),g);
  }
  return view;
}
export function instancePatch(c,id,patch){
  if(!isInstance(c,id))return patch;
  const v=c.layers[id],options={...v.options,...fieldsOf(patch,instanceKeys[v.kind])};
  return {layers:{...c.layers,[id]:{...v,options}}};
}
function cleanFX(fx,kind){
  const next={};
  // Cards keep a distinct glow per message type instead of a second layer default.
  if(fx?.typeGlow&&textWidgets.includes(kind)&&kind!=='cards'){
    const glow=cleanTypeGlow(fx.typeGlow);if(glow)next.typeGlow=glow;
  }
  for(const key of ['dropShadow','typeShadow']){
    const s=cleanProjection(fx?.[key]);if(s)next[key]=s;
  }
  if(Number.isFinite(fx?.blur)&&kind!=='glass')next.blur=clamp(Math.round(fx.blur),0,80);
  if(Number.isFinite(fx?.soften)&&fx.soften>0)next.soften=clamp(Math.round(fx.soften),0,48);
  return next;
}
const presetFields={
  ...extraLookFields,
  game:['gameBorder','gameRadius'],
  text:['color','fontSize','stroke','strokeColor','shadow','shadowColor','bold','align','font','fontName','lineHeight','letterSpacing'],
  image:['opacity'],glass:['blur','opacity','color'],lyrics:['lyricsStyle'],rolling:['rollSize','rollAlpha','rollStroke','rollColor','rollPlates','rollBg','rollBgAlpha','rollRadius','rollBorder','rollBorderColor'],
  chat:['chatSize','chatHeader','chatBubble','chatStar','chatRowStyle','chatRowBg','chatRowAlpha','chatRowRadius','chatRowGap','chatRowBorder','chatRowShadow','chatFaceShape','chatTagPill'],music:['album','lyric','albumStyle','albumPeriod'],clock:['clockIcon','clockFace'],timer:['timerIcon','timerFace'],
  cards:['cardStyles','cardGap','cardHeight','cardPlates']
};
presetFields.countdown=presetFields.songtitle=presetFields.text;
export const maxLooks=40;
export function cleanLook(v){
  const legacy=v?.kind==='alerts',kind=legacy?'cards':v?.kind,name=safeText(v?.name,32).trim();
  if(!name||typeof kind!=='string'||(!Object.hasOwn(widgetTypes,kind)&&!Object.hasOwn(layerTypes,kind)))return;
  const keys=presetFields[kind]||[];
  const source=legacy?{
    cardStyles:v.values?.alertStyles?{message:frostedCard,...v.values.alertStyles}:undefined,
    cardGap:v.values?.alertGap,
    cardPlates:v.values?.alertPlates
  }:v.values;
  const raw=fieldsOf(source,keys);
  const values=kind==='image'?{opacity:imageOpacity(raw.opacity)}:
    Object.hasOwn(extraTypes,kind)?cleanExtra(kind,raw,true):
    Object.hasOwn(layerTypes,kind)?cleanLayer(kind+'-1',raw):normalizeFields(raw,keys);
  // A simple appearance does not need a copy of any previously uploaded files.
  if(kind==='cards'&&values.cardPlates?.mode==='simple')values.cardPlates={...plateDefaults,items:[]};
  return {kind,name,style:cleanWidgetStyle(v.style),fx:cleanFX(v.fx,kind),values:fieldsOf(values,keys)};
}
export function layerLook(c,id,name='外观'){
  const kind=layerKind(c,id),data=Object.hasOwn(widgetTypes,kind)?instanceConfig(c,id):c.layers[id];
  const look=cleanLook({kind,name,style:c.widgetStyles[id],fx:c.widgetFX[id],values:data});
  return look;
}
export function saveLook(c,id,name){
  const look=layerLook(c,id,name),kind=layerKind(c,id);
  if(!look)throw Error('请输入预设名称');
  const looks=[...c.appearancePresets];
  if(looks.some(v=>v.name===look.name&&clockLookFor(v,kind)))throw Error('已有同名预设，请换一个名称');
  if(looks.length>=maxLooks)throw Error('已保存 40 个预设，请先删除不用的预设。');
  return {appearancePresets:[...looks,look]};
}
export function useLook(c,id,index){
  return applyLook(c,id,c.appearancePresets[index]);
}
// The old clock appearance covered both displays. Keep saved looks usable
// in either direction without copying start times or elapsed seconds.
export function clockLookFor(look,kind){
  if(!look||look.kind===kind)return look;
  if(!['clock','timer'].includes(look.kind)||!['clock','timer'].includes(kind))return;
  return {...look,kind,values:{
    [kind+'Face']:look.values[look.kind+'Face'],
    [kind+'Icon']:look.values[look.kind+'Icon']
  }};
}
export function applyLook(c,id,look){
  look=clockLookFor(look,layerKind(c,id));
  if(!look)throw Error('请选择相同类型的外观预设');
  const {values,style,fx}=structuredClone(look);
  // Applying a simple look should leave the destination's image tray intact.
  if(look.kind==='cards'&&values.cardPlates?.mode==='simple')values.cardPlates={...instanceConfig(c,id).cardPlates,mode:'simple'};
  const patch=Object.hasOwn(widgetTypes,look.kind)?instancePatch(c,id,values):
    {layers:{...c.layers,[id]:{...c.layers[id],...values}}};
  return {...patch,widgetStyles:{...c.widgetStyles,[id]:style},widgetFX:{...c.widgetFX,[id]:fx}};
}
const imageOpacity=value=>Number.isFinite(value)?clamp(Math.round(value),0,100):100;
function cleanLayer(id,v){
  const kind=id.match(extraKey)?.[1];
  if(!kind||!v||typeof v!=='object')return;
  if(Object.hasOwn(widgetTypes,kind))return {kind,options:cleanOptions(kind,v.options)};
  if(Object.hasOwn(extraTypes,kind))return cleanExtra(kind,v);
  const bool=(k,d)=>typeof v[k]==='boolean'?v[k]:d;
  const num=(k,d,l,h)=>Number.isFinite(v[k])?clamp(Math.round(v[k]),l,h):d;
  const color=(k,d)=>typeof v[k]==='string'&&/^#[a-f0-9]{6}$/i.test(v[k])?v[k]:d;
  if(kind==='image'){
    if(typeof v.file!=='string'||!mediaId.test(v.file))return;
    return {kind,file:v.file,lock:bool('lock',true),opacity:imageOpacity(v.opacity),
      aspect:Number.isFinite(v.aspect)&&v.aspect>0?clamp(v.aspect,1/48000000,48000000):1};
  }
  if(kind==='glass')return {kind,color:color('color','#e4f1ff'),opacity:num('opacity',36,0,100),blur:num('blur',21,0,80)};
  const style={kind,color:color('color','#ffffff'),fontSize:num('fontSize',kind==='countdown'?84:kind==='songtitle'?48:56,8,360),
    stroke:num('stroke',1,0,16),strokeColor:color('strokeColor','#183660'),
    shadow:num('shadow',8,0,48),shadowColor:color('shadowColor','#103372'),
    bold:bool('bold',true),align:['left','center','right'].includes(v.align)?v.align:'center',
    font:Object.hasOwn(cardFonts,v.font)?v.font:'system',
    fontName:safeText(v.fontName,60).replace(/[^\p{L}\p{M}\p{N} ._-]/gu,'').trim(),
    lineHeight:Number.isFinite(v.lineHeight)&&v.lineHeight>0?Math.round(clamp(v.lineHeight,1,2.4)*20)/20:0,
    letterSpacing:Number.isFinite(v.letterSpacing)?Math.round(clamp(v.letterSpacing,-4,24)*2)/2:0};
  if(kind==='text')return {...style,text:typeof v.text==='string'?safeText(v.text,600):'自定义文字'};
  if(kind==='songtitle')return {...style,idleText:safeText(v.idleText,60),hidePaused:bool('hidePaused',false),
    overflow:['marquee','shrink','ellipsis'].includes(v.overflow)?v.overflow:'marquee'};
  const duration=num('duration',300,1,359999);
  return {...style,duration,remaining:num('remaining',duration*1000,0,duration*1000),deadline:num('deadline',0,0,9999999999999)};
}
export function remainingMs(v,now){
  return v.deadline?clamp(v.deadline-now,0,v.duration*1000):v.remaining;
}
export function timerSeconds(c,now){
  return (Math.round(c.timerHeld*1000)+(c.timerStart?Math.max(0,now-c.timerStart):0))/1000;
}
export function changeTimer(c,id,now,reset=false){
  if(layerKind(c,id)!=='timer'||!widgetOn(c,id))throw Error('请先选择计时器。');
  const view=instanceConfig(c,id);
  const patch=reset?{timerStart:0,timerHeld:0}:view.timerStart?
    {timerStart:0,timerHeld:timerSeconds(view,now)}:{timerStart:now};
  return instancePatch(c,id,patch);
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
  const kind=layerKind(c,id);return widgetTypes[kind]||layerTypes[kind];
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
  if(kind==='game'){
    if(widgetOn(c,'game'))throw Error('每个布局只能放一个透明画布。');
    const values=fieldsOf(options.options,instanceKeys.game);
    return {id:'game',patch:{showGame:true,...values,...layerFlagPatch(c,'game','hidden',false),
      ...reorderPatch(c,['game',...layerStack(c,true)])}};
  }
  if(!Object.hasOwn(layerTypes,kind)&&!Object.hasOwn(widgetTypes,kind))throw Error('未识别的图层种类');
  if(Object.keys(c.layers||{}).length>=maxLayers)throw Error('已添加 48 个自定义图层，请先移除不需要的图层。');
  let n=Object.hasOwn(widgetTypes,kind)?2:1;
  while(c.layers?.[kind+'-'+n])n++;
  const id=kind+'-'+n,layer=cleanLayer(id,options);
  if(!layer)throw Error('请选择有效的图片');
  const layers={...c.layers,[id]:layer};
  return {id,patch:{layers,...reorderPatch({...c,layers},[id,...layerStack(c,true)])}};
}
// Numbered copies own their presentation. Copying has no side effects on
// the source, including image proportions, timer deadlines and layer flags.
export function copyComponent(c,source,sourceRect){
  if(!widgetOn(c,source))throw Error('请先选择画面中的组件');
  const kind=layerKind(c,source);
  const {id,patch}=createLayer(c,kind,componentData(c,source)),g=geometry(c);
  if(kind==='timer')patch.layers[id].options.timerFromClock=false;
  const name=c.layerState[source]?.name,pose=cleanPose(c.layerState[source],kind);
  if(name)pose.name=name.slice(0,24)+' 副本';
  if(Object.keys(pose).length)patch.layerState={...c.layerState,[id]:pose};
  const base=sourceRect||widgetRect(c,source,g)||initialLayerRect({...c,...patch},id,g);
  const offset=Math.max(8,Math.round(32*g.u)),next={...base};
  next.x+=base.x+base.w+offset>g.w?-offset:offset;
  next.y+=base.y+base.h+offset>g.h?-offset:offset;
  patch.widgets[id]=widgetValue(fitWidget(id,next,g,'',{...c,...patch}),g,10+patch.layerOrder.length);
  for(const key of ['widgetStyles','widgetFX','widgetCSS'])if(c[key]?.[source])patch[key]={...c[key],[id]:structuredClone(c[key][source])};
  return {id,patch};
}
export function alignedRect(r,anchor,direction){
  const v={...r};
  if(direction==='left')v.x=anchor.x;
  if(direction==='center')v.x=anchor.x+(anchor.w-r.w)/2;
  if(direction==='right')v.x=anchor.x+anchor.w-r.w;
  if(direction==='top')v.y=anchor.y;
  if(direction==='middle')v.y=anchor.y+(anchor.h-r.h)/2;
  if(direction==='bottom')v.y=anchor.y+anchor.h-r.h;
  return rect(v.x,v.y,v.w,v.h);
}
function rollingRect(area,percent){
  return {...area,h:Math.round(area.h*percent/100)};
}
function initialLayerRect(c,id,g){
  const v=c.layers[id],u=g.u;
  if(Object.hasOwn(widgetTypes,v.kind)){
    const area=c.showGame?g.game:g.space;
    // A copy can switch back to following the game independently of the
    // original. Only a saved manual rectangle takes precedence.
    if(v.kind==='rolling')return rollingRect(area,v.options.rollArea);
    const sizes={title:[640,62],chat:[396,460],clock:[270,60],timer:[270,60],liveBadge:[138,50],nameTag:[318,62],
      gallery:[440,174],music:[850,150],lyrics:[680,360],cards:[492,498],
      game:[Math.min(640,450*gameAspect(c)),Math.min(450,640/gameAspect(c))]};
    const [width,height]=sizes[v.kind],w=Math.min(g.w,width*u),h=Math.min(g.h,height*u);
    const shift=((Number(id.split('-')[1])-2)%8)*36*u;
    return rect(area.x+(area.w-w)/2+shift,area.y+(area.h-h)/2+shift,w,h);
  }
  const area=c.showGame?g.game:g.space;
  if(v.kind==='border'&&id==='border-1')return {...area};
  let [w,h]=extraTypes[v.kind]?.size||({countdown:[470,130],songtitle:[640,92],text:[590,116],glass:[650,240],image:[430,380]})[v.kind];
  w*=u;h*=u;
  if(isPictureLayer(v.kind)){w=Math.min(w,h*v.aspect);h=w/v.aspect}
  const shift=((Number(id.split('-')[1])-1)%7)*36*u;
  const x=area.x+area.w*({image:.21,vinyl:.17,pomodoro:.47,ranking:.808}[v.kind]??.5);
  const y=area.y+area.h*({countdown:.28,text:.51,songtitle:.68,glass:.76,image:.51,vinyl:.42,pomodoro:.42,ranking:.42,spectrum:.825}[v.kind]??.5);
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
// Single and batch inspectors read the same automatic panel defaults.
function titleOverPicture(c,id){
  if(layerKind(c,id)!=='title')return false;
  const g=geometry(c),r=widgetRect(c,id,g);
  return !!r&&r.y+r.h>g.top.h+2*g.u;
}
export function widgetSurface(c,id){
  const s=c.widgetStyles?.[id]||{},k=layerKind(c,id);
  if(!['clock','timer','music','title','chat','gallery','nameTag','liveBadge',...captionKinds,'lyrics','glass','image'].includes(k))return s;
  const filled=k==='music'||k==='chat'||titleOverPicture(c,id);
  const alpha=s.alpha??(s.fill||filled?c.glass:k==='nameTag'?90:k==='gallery'||k==='liveBadge'?100:0);
  const border=s.border??(s.borderColor?2:alpha===0?0:k==='gallery'?4:filled||k==='nameTag'?2:0);
  const radius=filled||k==='gallery'||k==='nameTag'?15:0;
  return {alpha,border,radius,...s};
}
export function widgetBlur(c,id){
  const effect=c.widgetFX?.[id];
  if(Number.isFinite(effect?.blur))return effect.blur;
  const kind=layerKind(c,id);
  if(kind==='cards')return 21;
  if(kind==='nameTag')return 21;
  if(c.layers?.[id]?.kind==='glass')return c.layers[id].blur;
  if(['music','chat'].includes(kind)||titleOverPicture(c,id))return c.blur;
  return 0;
}
export function widgetOn(c,id){
  if(id==='game')return c.showGame!==false;
  if(!Object.hasOwn(widgetTypes,id))return !!c.layers&&Object.hasOwn(c.layers,id);
  if(id==='chat'){
    if(c.layout==='solo'&&!c.widgets?.[id])return false;
    return c.chat;
  }
  if(id==='gallery')return c.gallery&&c.galleryItems.length>0;
  if(id==='nameTag')return c.nameTag&&!!c.streamer;
  return !!c[widgetTypes[id].flag||id];
}
export function fitWidget(id,r,g,edge='',c={}){
  if(layerKind(c,id)==='game')return fitImage(r,g,gameAspect(c),edge);
  const extra=c.layers?.[id];
  if(extra?.kind==='vinyl')return fitImage(r,g,1,edge);
  if(isPictureLayer(extra?.kind)&&extra.lock)return fitImage(r,g,extra.aspect,edge);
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
export const imageLabels={cover:'默认专辑封面',preview:'透明画布示例图',frame:'直播边框底图',chat:'自由杂谈背景',away:'暂时离开背景',end:'直播结束背景',thumbGame:'游戏缩略图',thumbChat:'自由杂谈缩略图',thumbAway:'暂时离开缩略图',thumbEnd:'直播结束缩略图',chatIcon:'备用头像',logo:'控制台标志',wallpaper:'控制台壁纸'};
export function slideSize(c,g=geometry(c)){
  const custom=widgetRect(c,'gallery',g);
  if(custom)return {w:Math.round(custom.w-8*g.u),h:Math.round(custom.h-8*g.u)};
  const width=g.foot.w*(c.music?.255:1)-8*g.u;
  return {w:Math.max(1,Math.round(width)),h:Math.max(1,Math.round(136*g.u))};
}
export const audioId = /^[a-f0-9]{32}\.(?:mp3|wav|ogg|webm)$/;
export const mediaId = /^[a-f0-9]{32}\.(?:png|jpg|gif|webp)$/;
export const builtin = /^art:[0-3]$/;
export const clamp=(n,a,b)=>Math.max(a,Math.min(n,b));
export const safeText=(text,n=100)=>typeof text==='string'?text.replace(/[\x00-\x08\x0B-\x1F\x7F]/g,'').slice(0,n):'';
// Accept only exact tokens in the visible message. Relay payloads and saved
// snapshots may be untrusted. Never turn user-entered links into image URLs.
export function chatEmotes(value,text){
  if(!Array.isArray(value)||typeof text!=='string'||!text)return {};
  const tokens=new Map();
  for(const raw of value.slice(0,24)){
    const token=safeText(raw?.text,220).trim();
    if(!token||!text.includes(token)||tokens.size>=12)continue;
    const sticker=raw.sticker===true&&token===text;
    if(!sticker&&token.length>64)continue;
    const src=typeof raw.url==='string'&&raw.url.length<=512?raw.url.trim().split(/[?#]/,1)[0]:'';
    const match=src.match(/^(?:https?:)?\/\/(i[012]\.hdslb\.com\/bfs\/(?:garb|emote|live|liveopen|emoticon)\/(?:[a-zA-Z0-9_-]{1,64}\/){0,3}[a-zA-Z0-9_-]{1,160}\.(?:jpe?g|png|webp|gif|avif)(?:@[A-Za-z0-9_.!-]{1,100})?)$/i);
    if(tokens.has(token)&&!match)continue;
    tokens.set(token,{text:token,...(sticker?{sticker:true}:{}),...(match?{url:'https://'+match[1]}:{})});
  }
  return tokens.size?{emotes:[...tokens.values()]}:{};
}
// Keep the public display fields only, including when a relay submits its own JSON.
export function chatProfile(value){
  if(!value||typeof value!=='object')return {};
  const profile={};
  const face=typeof value.face==='string'&&value.face.length<=512?value.face.trim().split(/[?#]/,1)[0]:'';
  const match=face.match(/^(?:https?:)?\/\/(i[012]\.hdslb\.com\/bfs\/face\/[a-zA-Z0-9_-]{1,160}\.(?:jpe?g|png|webp|gif|avif)(?:@[A-Za-z0-9_.!-]{1,100})?)$/i);
  if(match&&!/\/noface\./i.test(face))profile.face='https://'+match[1];
  const label=(v,n)=>safeText(v,n).replace(/[\s\u202a-\u202e\u2066-\u2069]+/g,' ').trim();
  // Older web relays used the message image placeholder for unlabelled badge art.
  // Discard it only on identity fields. Real chat emotes use chatEmotes above.
  const badge=(v,n)=>label(v,n).replace(/^(?:\[表情\]\s*)+$/u,'');
  const medal=badge(value.medal,16),title=badge(value.title,12);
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
export const maxCustomCSS=8000;
export const maxWidgetCSS=2000;
// Strip dangerous constructs while keeping standard visual CSS working in Chromium 105+.
export function cleanCustomCSS(raw,limit=maxCustomCSS){
  if(typeof raw!=='string')return '';
  let css=raw.replace(/[\x00-\x08\x0B-\x1F\x7F]/g,'').replace(/\/\*[\s\S]*?\*\//g,'');
  css=css.replace(/<\s*\/?\s*style\b[^>]*>/gi,'');
  css=css.replace(/@(?:import|charset|namespace)\b[^;]*;?/gi,'');
  css=css.replace(/\b(?:expression|javascript|vbscript)\s*(?:\(|:)/gi,'');
  css=css.replace(/\b(?:behavior|-moz-binding)\s*:[^;}]*/gi,'');
  css=css.replace(/url\s*\(\s*(?!['"]?#[^'")]+['"]?\s*\))[^)]*\)/gi,'none');
  return css.slice(0,limit);
}
function prefixSelector(sel,scope){
  return sel.split(',').map(part=>{
    const s=part.trim();
    if(!s)return '';
    if(s.includes('&'))return s.replaceAll('&',scope);
    if(s===scope||s.startsWith(scope+' ')||s.startsWith(scope+':')||s.startsWith(scope+'.')||s.startsWith(scope+'['))return s;
    if(s.startsWith(':root')||s.startsWith('html')||s.startsWith('body'))return scope;
    return scope+' '+s;
  }).filter(Boolean).join(', ');
}
function ensureImportant(block){
  return block.split(';').map(part=>{
    const d=part.trim();
    if(!d||!d.includes(':')||/!important\s*$/i.test(d))return d;
    return d+' !important';
  }).filter(Boolean).join(';');
}
export function scopeCSS(raw,scope='.live-stage'){
  const clean=cleanCustomCSS(raw,maxCustomCSS).trim();
  if(!clean)return '';
  if(!clean.includes('{'))return `${scope}{${ensureImportant(clean)}}`;
  let out='',i=0;
  const n=clean.length;
  while(i<n){
    while(i<n&&/\s/.test(clean[i]))i++;
    if(i>=n)break;
    const brace=clean.indexOf('{',i);
    if(brace<0){
      const rest=clean.slice(i).trim();
      if(rest)out+=`${scope}{${ensureImportant(rest)}}`;
      break;
    }
    const header=clean.slice(i,brace).trim();
    let depth=1,j=brace+1;
    while(j<n&&depth>0){
      if(clean[j]==='{')depth++;
      else if(clean[j]==='}')depth--;
      j++;
    }
    const inner=clean.slice(brace+1,depth===0?j-1:j).trim();
    i=j;
    if(!header||!inner)continue;
    if(/^@(?:keyframes|-webkit-keyframes)\b/i.test(header)){
      out+=`${header}{${inner}}`;
    }else if(/^@(?:media|supports)\b/i.test(header)){
      const scoped=scopeCSS(inner,scope);
      if(scoped)out+=`${header}{${scoped}}`;
    }else if(header.startsWith('@')){
      continue;
    }else{
      const sel=prefixSelector(header,scope);
      if(sel)out+=`${sel}{${inner.includes('{')?scopeCSS(inner,scope):ensureImportant(inner)}}`;
    }
  }
  return out;
}
export function buildUserCSS(c,parts=null){
  const chunks=[];
  if(c?.customCSS){
    const css=scopeCSS(c.customCSS,'.live-stage');
    if(css)chunks.push(css);
  }
  for(const [id,raw] of Object.entries(c?.widgetCSS||{})){
    if(!raw||typeof raw!=='string')continue;
    if(parts&&!includesOutput(c,parts,id))continue;
    if(!/^[a-zA-Z0-9_-]{1,36}$/.test(id))continue;
    const css=scopeCSS(cleanCustomCSS(raw,maxWidgetCSS),`.live-stage [data-widget="${id}"]`);
    if(css)chunks.push(css);
  }
  return chunks.join('\n');
}
export const esc = s=>String(s??'').replace(/[&<>"']/g, x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const nums = {
  cardLimit:[1,16],cardGap:[0,36],cardHeight:[56,360],cardVolume:[0,100],cardMinPrice:[0,10000],cardMinGift:[1,10000],albumPeriod:[3,60],
  lyricsFade:[0,35],lyricsActiveScale:[100,145],lyricsDimOpacity:[10,90],chatMinMedal:[0,999],
  chatRowAlpha:[0,100],chatRowRadius:[0,120],chatRowGap:[0,48],chatRowPadY:[0,28],chatRowPadX:[0,40],chatRowBlur:[0,40],chatRowBorderW:[1,12],
  rollSpeed:[60,480],rollSize:[12,120],rollDensity:[1,10],rollArea:[10,100],rollAlpha:[15,100],rollStroke:[0,20],
  rollBgAlpha:[0,100],rollRadius:[0,120],rollBorder:[0,24],
  safeX:[0,95],safeY:[0,95],safeW:[5,100],safeH:[5,100],
  timerStart:[0,9999999999999],timerHeld:[0,999999999],
  customW:[320,7680],customH:[320,7680],gameW:[1,10000],gameH:[1,10000],gameRadius:[0,540],sideSize:[17,32],padding:[8,40],glass:[20,100],
  blur:[0,45],chatSize:[18,44],maxLines:[1,16],expire:[0,3600],offset:[-600,600],seconds:[2,240],
  breakMinutes:[0,90],breakUntil:[0,9999999999999],galleryEpoch:[0,9999999999999],galleryIndex:[0,23]
};
const choice = {language:['zh','en'],albumStyle:['square','vinyl'],cardAnchor:['tl','tr','bl','br'],chatOrder:['bottom','top'],chatRowStyle:['flat','bubble'],chatFaceShape:['circle','rounded','square'],lyricsMode:['both','main','sub'],scene:Object.keys(scenes),layout:['right','left','solo'],height:[720,1080,1440,2160],skin:Object.keys(skins),
  frameMode:['auto','default','none'],
  canvas:canvases,gameRatio:ratios,fit:['cover','contain']};
const legacyAlertKeys=['alerts','alertOptions','alertStyles','alertPlates','alertGap','alertLimit','alertAnchor','alertVolume',
  'cardStyle','cardDuration','cardMotion','cardInteractions','cardSource','cardGift','cardGuard','cardSc','cardFollow'];
const legacyAlertId=/^alerts(?:-[1-9]\d{0,3})?$/;
function cleanCardOptions(v){
  const out=structuredClone(initialCardOptions);
  if(!v||typeof v!=='object')return out;
  for(const [type,def] of Object.entries(out)){
    const item=v[type];if(!item||typeof item!=='object')continue;
    if(typeof item.on==='boolean')def.on=item.on;
    if(Number.isFinite(item.seconds))def.seconds=clamp(Math.round(item.seconds),0,120);
    if(['slide','pop','fade','none'].includes(item.motion))def.motion=item.motion;
    if(['off','light','bell','rise','custom'].includes(item.sound))def.sound=item.sound;
    if(typeof item.chimeFile==='string'&&audioId.test(item.chimeFile))def.chimeFile=item.chimeFile;
  }
  return out;
}
function cleanCardStyles(v){
  const out=structuredClone(initialCards);
  if(!v||typeof v!=='object')return out;
  for(const type of Object.keys(cardNames))if(v[type])out[type]=cleanCard(v[type]);
  return out;
}
function alertOptionsFromLegacy(raw){
  const out=cleanCardOptions(raw?.alertOptions);
  out.message.on=false;
  return out;
}
function cardOptionsFromLegacy(raw){
  const out=structuredClone(initialCardOptions);
  const seconds=Number.isFinite(raw?.cardDuration)?clamp(Math.round(raw.cardDuration),0,120):0;
  const motion=['slide','pop','fade','none'].includes(raw?.cardMotion)?raw.cardMotion:'slide';
  const mode=raw?.cardInteractions??'alerts';
  const flags={gift:'cardGift',guard:'cardGuard',sc:'cardSc',follow:'cardFollow'};
  for(const type of Object.keys(cardNames)){
    out[type].seconds=seconds;
    out[type].motion=motion;
    out[type].on=type==='message'?true:mode!=='off'&&(raw?.[flags[type]]!==false);
  }
  return out;
}
function cardStylesFromLegacy(raw,source){
  const out=structuredClone(initialCards);
  const msg=cleanCard(raw?.cardStyle);
  out.message=msg;
  const mode=raw?.cardInteractions??'alerts';
  for(const type of Object.keys(eventNames)){
    if(mode==='alerts'&&source?.alertStyles?.[type]){
      out[type]={...cleanCard(source.alertStyles[type]),picture:msg.picture,showName:msg.showName};
    }else out[type]=structuredClone(msg);
  }
  return out;
}
function alertsLayerOptions(raw,fromId){
  const options={
    cardOptions:alertOptionsFromLegacy(raw),
    cardStyles:cleanCardStyles({message:frostedCard,...(raw?.alertStyles||{})}),
    cardPlates:cleanPlates(raw?.alertPlates,mediaId),
    cardGap:Number.isFinite(raw?.alertGap)?clamp(Math.round(raw.alertGap),0,36):10,
    cardLimit:Number.isFinite(raw?.alertLimit)?clamp(Math.round(raw.alertLimit),1,16):3,
    cardAnchor:['tl','tr','bl','br'].includes(raw?.alertAnchor)?raw.alertAnchor:'tl',
    cardVolume:Number.isFinite(raw?.alertVolume)?clamp(Math.round(raw.alertVolume),0,100):25,
    fromAlerts:fromId
  };
  return options;
}
function hasLegacyCards(raw){
  if(!raw||typeof raw!=='object')return false;
  return 'cardStyle' in raw||'cardDuration' in raw||'cardMotion' in raw||'cardInteractions' in raw||'cardSource' in raw||
    'cardGift' in raw||'cardGuard' in raw||'cardSc' in raw||'cardFollow' in raw;
}
function migrateAlerts(out,raw){
  if(!raw||typeof raw!=='object')return;
  const rawLayers=raw.layers&&typeof raw.layers==='object'?raw.layers:{};
  const alertLayerIds=Object.keys(rawLayers).filter(id=>/^alerts-[1-9]\d{0,3}$/.test(id));
  const legacyCard=hasLegacyCards(raw)&&!raw.cardOptions&&!raw.cardStyles;
  const hasPrimaryAlerts=raw.alerts===true||Boolean(raw.alertOptions||raw.alertStyles||raw.widgets?.alerts||raw.widgetFX?.alerts||raw.widgetStyles?.alerts||raw.layerState?.alerts);
  if(!legacyCard&&!hasPrimaryAlerts&&!alertLayerIds.length)return;
  const alertSourceData=id=>{
    if(id&&id!=='alerts'&&rawLayers[id])return rawLayers[id].options||{};
    return raw;
  };
  const copyMeta=(from,to)=>{
    if(raw.widgets?.[from]){
      const r=raw.widgets[from];
      if([r.x,r.y,r.w,r.h].every(Number.isFinite)&&r.w>0&&r.h>0){
        out.widgets[to]={x:clamp(r.x,0,1),y:clamp(r.y,0,1),w:clamp(r.w,0,1),h:clamp(r.h,0,1),
          z:Number.isFinite(r.z)?clamp(Math.round(r.z),1,10000):10};
      }
    }
    if(raw.layerState?.[from]){
      const flags=cleanPose(raw.layerState[from],'cards');
      if(raw.layerState[from].hidden===true)flags.hidden=true;
      if(raw.layerState[from].locked===true)flags.locked=true;
      const name=safeText(raw.layerState[from].name,28).trim();
      if(name)flags.name=name;
      if(Object.keys(flags).length)out.layerState[to]=flags;
    }
    if(raw.widgetFX?.[from]){
      const fx=cleanFX(raw.widgetFX[from],'cards');
      if(Object.keys(fx).length)out.widgetFX[to]=fx;
    }
    if(raw.widgetStyles?.[from]){
      const st=cleanWidgetStyle(raw.widgetStyles[from]);
      if(Object.keys(st).length)out.widgetStyles[to]=st;
    }
  };
  // Bake legacy primary cards fields before promoting alerts.
  if(legacyCard){
    const src=alertSourceData(raw.cardSource);
    out.cardOptions=cardOptionsFromLegacy(raw);
    out.cardStyles=cardStylesFromLegacy(raw,src);
    if((raw.cardInteractions??'alerts')==='alerts'){
      if(out.cardPlates.mode!=='image'&&src?.alertPlates?.mode==='image')out.cardPlates=cleanPlates(src.alertPlates,mediaId);
      const srcFx=raw.widgetFX?.[raw.cardSource||'alerts'];
      if(!out.widgetFX.cards&&srcFx){
        const fx=cleanFX(srcFx,'cards');if(Object.keys(fx).length)out.widgetFX.cards=fx;
      }
    }
  }
  // Bake legacy numbered cards-* layers.
  for(const [id,layer] of Object.entries(rawLayers)){
    if(layer?.kind!=='cards'||!layer.options)continue;
    if(!out.layers[id]||!hasLegacyCards(layer.options)||layer.options.cardOptions||layer.options.cardStyles)continue;
    const src=alertSourceData(layer.options.cardSource);
    const opts=out.layers[id].options;
    opts.cardOptions=cardOptionsFromLegacy(layer.options);
    opts.cardStyles=cardStylesFromLegacy(layer.options,src);
    if((layer.options.cardInteractions??'alerts')==='alerts'){
      if(opts.cardPlates?.mode!=='image'&&src?.alertPlates?.mode==='image')opts.cardPlates=cleanPlates(src.alertPlates,mediaId);
      const srcFx=raw.widgetFX?.[layer.options.cardSource||'alerts'];
      if(!out.widgetFX[id]&&srcFx){
        const fx=cleanFX(srcFx,'cards');if(Object.keys(fx).length)out.widgetFX[id]=fx;
      }
    }
  }
  // Promote legacy primary alerts and numbered alerts-* layers.
  const moved=new Map();
  const nextCardsId=()=>{let n=2;while(out.layers['cards-'+n])n++;return 'cards-'+n};
  if(hasPrimaryAlerts){
    const activeAlerts=raw.alerts===true;
    const promoteToPrimary=!out.cards&&!legacyCard&&!raw.widgets?.cards;
    if(promoteToPrimary){
      if(activeAlerts||raw.widgets?.alerts||raw.layerOrder?.includes('alerts')){
        out.cards=activeAlerts;
        Object.assign(out,alertsLayerOptions(raw,'alerts'));
        copyMeta('alerts','cards');
        moved.set('alerts','cards');
      }
    }else if(activeAlerts||raw.widgets?.alerts||raw.layerOrder?.includes('alerts')){
      const id=nextCardsId();
      out.layers[id]={kind:'cards',options:alertsLayerOptions(raw,'alerts')};
      copyMeta('alerts',id);
      moved.set('alerts',id);
    }
  }
  for(const oldId of alertLayerIds){
    if(Object.keys(out.layers).length>=maxLayers)break;
    const id=nextCardsId();
    out.layers[id]={kind:'cards',options:alertsLayerOptions(rawLayers[oldId]?.options||{},oldId)};
    copyMeta(oldId,id);
    moved.set(oldId,id);
  }
  if(!moved.size)return;
  const remap=id=>moved.get(id)||id;
  if(Array.isArray(raw.layerOrder)){
    const valid=new Set([...Object.keys(widgetTypes),...Object.keys(out.layers)]);
    out.layerOrder=[...new Set(raw.layerOrder.map(remap).filter(id=>valid.has(id)))].slice(0,64);
  }
  if(Array.isArray(raw.groups)){
    out.groups=cleanGroups(raw.groups.map(g=>g&&Array.isArray(g.items)?{...g,items:g.items.map(remap)}:g),out);
  }
}
// Older layouts allowed numbered copies of the transparent window. Keep
// the original when visible. Otherwise promote the top visible copy, along
// with its box, appearance, layer order and group membership.
function singleCanvas(out,raw){
  // Pre-canvas waiting scenes had no primary opening, even when the dormant
  // showGame flag was left on. Only an old numbered window could cut a hole.
  if(out.scene!=='game'&&raw?.gameBorder==null&&raw?.gameRadius==null)out.showGame=false;
  const copies=Object.keys(out.layers).filter(id=>out.layers[id].kind==='game');
  if(!copies.length)return;
  const order=layerStack(out,true).filter(id=>copies.includes(id));
  const visible=order.find(id=>!isHidden(out,id));
  const keep=out.showGame?(isHidden(out,'game')&&visible):(visible||order[0]);
  if(keep){
    const g=geometry(out);
    const saved=out.widgets[keep];
    if(!raw?.gameRatio&&saved){
      out.gameW=clamp(Math.round(saved.w*g.w),1,10000);
      out.gameH=clamp(Math.round(saved.h*g.h),1,10000);
      out.gameRatio='custom';
    }
    if(!saved)out.widgets[keep]=widgetValue(widgetRect(out,keep,g),g,layerDepth(out,keep));
    out.showGame=true;
  }
  const ids=list=>list.filter(id=>id===keep||!(copies.includes(id)||keep&&id==='game')).map(id=>id===keep?'game':id);
  for(const map of [out.widgets,out.layerState,out.widgetStyles,out.widgetFX,out.widgetCSS]){
    if(keep){
      if(map[keep])map.game=map[keep];
      else delete map.game;
    }
    for(const id of copies)delete map[id];
  }
  for(const id of copies)delete out.layers[id];
  out.layerOrder=ids(out.layerOrder);
  out.groups=cleanGroups(out.groups.map(g=>({...g,items:ids(g.items)})),out);
}
const legacyTimerOptions=old=>({
  timerIcon:old.clockIcon,timerFace:old.clockFace,timerStart:old.timerStart,timerHeld:old.timerHeld,timerFromClock:true
});
// Before the split a running stopwatch occupied the clock slot. Re-key the
// layer and its references together, including hidden copies in saved scenes.
function splitTimers(out,raw){
  const moved=new Map();
  if(raw?.clockMode==='elapsed'&&!out.timer){
    Object.assign(out,legacyTimerOptions(out),{timer:out.clock,clock:false,
      clockIcon:defaults.clockIcon,clockFace:{...defaults.clockFace}});
    moved.set('clock','timer');
  }
  const layers=Object.keys(out.layers);
  for(const id of layers){
    const layer=out.layers[id];
    if(layer.kind!=='clock')continue;
    const options=raw?.layers?.[id]?.options;
    if(options?.clockMode!=='elapsed')continue;
    let key=id.replace('clock-','timer-'),n=2;
    while(Object.hasOwn(out.layers,key))key='timer-'+n++;
    out.layers[key]={kind:'timer',options:cleanOptions('timer',legacyTimerOptions(options))};
    moved.set(id,key);
  }
  if(!moved.size)return;
  for(const [from,to] of moved){
    for(const map of [out.widgets,out.layerState,out.widgetStyles,out.widgetFX,out.widgetCSS]){
      if(map[from])map[to]=map[from];
      delete map[from];
    }
  }
  const remap=id=>moved.get(id)||id;
  // Without an explicit layerOrder, equal depths use insertion order.
  out.layers=Object.fromEntries(layers.map(remap).map(id=>[id,out.layers[id]]));
  out.layerOrder=[...new Set(out.layerOrder.map(remap))];
  for(const group of out.groups)group.items=group.items.map(remap);
}
// Legacy projects used the first list as a master privacy switch. Preserve
// any hidden identity fields once, then let each layer own its choices.
function migrateViewerInfo(out,source){
  const names=source.showUser!==false,faces=names&&source.showFaces!==false;
  const medals=names&&source.showMedals!==false,titles=names&&source.showTitles!==false;
  const apply=(kind,v)=>{
    if(kind==='chat'&&!v.showUser)v.showFaces=v.showMedals=v.showTitles=false;
    if(kind==='rolling'){
      if(!names)v.rollNames=false;
      if(!faces)v.rollFaces=false;
      if(!medals)v.rollMedals=false;
      if(!titles)v.rollTitles=false;
    }
    const styles=kind==='cards'?Object.values(v.cardStyles||{}):[];
    for(const style of styles){
      if(!names)style.showName=false;
      if(!faces&&style.picture==='auto')style.picture='icon';
      if(!medals)style.showMedals=false;
      if(!titles)style.showTitles=false;
    }
  };
  for(const k of ['chat','cards','rolling'])apply(k,out);
  for(const [id,v] of Object.entries(out.layers))if(v.options){
    apply(v.kind,v.options);
    if(v.kind==='chat')for(const key of ['imageSlots','imageCrops']){
      if(!source.layers?.[id]?.options?.[key])v.options[key]=fieldsOf(out[key],['chatIcon']);
    }
  }
}
function normalizeFields(c={},keys=null) {
  const out=structuredClone(keys?fieldsOf(defaults,keys):defaults);
  for(const k of Object.keys(out)){
    const v=c?.[k];
    if(v===undefined||v===null) continue;
    if(k==='clockFace'||k==='timerFace'){
      for(const field of ['gradient','blink'])if(typeof v[field]==='boolean')out[k][field]=v[field];
      for(const field of ['glow','end','start'])if(typeof v[field]==='string'&&/^#[a-f0-9]{6}$/i.test(v[field]))out[k][field]=v[field];
      for(const [field,max] of [['angle',360],['power',100],['blur',48]])if(Number.isFinite(v[field]))out[k][field]=clamp(Math.round(v[field]),0,max);
    }else if(k==='cardPlates')out[k]=cleanPlates(v,mediaId);
    else if(k==='rollPlates'){
      const p=cleanPlates(v,mediaId);
      out[k]={...p,mode:['none','simple','image'].includes(v?.mode)?v.mode:'none'};
    }else if(k==='rollBg'||k==='rollBorderColor'||k==='chatRowBorderColor'){
      if(typeof v==='string'&&(!v||/^#[\da-f]{6}$/i.test(v)))out[k]=v;
    }
    else if(k==='cardOptions')out[k]=cleanCardOptions(v);
    else if(k==='cardStyles'){
      out[k]=cleanCardStyles(v);
      const legacy=c?.cardPlates?.mode==='image'?cleanPlates(c.cardPlates,mediaId):null;
      if(legacy?.items.length){
        for(const type of Object.keys(out[k])){
          if(!v?.[type]?.plates)out[k][type].plates=structuredClone(legacy);
        }
      }
    }
    else if(k==='fromAlerts'){
      if(typeof v==='string'&&legacyAlertId.test(v))out[k]=v;
    }else if(k==='lyricsStyle'){
      out.lyricsStyle=cleanLyricsStyle(v);
    }else if(k==='widgetFX'){
      for(const id of [...Object.keys(widgetTypes),...Object.keys(out.layers)]){
        const effect=cleanFX(v[id],layerKind(out,id));
        if(Object.keys(effect).length)out.widgetFX[id]=effect;
      }
    }else if(k==='widgetStyles'){
      for(const id of [...Object.keys(widgetTypes),...Object.keys(out.layers)]){
        const style=cleanWidgetStyle(v[id]);
        if(Object.keys(style).length)out.widgetStyles[id]=style;
      }
    }else if(k==='customCSS'){
      out.customCSS=cleanCustomCSS(v,maxCustomCSS);
    }else if(k==='widgetCSS'){
      if(v&&typeof v==='object'){
        for(const id of [...Object.keys(widgetTypes),...Object.keys(out.layers)]){
          const css=cleanCustomCSS(v[id],maxWidgetCSS).trim();
          if(css)out.widgetCSS[id]=css;
        }
      }
    }else if(k==='layers'){
      for(const [id,item] of Object.entries(v).slice(0,maxLayers)){
        const layer=cleanLayer(id,item);
        if(layer)out.layers[id]=layer;
      }
    }else if(k==='layoutGuides')out[k]=cleanGuides(v);
    else if(k==='layerState'){
      for(const id of [...Object.keys(widgetTypes),...Object.keys(out.layers)]){
        const flags=cleanPose(v[id],layerKind(out,id));
        if(v[id]?.hidden===true)flags.hidden=true;
        if(v[id]?.locked===true)flags.locked=true;
        const name=safeText(v[id]?.name,28).trim();
        if(name)flags.name=name;
        if(Object.keys(flags).length)out.layerState[id]=flags;
      }
    }else if(k==='groups'){
      out.groups=cleanGroups(v,out);
    }else if(k==='groupPresets'){
      let remaining=96;
      if(Array.isArray(v))for(const candidate of v.slice(0,20)){
        if(!candidate?.items?.length||candidate.items.length>remaining)continue;
        const p=cleanGroupLook(candidate);if(!p)continue;
        remaining-=p.items.length;out.groupPresets.push(p);
      }
    }else if(k==='appearancePresets'){
      if(Array.isArray(v))out.appearancePresets=v.slice(0,maxLooks).map(cleanLook).filter(Boolean);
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
      const scale=k==='offset'?10:k==='timerHeld'?1000:1;
      if(Number.isFinite(Number(v)))out[k]=clamp(Math.round(v*scale)/scale,...nums[k]);
    }else if(k==='accent'||k==='badgeDotColor'||k==='chatRowBg'){
      if(typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v))out[k]=v;
    }else if(k==='customBg'){
      if(typeof v==='string'&&mediaId.test(v))out[k]=v;
    }else if(k==='chatHeading'||k==='chatSubtitle'||k==='badgeText'||k==='giftVerb'||k==='guardVerb'||k==='followText'){
      const limits={chatHeading:40,chatSubtitle:20,badgeText:20,giftVerb:16,guardVerb:16,followText:32};
      if(typeof v==='string')out[k]=[...safeText(v,96).replace(/[\r\n\t]+/g,' ')].slice(0,limits[k]).join('');
    }else if(typeof out[k]==='boolean'){
      if(typeof v==='boolean')out[k]=v;
    }else out[k]=safeText(v,k==='blocked'?600:k==='streamer'?32:80);
  }
  if(keys&&keys.includes('galleryItems')){
    for(const id of Object.keys(out.imageCrops))if(!out.galleryItems.includes(id))delete out.imageCrops[id];
    if(!out.galleryItems.length)out.galleryItems=[...defaults.galleryItems];
  }
  if(keys&&keys.includes('streamer')&&!out.streamer.trim())out.streamer='主播';
  if(keys&&keys.includes('safeX')){
    out.safeW=Math.min(out.safeW,100-out.safeX);
    out.safeH=Math.min(out.safeH,100-out.safeY);
  }
  if(keys)return out;
  splitTimers(out,c);
  singleCanvas(out,c);
  migrateAlerts(out,c);
  if(c&&c.chatHeader===undefined)migrateViewerInfo(out,c);
  for(const id of Object.keys(out.imageCrops))if(!Object.hasOwn(imageLabels,id)&&!out.galleryItems.includes(id))delete out.imageCrops[id];
  out.customW=clamp(out.customW,Math.ceil(out.customH/3),out.customH*3);
  out.safeW=Math.min(out.safeW,100-out.safeX);
  out.safeH=Math.min(out.safeH,100-out.safeY);
  return out;
}
// Keep the current scene flat for existing renderers. Only the three inactive
// layouts are stored here. A pre-3.13 file seeds all four from the original.
export const widgetSchema=Object.freeze({
  widgets:Object.freeze(Object.keys(widgetTypes)),
  layers:Object.freeze(Object.keys(layerTypes)),
  instanceKeys:Object.freeze(Object.fromEntries(Object.entries(instanceKeys).map(([k,v])=>[k,Object.freeze([...v])])))
});
const layoutKeys=[
  'layoutGuides',...instanceKeys.clock,'timer',...instanceKeys.timer,'albumStyle','albumPeriod','cards',...instanceKeys.cards,
  'layout','padding','sideSize','showGame',...instanceKeys.game,'showTitle','titleIcon','nameTag','nameDecor','liveBadge',...instanceKeys.liveBadge,'clock',
  'chat',...instanceKeys.chat,
  'music','album','lyric','musicArtist','musicWave','musicProgress','musicHideIdle',
  'lyrics','lyricsStyle','lyricsMode','lyricsHideIdle','lyricsFade','lyricsActiveScale','lyricsDimOpacity',
  'gallery','layers','layerState','groups','widgets','layerOrder','rolling','rollSize','rollDensity','rollArea',
  'rollAlpha','rollSpeed','rollStroke','rollColor','rollNames','rollFaces','rollTitles','rollMedals','rollGifts',
  'rollPlates','rollBg','rollBgAlpha','rollRadius','rollBorder','rollBorderColor',
  'rollSafe','safeX','safeY','safeW','safeH','widgetFX','widgetStyles','customCSS','widgetCSS'
];
export function takeLayout(c){return Object.fromEntries(layoutKeys.map(k=>[k,c[k]]))}
// The on-air scene stays flat. Each other entry holds one normalized snapshot,
// never a second project, moderation rules or another scene library.
export const maxCustomScenes=24;
// The scene book identifies editable copies. Its "chat" entry uses the normal
// component renderer, independent of the legacy scene: "chat" waiting screen.
export const sceneTemplates={game:'游戏',sing:'唱歌',chat:'聊天'};
const templateIds=Object.keys(sceneTemplates);
const customKey=/^scene-[1-9]\d{0,3}$/;
const sceneKeys=Object.keys(defaults).filter(k=>!['blocked','appearancePresets','groupPresets','language'].includes(k));
export function sceneSnapshot(value){
  const snapshot=fieldsOf(normalizeFields(fieldsOf(value,[...sceneKeys,'clockMode',...legacyAlertKeys])),sceneKeys);
  // The editor wallpaper, logo and preview thumbnails are private to the project.
  for(const key of ['logo','wallpaper','thumbGame','thumbChat','thumbAway','thumbEnd']){
    delete snapshot.imageSlots[key];delete snapshot.imageCrops[key];
  }
  return snapshot;
}
export function sceneKey(c){return c?.currentScene||c?.scene||'game'}
export function sceneName(c){return c.sceneBook?.find(e=>e.id===c.currentScene)?.name||scenes[c.scene].name}
function readSceneBook(out,c){
  const book=[],seen=new Set(),custom=[];
  for(const e of c.sceneBook.slice(0,maxCustomScenes+templateIds.length)){
    if(typeof e?.id!=='string'||seen.has(e.id)||(!customKey.test(e.id)&&!Object.hasOwn(sceneTemplates,e.id)))continue;
    const name=sceneTemplates[e.id]||safeText(e.name,32).trim();
    if(!name||e.id!==c.currentScene&&(!e.config||typeof e.config!=='object'))continue;
    if(customKey.test(e.id)&&custom.length>=maxCustomScenes)continue;
    const entry={id:e.id,name};
    if(e.id!==c.currentScene)entry.config=sceneSnapshot(e.config);
    (customKey.test(e.id)?custom:book).push(entry);seen.add(e.id);
  }
  if(!seen.has(c.currentScene)||!seen.has('game')||!seen.has('sing'))return;
  out.currentScene=c.currentScene;
  out.sceneBookVersion=2;
  out.sceneBook=[...book.sort((a,b)=>templateIds.indexOf(a.id)-templateIds.indexOf(b.id)),...custom];
}
export function normalize(c={}){
  const out=normalizeFields(c),saved=c?.sceneLayouts;
  out.sceneLayouts={};
  if(Array.isArray(c?.sceneBook))readSceneBook(out,c);
  for(const name of Object.keys(scenes)){
    if(out.sceneBook&&!Object.hasOwn(saved||{},name))continue;
    if(!out.sceneBook&&name===out.scene)continue;
    const value=saved?.[name];
    // Legacy sceneLayouts stored the clock mode per scene, but shared one
    // running timer across them. Prefer a newer scene's own timestamps.
    const elapsed=value?.clockMode==='elapsed'?fieldsOf(out,['timerStart','timerHeld']):{};
    out.sceneLayouts[name]=value&&typeof value==='object'?
      takeLayout(normalizeFields({...fieldsOf(out,['gameRatio','gameW','gameH']),...elapsed,...fieldsOf(value,[...layoutKeys,...legacyAlertKeys]),clockMode:value.clockMode,scene:name})):
      structuredClone({...takeLayout(out),showGame:name==='game'&&out.showGame});
  }
  return out;
}
export function applySettings(c,patch={}){
  const target=patch.scene;
  if(!c.sceneBook&&target!==c.scene&&Object.hasOwn(scenes,target)&&!Object.hasOwn(patch,'sceneLayouts')){
    const stored={...c.sceneLayouts,[c.scene]:takeLayout(c)};
    return normalize({...c,...stored[target],...patch,sceneLayouts:stored});
  }
  // Old saved orders may end with the game frame. A newly added effect
  // must start above it, while re-enabling a manually sorted one keeps its place.
  if(!patch.layerOrder){
    const fresh=['rolling','lyrics','cards','timer'].filter(id=>patch[id]===true&&!c[id]&&!c.layerOrder?.includes(id));
    if(fresh.length)patch={...patch,layerOrder:[...fresh,...(c.layerOrder||[])]};
  }
  return normalize({...c,...patch});
}
export function copyLayout(c,source){
  if(!Object.hasOwn(scenes,source)||!c.sceneLayouts?.[source])throw Error('请选择另一个场景');
  return structuredClone(c.sceneLayouts[source]);
}
// Membership is scene-local. A layer can belong to one group. Saved groups
// carry normalized copies, so restoring one never references another scene.
function cleanGroups(value,c){
  const groups=[],used=new Set(),names=new Set();
  if(!Array.isArray(value))return groups;
  for(const g of value.slice(0,32)){
    if(typeof g?.id!=='string'||!/^set-[1-9]\d{0,3}$/.test(g.id)||names.has(g.id)||!Array.isArray(g.items))continue;
    const items=[...new Set(g.items.slice(0,64))].filter(id=>typeof id==='string'&&!used.has(id)&&
      (Object.hasOwn(widgetTypes,id)||Object.hasOwn(c.layers,id)));
    if(!g.folder&&items.length<2)continue;
    items.forEach(id=>used.add(id));names.add(g.id);
    groups.push({id:g.id,name:safeText(g.name,28).trim()||(g.folder?'文件夹':'图层组'),items,...(g.folder?{folder:true}:{})});
  }
  return groups;
}
function cleanGroupLook(p){
  const name=safeText(p?.name,28).trim();
  if(!name||!Array.isArray(p.items)||p.items.length<2||p.items.length>maxLayers)return;
  const items=[];
  for(const [index,entry] of p.items.entries()){
    const elapsed=entry?.data?.kind==='clock'&&entry.data.options?.clockMode==='elapsed';
    const fromAlert=entry?.data?.kind==='alerts';
    const kind=elapsed?'timer':fromAlert?'cards':entry?.data?.kind,box=entry?.box;
    if(kind==='avatar')continue;
    if(kind==='game'&&items.some(item=>item.data.kind==='game'))continue;
    if(typeof kind!=='string'||(!Object.hasOwn(widgetTypes,kind)&&!Object.hasOwn(layerTypes,kind)))return;
    let rawData=elapsed?{options:legacyTimerOptions(entry.data.options)}:entry.data;
    if(fromAlert){
      rawData={kind:'cards',options:alertsLayerOptions(entry.data.options||{},'alerts')};
    }else if(kind==='cards'&&hasLegacyCards(entry.data?.options)&&!entry.data.options.cardOptions&&!entry.data.options.cardStyles){
      const linked=Number.isInteger(entry.cardSourceIndex)&&p.items[entry.cardSourceIndex]?.data?.kind==='alerts'?p.items[entry.cardSourceIndex].data.options:null;
      const opts={
        cardOptions:cardOptionsFromLegacy(entry.data.options),
        cardStyles:cardStylesFromLegacy(entry.data.options,linked),
        cardPlates:(entry.data.options.cardPlates?.mode==='image'?entry.data.options.cardPlates:linked?.alertPlates?.mode==='image'?linked.alertPlates:entry.data.options.cardPlates),
        cardGap:entry.data.options.cardGap,cardLimit:entry.data.options.cardLimit,cardAnchor:entry.data.options.cardAnchor,cardVolume:linked?.alertVolume??25
      };
      rawData={kind:'cards',options:opts};
    }
    const data=cleanLayer(kind+'-2',rawData);
    if(!data||!box||![box.x,box.y,box.w,box.h].every(Number.isFinite)||box.w<=0||box.h<=0)return;
    // Timers, live audio and clip playback never resume at stale timestamps.
    if(kind==='timer')Object.assign(data.options,{timerStart:0,timerHeld:0,timerFromClock:false});
    if(kind==='countdown')Object.assign(data,{remaining:data.duration*1000,deadline:0});
    if(kind==='pomodoro')Object.assign(data,{started:0,elapsed:0,earned:0,savedDay:0});
    if(isClip(kind))Object.assign(data,{epoch:0,offset:0});
    const area={x:clamp(box.x,0,1),y:clamp(box.y,0,1),w:clamp(box.w,0,1),h:clamp(box.h,0,1)};
    items.push({data,box:area,...cleanPose(entry,kind),name:safeText(entry.name,28).trim(),style:cleanWidgetStyle(entry.style),
      fx:cleanFX(entry.fx,kind),hidden:entry.hidden===true,locked:entry.locked===true});
  }
  if(items.length<2)return;
  return {name,items};
}
export function createFolder(c,name){
  let n=1;while(c.groups.some(g=>g.id==='set-'+n))n++;
  return {groups:[...c.groups,{id:'set-'+n,name:safeText(name,28).trim()||'文件夹 '+n,items:[],folder:true}]};
}
function packGroupOrder(c,items){
  const full=layerStack(c,true),set=new Set(items);
  const first=full.findIndex(id=>set.has(id));
  if(first<0||items.length<2)return {};
  const ordered=full.filter(id=>set.has(id));
  const next=full.filter(id=>!set.has(id));
  const insertAt=full.slice(0,first).filter(id=>!set.has(id)).length;
  next.splice(insertAt,0,...ordered);
  return reorderPatch(c,next);
}
export function combineGroup(c,ids,name){
  const items=layerStack(c).filter(id=>ids.includes(id));
  if(items.length<2)throw Error('请至少选择两个图层。');
  const groups=c.groups.map(g=>({...g,items:g.items.filter(id=>!items.includes(id))})).filter(g=>g.folder||g.items.length>1);
  let n=1;while(c.groups.some(g=>g.id==='set-'+n))n++;
  groups.push({id:'set-'+n,name:safeText(name,28).trim()||'组合 '+n,items,folder:true});
  return {groups,...packGroupOrder(c,items)};
}
export function addToFolder(c,folderId,ids){
  const folder=c.groups.find(g=>g.id===folderId);
  if(!folder)return {};
  const valid=ids.filter(id=>Object.hasOwn(widgetTypes,id)||Object.hasOwn(c.layers,id));
  if(!valid.length)return {};
  const groups=c.groups.map(g=>{
    if(g.id===folderId)return {...g,folder:true,items:[...new Set([...g.items,...valid])]};
    return {...g,items:g.items.filter(id=>!valid.includes(id))};
  }).filter(g=>g.id===folderId||g.folder||g.items.length>1);
  const members=groups.find(g=>g.id===folderId).items;
  return {groups,...packGroupOrder(c,members)};
}
export function removeFromFolder(c,ids){
  const remove=new Set(Array.isArray(ids)?ids:[ids]);
  if(!remove.size)return {};
  let changed=false;
  const groups=c.groups.map(g=>{
    if(!g.folder||!g.items.some(id=>remove.has(id)))return g;
    changed=true;
    return {...g,items:g.items.filter(id=>!remove.has(id))};
  });
  return changed?{groups}:{};
}
function componentData(c,id){
  if(c.layers[id])return structuredClone(c.layers[id]);
  const options=fieldsOf(c,instanceKeys[id]);
  if(id==='title')options.title=titleOf(c);
  return {kind:id,options:structuredClone(options)};
}
export function saveGroup(c,ids,name,boxes){
  const g=geometry(c),members=layerStack(c).filter(id=>ids.includes(id));
  const items=members.map(id=>{
    const r=boxes?.[id]||widgetRect(c,id,g)||(['game','chat'].includes(id)?g[id]:
      ['rolling','lyrics','cards'].includes(id)?liveRect(c,id,g):null);
    if(!r?.w||!r.h)throw Error('请先显示选中图层，再保存组合。');
    const data=componentData(c,id);
    return {data,box:widgetValue(r,g),...cleanPose(c.layerState[id],layerKind(c,id)),name:c.layerState[id]?.name,
      style:c.widgetStyles[id],fx:c.widgetFX[id],hidden:isHidden(c,id),locked:isLocked(c,id)};
  });
  if(items.length<2||items.length>maxLayers)throw Error('请选中 2 至 48 个图层。');
  const preset=cleanGroupLook({name,items});
  if(!preset)throw Error('请填写组合预设名称。');
  if(c.groupPresets.some(p=>p.name===preset.name))throw Error('已有同名组合预设。');
  if(c.groupPresets.length>=20||c.groupPresets.reduce((n,p)=>n+p.items.length,items.length)>96)
    throw Error('组合预设已满，请先删除不需要的预设。');
  return {groupPresets:[...c.groupPresets,preset]};
}
export function addGroup(c,index,now){
  const preset=c.groupPresets[index];
  if(!preset)throw Error('组合预设不存在。');
  const canvas=preset.items.some(item=>item.data.kind==='game');
  if(canvas&&widgetOn(c,'game'))throw Error('请先移除当前的透明画布，再添加含透明画布的组合。');
  if(Object.keys(c.layers).length+preset.items.length-Number(canvas)>maxLayers)throw Error('此场景可添加的图层数量不足。');
  const view={...c},ids=[];
  for(const key of ['layerState','widgetStyles','widgetFX'])view[key]={...c[key]};
  for(const entry of [...preset.items].reverse()){
    const data=structuredClone(entry.data);
    if(isClip(data.kind))data.epoch=now;
    const {id,patch}=createLayer(view,data.kind,data);
    Object.assign(view,patch);ids.unshift(id);
    view.widgets[id]={...entry.box,z:layerDepth(view,id)};
    view.layerState[id]={...cleanPose(entry,entry.data.kind),name:entry.name,locked:entry.locked,hidden:entry.hidden};
    view.widgetStyles[id]=entry.style;view.widgetFX[id]=entry.fx;
  }
  const groups=combineGroup(view,ids,preset.name).groups;
  const keys=['layers','widgets','layerOrder','layerState','widgetStyles','widgetFX'];
  if(canvas)keys.push('showGame',...instanceKeys.game);
  return {ids,patch:{...fieldsOf(view,keys),groups}};
}
export function batchPlacement(c,ids,boxes,edge,anchor,g=geometry(c)){
  const widgets={...c.widgets};
  for(const id of ids){
    if(!boxes[id]||isLocked(c,id)||isHidden(c,id))continue;
    const r=alignedRect(boxes[id],anchor,edge);
    widgets[id]=widgetValue(fitWidget(id,r,g,'',c),g,layerDepth(c,id));
  }
  return {widgets};
}
export function translateBoxes(boxes,g,dx,dy){
  const entries=Object.entries(boxes);
  if(!entries.length)return {};
  const x=clamp(Math.round(dx),Math.max(...entries.map(([,r])=>-r.x)),Math.min(...entries.map(([,r])=>g.w-r.x-r.w)));
  const y=clamp(Math.round(dy),Math.max(...entries.map(([,r])=>-r.y)),Math.min(...entries.map(([,r])=>g.h-r.y-r.h)));
  return Object.fromEntries(entries.map(([id,r])=>[id,{...r,x:r.x+x,y:r.y+y}]));
}
// Family links include later copies. A custom link with an explicit id still targets only that copy.
export const outputFamilies=['countdown','songtitle'];
export function includesOutput(c,parts,id){
  // "foreground" is a live scene selection, so newly added widgets don't
  // require a new browser source. Keep the normal hidden-layer check in Stage.
  if(!parts||parts.includes(id)||(parts.length===1&&parts[0]==='foreground'))return true;
  // Keep explicit pre-split source URLs alive until the clock slot is reused.
  if(layerKind(c,id)==='timer'&&(c.layers?.[id]?.options||c).timerFromClock){
    const old=id.replace(/^timer/,'clock');
    if(parts.includes(old)&&!widgetOn(c,old))return true;
  }
  // Keep legacy alerts browser source URLs alive on migrated interactive cards.
  if(layerKind(c,id)==='cards'){
    const old=(c.layers?.[id]?.options||c).fromAlerts;
    if(old&&parts.includes(old)&&!widgetOn(c,old))return true;
  }
  const kind=c.layers?.[id]?.kind;
  return outputFamilies.includes(kind)&&parts.includes(kind);
}
// null selects a full output. An invalid explicit selection must stay blank.
export function outputParts(value){
  if(value==null)return null;
  const list=Array.isArray(value)?value:String(value).slice(0,1400).split(',');
  if(list.length===1&&list[0]==='foreground')return ['foreground'];
  return [...new Set(list.filter(id=>typeof id==='string'&&(outputFamilies.includes(id)||Object.hasOwn(widgetTypes,id)||extraKey.test(id)||legacyAlertId.test(id))).map(id=>id.startsWith('game-')?'game':id))].slice(0,64);
}
export function outputLink(base,parts){
  const ids=outputParts(parts);
  if(ids===null)return base;
  if(!ids.length)throw Error('请先选择至少一个要输出的组件');
  const url=new URL(base);url.searchParams.set('parts',ids.join(','));return url.href;
}
export function liveRect(c,id,g){
  const saved=widgetRect(c,id,g);
  if(saved)return saved;
  const area=c.showGame?g.game:g.space;
  if(id==='rolling')return fitWidget(id,rollingRect(area,c.rollArea),g,'',c);
  // Place cards and lyrics cleanly inside the game area without overlapping.
  const both=c.lyrics&&c.cards&&!isHidden(c,'cards')&&!isHidden(c,'lyrics');
  const inset=Math.min(32*g.u,area.w*.04,area.h*.06),gap=18*g.u;
  const available=Math.max(0,area.w-2*inset-gap),split=both&&!c.widgets?.lyrics&&!c.widgets?.cards;
  const occupied=c.rolling&&!isHidden(c,'rolling')&&!c.widgets?.rolling?
    Math.min(area.h*c.rollArea/100,c.rollDensity*Math.ceil(c.rollSize*g.u*1.38)):0;
  const lower=area.y+area.h-inset,room=Math.max(120*g.u,area.h-2*inset-occupied);
  if(id==='lyrics'){
    const w=Math.min(680*g.u,Math.max(220*g.u,split?available*.56:area.w-inset*2));
    const h=Math.min(360*g.u,Math.max(120*g.u,area.h*.48),room);
    const box=rect(area.x+inset,Math.max(area.y+inset,lower-h),w,h);
    if(both&&c.widgets.cards)return placeNear(c,id,g,box,[widgetRect(c,'cards',g)],area);
    return fitWidget(id,box,g,'',c);
  }
  const w=Math.min(540*g.u,Math.max(236*g.u,split?available*.44:area.w-36*g.u));
  if(both){
    const h=Math.min(322*g.u,Math.max(84*g.u,room),w*.65);
    const box=rect(area.x+area.w-w-inset,Math.max(area.y+inset,lower-h),w,h);
    if(c.widgets.lyrics)return placeNear(c,id,g,box,[widgetRect(c,'lyrics',g)],area);
    return fitWidget(id,box,g,'',c);
  }
  const h=Math.min(492*g.u,Math.max(84*g.u,area.h-44*g.u));
  const y=Math.max(occupied+22*g.u,area.h-h-22*g.u);
  return fitWidget(id,rect(area.x+24*g.u,area.y+y,Math.min(486*g.u,area.w*.84),h),g,'',c);
}
export function intersection(a,b){
  return Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
}
// Evaluate nearby edges first. A crowded stage keeps every item on screen
// and chooses the smallest overlap instead of silently shrinking text.
export function placeNear(c,id,g,box,taken,area=g){
  const base=fitWidget(id,box,g,'',c),gap=Math.round(14*g.u);
  const x=area.x||0,y=area.y||0;
  const xs=[base.x,x+gap,x+area.w-base.w-gap,x+(area.w-base.w)/2];
  const ys=[base.y,y+gap,y+area.h-base.h-gap,y+(area.h-base.h)/2];
  for(const b of taken){
    xs.push(b.x-base.w-gap,b.x+b.w+gap);
    ys.push(b.y-base.h-gap,b.y+b.h+gap);
  }
  let best=base,cost=Infinity;
  for(const left of new Set(xs))for(const top of new Set(ys)){
    const r=rect(clamp(left,0,g.w-base.w),clamp(top,0,g.h-base.h),base.w,base.h);
    const distance=Math.hypot(r.x-base.x,r.y-base.y);
    const score=distance+taken.reduce((v,b)=>v+intersection(r,b)*10000,0);
    if(!score)return r;
    if(score<cost){cost=score;best=r}
  }
  return best;
}
export function arrangePatch(c,boxes,g=geometry(c)){
  const widgets={...c.widgets},fixed=[],movable=[];
  for(const id of layerStack(c)){
    const r=boxes[id];
    if(!r||isHidden(c,id)||layerKind(c,id)==='border')continue;
    if(isLocked(c,id)||c.groups.some(g=>g.items.includes(id)))fixed.push(r);
    else if(c.layers[id]||id!=='game'&&c.widgets[id]||['cards','rolling','lyrics'].includes(id))movable.push(id);
    else fixed.push(r);
  }
  // Larger rectangles get the first choice of available space.
  movable.sort((a,b)=>boxes[b].w*boxes[b].h-boxes[a].w*boxes[a].h);
  const obstacles=fixed.filter(r=>r!==boxes.game);
  for(const id of movable){
    const r=placeNear(c,id,g,boxes[id],obstacles);
    obstacles.push(r);
    if(r.x!==boxes[id].x||r.y!==boxes[id].y)widgets[id]=widgetValue(r,g,layerDepth(c,id));
  }
  return {widgets};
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
  const hasSide=c.chat&&c.layout!=='solo';
  const portrait=w/h<1.15, left=c.layout==='left';
  // Round the main column on the 1080p design grid before scaling the result.
  // This keeps the 720p, 1080p, 1440p and 2160p versions of the default game view proportional.
  const mainWidth=Math.round(Math.round(w/u*(1-c.sideSize/100)-2*c.padding-18)*u);
  const sw=hasSide&&!portrait?w-2*p-gap-mainWidth:0;
  let space, chat, top, foot;
  if(portrait){
    // Reserve room under the video for the live chat in vertical scenes.
    const panel=hasSide?Math.round(h*(w/h<0.8?.38:.32)):0;
    const rowY=h-panel-p;
    chat=rect(p,rowY,w-2*p,panel);
    top=rect(p,0,w-2*p,header);
    foot=rect(p,rowY-(panel?gap:0)-footer,w-2*p,footer);
  }else{
    const x=p+(hasSide&&left?sw+gap:0), mw=w-2*p-(hasSide?sw+gap:0);
    top=rect(x,0,mw,header);
    foot=rect(x,h-p-footer,mw,footer);
    const sx=left?p:w-p-sw;
    chat=rect(sx,p,sw,h-2*p);
  }
  space=rect(top.x,header,top.w,foot.y-header-(footer?gap:0));
  const pair=c.gameRatio==='custom'?[c.gameW,c.gameH]:c.gameRatio.split(':').map(Number);
  const r=pair[0]/pair[1];
  const canvas={w,h,u};
  const game=widgetRect(c,'game',canvas)||fitBox(space,gameAspect(c),r>=.125&&r<=8?pair:null);
  chat=widgetRect(c,'chat',canvas)||chat;
  return {w,h,u,portrait,hasSide,game,chat,top,foot,space,gap,p};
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
export function lyricIndexAt(lines,pos){
  let lo=0,hi=lines.length;
  while(lo<hi){let i=(lo+hi)>>1;if(lines[i].at<=pos)lo=i+1;else hi=i}
  return lo-1;
}
export function lyricLines(lines=[]){
  const out=[];
  for(const item of lines){
    const word=String(item.word||'').trim();
    const prev=out.at(-1);
    if(prev&&Math.abs(item.at-prev.at)<.05){
      if(word&&!prev.word)prev.word=word;
      else if(word&&word!==prev.word&&!prev.sub)prev.sub=word;
      continue;
    }
    if(!word&&(!prev||!prev.word))continue;
    out.push({at:item.at,word,sub:''});
  }
  while(out.length&&!out.at(-1).word)out.pop();
  return out;
}
export function lyricAt(lines,pos){
  const i=lyricIndexAt(lines,pos);
  return i>=0?lines[i].word:'';
}
export function progress(t,now=Date.now()){
  if(!t)return 0;
  const pos=t.position+(t.playing?(now-t.stamp)/1000*(t.rate||1):0);
  return clamp(pos,0,t.duration||86400);
}
export function isPlayingTrack(track,now){
  return !!track?.playing&&(track.source==='example'||!track.duration||progress(track,now)<track.duration);
}
export function songTitleText(layer,track,now){
  const title=track?.title?.trim();
  if(!title)return layer.idleText.trim();
  if(layer.hidePaused&&!isPlayingTrack(track,now))return '';
  return title;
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
