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
let filterNumber=0;
function alphaShadow(el,s,u){
  if(!s.opacity)return;
  const {x,y,blur,grow,color}=projectionValues(s,u);
  const add=filter=>{el.style.filter=[el.style.filter==='none'?'':el.style.filter,filter].filter(Boolean).join(' ')};
  if(grow<.5)return add('drop-shadow('+[x,y,blur/2].map(shadowPx).join(' ')+' '+color+')');
  // Morphology expands the alpha silhouette. Use a unique local id per stage
  // instance so an editor preview cannot change the on-air shadow.
  const id='pg-shadow-'+(++filterNumber);
  el.closest('.live-stage').insertAdjacentHTML('beforeend',`<svg width="0" height="0" style="position:absolute;pointer-events:none" aria-hidden="true"><defs>
    <filter id="${id}" color-interpolation-filters="sRGB" x="-100%" y="-100%" width="300%" height="300%">
      <feMorphology in="SourceAlpha" operator="dilate" radius="${grow}"/>
      <feGaussianBlur stdDeviation="${blur/2}"/><feOffset dx="${x}" dy="${y}" result="mask"/>
      <feFlood flood-color="${s.color}" flood-opacity="${s.opacity/100}"/>
      <feComposite in2="mask" operator="in"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter></defs></svg>`);
  add('url(#'+id+')');
}
export function applyProjection(item,kind,fx,u){
  if(!fx||kind==='alerts'||kind==='cards')return;
  if(fx.typeShadow){
    const value=projectionCSS(fx.typeShadow,u,true);
    for(const key of ['--ws-tshadow','--lw-shadow','--lw-glow'])item.style.setProperty(key,value);
    item.style.textShadow=value;
    if(['text','countdown','songtitle'].includes(kind))item.style.setProperty('--word-shadow',value);
  }
  // Inline filters replace the CSS filter. Keep the frame's glow in the
  // same chain even when the only other effect is content blur.
  if(kind==='border'&&(fx.soften||fx.dropShadow)){
    const blur=item.style.filter;
    item.style.filter=blur&&blur!=='none'?'var(--frame-glow) '+blur:'var(--frame-glow)';
  }
  if(fx.dropShadow){
    if(['image','video','gif','avatar','vinyl','spectrum','border'].includes(kind)){
      if(kind==='avatar')item.style.setProperty('--portrait-shadow','drop-shadow(0 0 0 transparent)');
      alphaShadow(item,fx.dropShadow,u);
    }else if(kind==='game'){
      // Its two frames are structural decorations, independent of the shadow.
      item.style.setProperty('--game-shadow',fx.dropShadow.opacity?projectionCSS(fx.dropShadow,u):'0 0 transparent');
    }else if(kind!=='rolling')item.style.boxShadow=projectionCSS(fx.dropShadow,u);
  }
}
