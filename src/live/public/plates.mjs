// A plate is one 540 × 98 design. Offsets are fractions of the card, independent
// of the preview scale. No pixels are flattened, including animated GIFs.
export const plateLimit=12;
export const plateRatio=540/98;
export const plateKinds={ice:'冰川信笺',bloom:'樱花邮票',mint:'薄荷汽水',orbit:'星轨'};
export const plateDefaults={mode:'simple',order:'cycle',index:0,items:[]};
const limited=(n,f,a,b)=>Number.isFinite(n)?Math.max(a,Math.min(b,n)):f;
export function plateSize(item){
  const r=item.ratio/plateRatio;
  return {w:Math.min(1,r)*item.zoom,h:Math.min(1,1/r)*item.zoom};
}
export function plateItem(v){
  const built=Object.hasOwn(plateKinds,v.file);
  const item={file:v.file,ratio:built?plateRatio:limited(v.ratio,plateRatio,.005,200),
    zoom:limited(v.zoom,1,.1,64),left:Math.round(limited(v.left,built?24:16,0,100)),
    right:Math.round(limited(v.right,built?39:20,0,100)),shift:Math.round(limited(v.shift,0,-14,14))};
  const {w,h}=plateSize(item);
  // Keep at least a sliver reachable even after a large zoom or an arrow-key nudge.
  const offset=(v,s)=>limited(v,0,-.5-s/2+Math.min(.05,s/2),.5+s/2-Math.min(.05,s/2));
  item.x=offset(v.x,w);item.y=offset(v.y,h);
  return item;
}
export function cleanPlates(input,isFile){
  const items=Array.isArray(input?.items)?input.items.filter(v=>typeof v?.file==='string'&&
    (Object.hasOwn(plateKinds,v.file)||isFile.test(v.file))).slice(0,plateLimit).map(plateItem):[];
  return {mode:input?.mode==='image'?'image':'simple',items,
    order:['random','fixed'].includes(input?.order)?input.order:'cycle',
    index:Math.trunc(limited(input?.index,0,0,Math.max(0,items.length-1)))};
}
export const usingPlates=list=>list?.mode==='image'&&!!list.items.length;
export function reorderPlate(list,from,to){
  const items=list.items.slice(),picked=items[list.index];
  if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||from>=items.length||to< -1||to>=items.length)return list;
  const [item]=items.splice(from,1);
  if(to>=0)items.splice(to,0,item);
  const i=items.indexOf(picked);
  return {...list,items,index:i<0?Math.max(0,Math.min(from,items.length-1)):i};
}
// Consecutive messages walk a shuffled deck. The neighboring decks never
// meet on the same card. A position and seed give all OBS sources the same art.
function plateDeck(n,round,seed){
  const deck=Array.from({length:n},(_,i)=>i);
  let state=(seed^Math.imul(round+1,0x9e3779b1))>>>0;
  for(let i=n-1;i>0;i--){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    const j=Math.floor((i+1)*state/4294967296);
    [deck[i],deck[j]]=[deck[j],deck[i]];
  }
  return deck;
}
export function plateAt(list,position=0,seed=0){
  if(!usingPlates(list))return null;
  const {items,order,index}=list,n=items.length;
  if(order==='fixed'||n===1)return items[index];
  const slot=position%n;
  if(order!=='random')return items[slot];
  if(n===2)return items[slot^(seed&1)];
  const round=Math.floor(position/n),deck=plateDeck(n,round,seed);
  if(round>0&&deck[0]===plateDeck(n,round-1,seed)[n-1])[deck[0],deck[1]]=[deck[1],deck[0]];
  return items[deck[slot]];
}
const plateEvents=['message','gift','guard','sc','follow'];
const plateSwitches=['','cardGift','cardGuard','cardSc','cardFollow'];
export const comboWindow=3500;
export function giftCombo(row,manual=false){
  if(row.type!=='gift'||!row.user||!row.gift||/[*＊]|^观众$|匿名|神秘人/.test(row.user))return null;
  return JSON.stringify([row.user,row.profile?.face,row.gift,manual]);
}
// Stamp before the chat history is truncated. Prefixed counts allow each
// view to skip disabled events without shifting existing rows on re-render.
export class PlateCounter{
  constructor(){this.clear()}
  clear(){
    this.counts=plateEvents.map(()=>0);this.seed=Math.floor(Math.random()*0x7fffffff);
    this.combos=new Map();this.mergedGifts=0;
  }
  stamp(row,now=Date.now()){
    // Each chat entry has its own card. A gift streak updates a single alert.
    // Keep these two positions separate, even in a newly opened browser source.
    const key=giftCombo(row);
    if(key){
      for(const [id,at] of this.combos){
        if(now-at<comboWindow)break;
        this.combos.delete(id);
      }
      if(this.combos.delete(key))this.mergedGifts++;
      this.combos.set(key,now);
      if(this.combos.size>256)this.combos.delete(this.combos.keys().next().value);
    }
    const result={...row,plateCounts:[...this.counts],plateSeed:this.seed};
    if(this.mergedGifts)result.plateMerges=this.mergedGifts;
    this.counts[Math.max(0,plateEvents.indexOf(row.type))]++;
    return result;
  }
}
export function platePosition(row,c,chat){
  if(!row.plateCounts)return 0;
  const separate=chat&&c.cardInteractions==='alerts',ordinary=!Object.hasOwn(c.alertOptions,row.type);
  return plateEvents.reduce((sum,type,i)=>{
    const on=chat?i===0?(!separate||ordinary):
      (c.cardInteractions!=='off'&&c[plateSwitches[i]]&&(!separate||!ordinary)):c.alertOptions[type]?.on;
    const merges=!chat&&type==='gift'?row.plateMerges||0:0;
    return sum+(on?Math.max(0,(row.plateCounts[i]||0)-merges):0);
  },0);
}
export function sceneMediaURL(path){
  const url=globalThis.__hoshiFiles?.[path]??globalThis.__puguaResources?.[path];
  if(url)return url;
  if(globalThis.__hoshiFiles||globalThis.__puguaResources&&path.startsWith('/media/')){
    return 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  }
  return '.'+path;
}
// Original vector designs. The image boundary is transparent, including
// the stamp perforations, wing tips and the space between the decorations.
const plateArtCache=new Map();
export function plateSource(id,night=false){
  if(!Object.hasOwn(plateKinds,id))return sceneMediaURL('/media/'+id);
  const key=id+(night?'*':'');
  if(plateArtCache.has(key))return plateArtCache.get(key);
  const specs={
    ice:['#97ccff','#f5fbff','#c0e9ff','#3375d1','#1c3867','#24476c'],
    bloom:['#ffc9dc','#fffaf7','#ffe7d1','#d17493','#522a4b','#713e53'],
    mint:['#9be0db','#f1fff9','#ceefbd','#308e95','#12474b','#27544a'],
    orbit:['#b9b1ff','#f8f6ff','#d9ccff','#7563c9','#272556','#433474']
  };
  const [a,b,d,k,x,y]=specs[id],ink=night?a:k;
  const star=(cx,cy,s)=>`<path transform="translate(${cx} ${cy}) scale(${s})" d="M0-10Q1-1 9 0Q1 1 0 10Q-1 1-9 0Q-1-1 0-10Z"/>`;
  const petal=(cx,cy,s)=>`<g transform="translate(${cx} ${cy}) scale(${s})">${[0,72,144,216,288].map(r=>`<path transform="rotate(${r})" d="M0 0C-9-4-8-15-2-13L0-11L2-13C8-15 9-4 0 0"/>`).join('')}<circle r="2" fill="#ffebaa"/></g>`;
  let body;
  if(id==='ice')body=`<path d="M14 48 33 9H495L530 28 509 87H45Z" fill="${ink}" opacity=".39"/>
   <path d="M9 39 32 6H507Q527 6 518 27L501 80Q497 92 482 92H27L5 60Z" fill="url(#a)" stroke="white" stroke-width="2"/>
   <path d="M8 41 35 8L17 71ZM465 91 513 47 502 84Z" fill="${ink}" opacity=".23"/>
   <path d="M35 10H233M312 87H480" stroke="white" stroke-width="1.6"/><g fill="${ink}">${star(505,20,1.55)}${star(524,50,.7)}${star(475,13,.54)}</g>`;
  if(id==='bloom'){
    const holes=Array.from({length:5},(_,i)=>`M11 ${13+i*18}a5 5 0 1 0 0 10a5 5 0 1 0 0-10M523 ${13+i*18}a5 5 0 1 0 0 10a5 5 0 1 0 0-10`).join('');
    body=`<path d="M11 5H523V93H11Z${holes}" fill-rule="evenodd" fill="url(#a)" stroke="${ink}" stroke-width="1.3"/>
    <path d="M22 12H513V86H22Z" fill="none" stroke="${ink}" stroke-dasharray="5 5" opacity=".68"/>
    <g fill="${ink}">${petal(503,24,1.25)}${petal(485,10,.65)}${petal(32,83,.82)}</g>`;
  }
  if(id==='mint')body=`<path d="M54 7H477C539 7 535 91 476 91H52C-2 91-4 7 54 7Z" fill="url(#a)" stroke="white" stroke-width="2"/>
    <path d="M15 66Q80 85 170 84T390 85Q481 79 503 78Q493 91 476 91H45Q26 90 15 66" fill="${ink}" opacity=".22"/>
    <g fill="${night?x:'#e6ffff'}" stroke="${ink}" stroke-width="1.6"><circle cx="500" cy="60" r="12"/><circle cx="520" cy="31" r="9"/><circle cx="533" cy="10" r="4"/><circle cx="17" cy="16" r="8"/></g>
    <path d="M494 57Q495 54 499 54M516 30Q516 27 520 27" fill="none" stroke="white" stroke-width="3" stroke-linecap="round"/>`;
  if(id==='orbit')body=`<path d="M12 48Q14 9 50 9H471Q512 6 513 47Q514 85 480 88L51 92Q9 94 12 48Z" fill="url(#a)" stroke="white" stroke-width="2"/>
    <g fill="none" stroke="${ink}" stroke-width="1.7"><path d="M458 69C519 62 561 15 506 21M87 9Q-37 35 18 70"/><circle cx="503" cy="47" r="14" fill="${night?y:d}"/><ellipse cx="503" cy="47" rx="27" ry="6" transform="rotate(-24 503 47)"/></g>
    <g fill="${ink}">${star(473,19,.9)}${star(524,68,.74)}${star(26,16,.95)}${star(480,79,.46)}</g>`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="196" viewBox="0 0 540 98"><defs><linearGradient id="a"><stop stop-color="${night?y:a}"/><stop offset=".3" stop-color="${night?x:b}"/><stop offset=".77" stop-color="${night?x:b}"/><stop offset="1" stop-color="${night?y:d}"/></linearGradient></defs>${body}</svg>`;
  const url='data:image/svg+xml,'+encodeURIComponent(svg);
  plateArtCache.set(key,url);return url;
}
// A single transform for previews, editor placeholders and live cards.
export function plateGeometry(item){
  const {w,h}=plateSize(item);
  return `width:${w*100}%;height:${h*100}%;left:${(.5+item.x-w/2)*100}%;top:${(.5+item.y-h/2)*100}%`;
}
