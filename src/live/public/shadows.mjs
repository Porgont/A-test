// Angle denotes the light source, in degrees counterclockwise from the right.
export const shadowSamples={
  soft:{color:'#0c254c',opacity:32,angle:120,distance:8,size:18,spread:4},
  crisp:{color:'#09204b',opacity:58,angle:130,distance:5,size:3,spread:10},
  halo:{color:'#62b5ff',opacity:78,angle:90,distance:0,size:16,spread:24},
  off:{color:'#07224e',opacity:0,angle:90,distance:0,size:0,spread:0}
};
export function cleanProjection(input){
  if(!input||typeof input!=='object'||Array.isArray(input))return;
  const out={...shadowSamples.soft};
  if(typeof input.color==='string'&&/^#[0-9a-f]{6}$/i.test(input.color))out.color=input.color;
  for(const [k,high] of Object.entries({angle:360,distance:120,size:100,spread:100,opacity:100})){
    if(Number.isFinite(input[k]))out[k]=Math.max(0,Math.min(high,Math.round(input[k])));
  }
  return out;
}
function projectionValues(s,u){
  const a=s.angle*Math.PI/180,d=s.distance*u,grow=s.size*u*s.spread/100;
  const color=s.color+Math.round(s.opacity*255/100).toString(16).padStart(2,'0');
  return {x:-Math.cos(a)*d,y:Math.sin(a)*d,grow,blur:s.size*u-grow,color};
}
const shadowPx=n=>Number(n.toFixed(2))+'px';
export function projectionCSS(s,u=1,text=false){
  if(!s.opacity)return 'none';
  const {x,y,grow,blur,color}=projectionValues(s,u);
  if(!text)return [x,y,blur,grow].map(shadowPx).join(' ')+' '+color;
  if(!grow)return [x,y,blur].map(shadowPx).join(' ')+' '+color;
  // Text shadows have no spread parameter. Sample the edge around the glyph,
  // compensating opacity for overlap rather than stacking opaque copies.
  const copies=8,alpha=1-Math.pow(1-s.opacity/100,1/(copies+1));
  const ink=s.color+Math.round(alpha*255).toString(16).padStart(2,'0');
  const sample=(dx,dy)=>[x+dx,y+dy,blur].map(shadowPx).join(' ')+' '+ink;
  return [sample(0,0),...Array.from({length:copies},(_,i)=>{
    const a=2*Math.PI*i/copies;
    return sample(grow*Math.cos(a),grow*Math.sin(a));
  })].join(',');
}
// The halo is a separate stack of concentric glyphs. Each pass uses the
// original text outline, never the alpha of its directional or panel shadow.
export const defaultTypeGlow={enabled:false,color:'#328cff',opacity:78,spread:16,size:12,falloff:50};
export const glowSamples={
  ice:{enabled:true,color:'#4cceff',opacity:68,spread:12,size:14,falloff:42},
  dusk:{enabled:true,color:'#ff6e8f',opacity:76,spread:20,size:18,falloff:38},
  neon:{enabled:true,color:'#008bff',opacity:94,spread:34,size:15,falloff:65},
  pearl:{enabled:true,color:'#ffffff',opacity:85,spread:5,size:18,falloff:28}
};
export function cleanTypeGlow(input){
  if(!input||typeof input!=='object'||Array.isArray(input))return;
  const out={...defaultTypeGlow,enabled:input.enabled===true};
  if(typeof input.color==='string'&&/^#[0-9a-f]{6}$/i.test(input.color))out.color=input.color;
  for(const key of ['opacity','spread','size','falloff']){
    if(Number.isFinite(input[key]))out[key]=Math.round(Math.max(0,Math.min(100,input[key])));
  }
  return out;
}
export function typeGlowCSS(s,u=1){
  if(!s?.enabled||!s.opacity||!s.size)return '';
  const radius=s.size*u,strength=s.opacity/100,spread=s.spread/100,fade=s.falloff/100;
  // The near pass keeps a lit edge. Spread widens its core while falloff
  // changes the reach and density of the outer two diffuse passes.
  const layers=[];
  function light(x,y,blur,alpha){
    const ink=Math.round(255*strength*alpha);
    if(ink)layers.push([x,y,blur].map(shadowPx).join(' ')+' '+s.color+ink.toString(16).padStart(2,'0'));
  }
  light(0,0,radius*(.2+.25*spread),.74);
  light(0,0,radius*(.82-.26*fade),.94-.38*fade);
  light(0,0,radius*(1.65-.7*fade),.95-.8*fade);
  if(spread){
    // Bound the offset by the blur width to avoid separated silhouettes,
    // even with maximum spread and a small font.
    const r=radius*.34*spread;
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      light(r*Math.cos(a),r*Math.sin(a),radius*(.48-.12*spread),.52*spread);
    }
  }
  return layers.join(',');
}
export function glowAndShadow(glow,shadow){
  return glow&&shadow&&shadow!=='none'?glow+','+shadow:glow||shadow||'none';
}
let filterNumber=0;
export function alphaShadow(el,s,u,host,preferCSS=false){
  if(!s.opacity)return;
  const {x,y,blur,grow,color}=projectionValues(s,u);
  const add=filter=>{el.style.filter=[el.style.filter==='none'?'':el.style.filter,filter].filter(Boolean).join(' ')};
  // Use GPU-accelerated drop-shadow for animated layers and subtle spreads
  // (including default soft shadows with ~0.7 px spread) instead of CPU morphology.
  if(grow<1.5||preferCSS){
    return add('drop-shadow('+[x,y,(blur+(preferCSS?grow:0))/2].map(shadowPx).join(' ')+' '+color+')');
  }
  // Morphology expands the alpha silhouette. Use a unique local id per stage
  // instance so an editor preview cannot change the on-air shadow.
  const id='pg-shadow-'+(++filterNumber);
  host??=el.closest('.live-stage');
  host.insertAdjacentHTML('beforeend',`<svg data-shadow-filter width="0" height="0" style="position:absolute;pointer-events:none" aria-hidden="true"><defs>
    <filter id="${id}" color-interpolation-filters="sRGB" x="-100%" y="-100%" width="300%" height="300%">
      <feMorphology in="SourceAlpha" operator="dilate" radius="${grow}"/>
      <feGaussianBlur stdDeviation="${blur/2}"/><feOffset dx="${x}" dy="${y}" result="mask"/>
      <feFlood flood-color="${s.color}" flood-opacity="${s.opacity/100}"/>
      <feComposite in2="mask" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter></defs></svg>`);
  add('url(#'+id+')');
}
export function applyProjection(item,kind,fx,u){
  if(!fx||kind==='cards')return;
  const glow=typeGlowCSS(fx.typeGlow,u);
  if(fx.typeShadow||glow){
    const override=fx.typeShadow&&projectionCSS(fx.typeShadow,u,true);
    const caption=['text','countdown','songtitle'].includes(kind);
    const original=override||(caption?item.querySelector('span')?.style.textShadow:
      item.style.getPropertyValue('--ws-tshadow')||(kind==='rolling'?'0 .045em .115em #0009':'none'));
    const value=glowAndShadow(glow,original);
    item.style.setProperty('--ws-tshadow',value);
    if(kind==='lyrics')for(const key of ['--lw-shadow','--lw-glow']){
      item.style.setProperty(key,glowAndShadow(glow,override||item.style.getPropertyValue(key)));
    }
    item.style.textShadow=value;
    if(caption)item.style.setProperty('--word-shadow',value);
    if(glow)item.classList.add('type-glow');
  }
  // Inline filters replace the CSS filter. Keep the frame's glow in the
  // same chain even when the only other effect is content blur.
  if(kind==='border'&&(fx.soften||fx.dropShadow)){
    const blur=item.style.filter;
    item.style.filter=blur&&blur!=='none'?'var(--frame-glow) '+blur:'var(--frame-glow)';
  }
  if(fx.dropShadow){
    if(['image','video','gif','vinyl','spectrum','border'].includes(kind)){
      alphaShadow(item,fx.dropShadow,u,undefined,kind!=='image');
    }else if(kind==='game'){
      // Its two frames are structural decorations, independent of the shadow.
      item.style.setProperty('--game-shadow',fx.dropShadow.opacity?projectionCSS(fx.dropShadow,u):'0 0 transparent');
    }else if(kind!=='rolling')item.style.boxShadow=projectionCSS(fx.dropShadow,u);
  }
}
