/* Shared, deterministic development recipe. A recipe contains no pixels.
 * The same kernels are used on the preview, thumbnails and output, in a Worker
 * when available. Inputs are straight-alpha sRGB as in ps-camera-core. */
const PS_STUDIO_CHANNELS=["red","orange","yellow","green","aqua","blue","purple","magenta"];
const PS_STUDIO_GROUPS={
  light:["exposure","contrast","highlights","shadows","whites","blacks"],
  color:["temperature","tint","vibrance","saturation"],
  curve:["curves"],
  mixer:["hsl"],
  grade:["grading","balance","blending"],
  presence:["texture","clarity","dehaze","vignette","midpoint"],
  detail:["sharpen","luminance","detail","colorNoise"],
  optics:["lens","enabled","removeCA","aperture","focal","profileStrength","shadeStrength","distortion","redCyan","blueYellow","scale"],
  frame:["rotate","mirror","crop"]
};
const PS_STUDIO_LIMITS={exposure:[-5,5,0],luminance:[0,100,0],detail:[0,100,50],sharpen:[0,150,0],colorNoise:[0,100,0],
  midpoint:[0,100,50],blending:[0,100,50],scale:[100,180,100],profileStrength:[0,200,100],shadeStrength:[0,200,100],
  focal:[1,2400,35],aperture:[.7,64,4],rotate:[0,3,0]};
function psStudioRecipe(raw={},meta={},stored=false){
  const clamp=(v,lo,hi,d=0)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):d;
  const lens=Object.hasOwn(raw,"lens")?PS_LENS_DATA.find(p=>p.model===raw.lens):psMatchLens(meta);
  const p={};
  for(const key of Object.values(PS_STUDIO_GROUPS).flat()){
    const [lo,hi,d]=PS_STUDIO_LIMITS[key]||[-100,100,0];
    p[key]=clamp(raw[key],lo,hi,d);
  }
  p.lens=lens?.model||"";
  p.enabled=!!p.lens&&raw.enabled===true;
  p.removeCA=raw.removeCA===true;
  p.aperture=clamp(raw.aperture??meta.aperture,.7,64,4);
  p.focal=clamp(raw.focal??meta.focal,1,2400,35);
  if(lens){
    const a=lens.distortion[0][0],b=lens.distortion.at(-1)[0];p.focal=clamp(raw.focal||(meta.focal||a),a,b,a);
  }
  p.mirror=raw.mirror===true;
  p.rotate=Math.round(p.rotate);
  // The crop is normalized to the oriented image, never cumulative pixel cuts.
  p.crop=null;
  if(Array.isArray(raw.crop)&&raw.crop.length===4&&raw.crop.every(Number.isFinite)){
    const [x,y,w,h]=raw.crop;
    if(x>=0&&y>=0&&x<1&&y<1&&w>0&&h>0&&x+w<=1.000001&&y+h<=1.000001&&(w<1||h<1))p.crop=[x,y,w,h];
  }
  // Older library records applied the effect around the uncropped center.
  p.postCropVignette=!p.crop||!p.vignette||(stored?raw.postCropVignette===true:raw.postCropVignette!==false);
  p.hsl=PS_STUDIO_CHANNELS.map((_,i)=>[0,1,2].map(k=>clamp(raw.hsl?.[i]?.[k],-100,100)));
  p.grading=[0,1,2].map(i=>[clamp(raw.grading?.[i]?.[0],0,360,[215,35,48][i]),clamp(raw.grading?.[i]?.[1],0,100),clamp(raw.grading?.[i]?.[2],-100,100)]);
  p.curves=[0,1,2,3].map(i=>{
    const curve=raw.curves?.[i];
    if(!Array.isArray(curve)||curve.length<2||curve.length>18||
       !curve.every((a,j)=>Array.isArray(a)&&a.length===2&&a.every(v=>Number.isInteger(v)&&v>=0&&v<=255)&&(!j||curve[j-1][0]<a[0]))||
       curve[0][0]!==0||curve.at(-1)[0]!==255)return [[0,0],[255,255]];
    return curve.map(x=>x.slice());
  });
  return p;
}
function psStudioCopy(recipe,from,groups,meta){
  const p={...recipe};
  for(const g of groups)for(const k of PS_STUDIO_GROUPS[g]||[])if(Object.hasOwn(from,k))p[k]=from[k];
  if(groups.includes("presence"))p.postCropVignette=from.postCropVignette!==false;
  // Focal length and aperture belong to an exposure, even when sharing settings.
  if(groups.includes("optics")){
    const lens=psMatchLens(meta);
    if(lens){p.lens=lens.model;p.focal=meta.focal||recipe.focal;p.aperture=meta.aperture||recipe.aperture}
    else if(meta?.lens&&meta.lens!==from.lens){p.lens=recipe.lens;p.aperture=recipe.aperture;p.focal=recipe.focal}
  }
  return psStudioRecipe(p,meta);
}
// Monotone cubic interpolation avoids overshoot between adjacent control points.
function psStudioCurve(points){
  const lut=new Uint8ClampedArray(256),d=points.slice(1).map(([x,y],i)=>(y-points[i][1])/(x-points[i][0]));
  const m=[d[0]];
  for(let i=1;i<d.length;i++)m.push(d[i-1]*d[i]<=0?0:2*d[i-1]*d[i]/(d[i-1]+d[i]));
  m.push(d.at(-1));
  for(let i=0;i<d.length;i++){
    const [a,b]=points[i],[c,e]=points[i+1],w=c-a;
    for(let x=a;x<=c;x++){
      const t=(x-a)/w,u=1-t;
      lut[x]=u*u*((1+2*t)*b+t*w*m[i])+t*t*((1+2*u)*e-u*w*m[i+1]);
    }
  }
  return lut;
}
// The light and color controls share a single tone pass to keep highlights
// available while adjusting exposure. No-operation settings preserve bytes.
function psStudioColor(p){
  const ev=2**(p.exposure/2.2),t=p.temperature*.003,tint=p.tint*.002;
  const gain=[ev*Math.exp(t+tint*.5),ev*Math.exp(-tint),ev*Math.exp(-t+tint*.5)];
  const ct=1+p.contrast*.008+p.dehaze*.005,sat=1+p.saturation*.01+p.dehaze*.003;
  const curves=p.curves.map(psStudioCurve);
  const grade=p.grading.map(([h,s,l])=>{
    const a=h*Math.PI/180,amp=s*.86;
    return [Math.cos(a)*amp,Math.cos(a-2*Math.PI/3)*amp,Math.cos(a+2*Math.PI/3)*amp,l*1.15];
  });
  const ramp=new Float32Array(256*4);
  for(let i=0;i<256;i++){
    const u=i/255,v=1-u;
    const tone=p.shadows*2.8*v*v*Math.sqrt(u)+p.highlights*2.8*u*u*Math.sqrt(v)
       +p.whites*.86*u**4+p.blacks*.86*v**4;
    const x=Math.min(1,Math.max(0,u+p.balance*.003)),exp=2.7-p.blending*.018;
    const lo=(1-x)**exp,hi=x**exp,mid=(4*x*(1-x))**exp,norm=lo+hi+mid;
    for(let k=0;k<4;k++)ramp[4*i+k]=(lo*grade[0][k]+mid*grade[1][k]+hi*grade[2][k])/norm;
    ramp[4*i+3]+=tone;
  }
  let mix=null;
  if(p.hsl.some(a=>a.some(Boolean))){
    mix=new Float32Array(361*3);
    const zones=[0,30,60,120,180,230,275,320,360];
    for(let i=0;i<8;i++)for(let h=zones[i];h<=zones[i+1];h++){
      const f=(1-Math.cos(Math.PI*(h-zones[i])/(zones[i+1]-zones[i])))*.5;
      for(let k=0;k<3;k++)mix[3*h+k]=p.hsl[i][k]*(1-f)+p.hsl[(i+1)%8][k]*f;
    }
  }
  return {gain,ct,sat,curves,ramp,mix};
}
function psStudioCropBounds(sw,sh,p,full=false){
  const q=p.rotate|0,w=q%2?sh:sw,h=q%2?sw:sh;
  const [x,y,cw,ch]=(!full&&p.crop)||[0,0,1,1];
  // Round each preview axis from the same original edge, including after a
  // mirror or turn. Clamp even a one-pixel crop inside the source.
  function axis(side,start,span,reversed){
    const size=Math.min(side,Math.max(1,Math.round(span*side+1e-8)));
    const offset=Math.round((reversed?1-start-span:start)*side+1e-8);
    const origin=Math.min(side-size,Math.max(0,offset));
    return [reversed?side-size-origin:origin,size];
  }
  const [ox,ow]=axis(w,x,cw,(q===1||q===2)!==!!p.mirror);
  const [oy,oh]=axis(h,y,ch,q>=2);
  return {q,w,h,ox,oy,ow,oh};
}
function psStudioProcess(src,w,h,p,rect,table=psStudioColor(p),pixels=1){
  const {x=0,y=0,w:cw=w,h:ch=h}=rect||{};
  const {ct,sat,curves,ramp,mix,gain}=table;
  const optical=p.enabled||p.distortion||p.vignette||p.redCyan||p.blueYellow||p.scale!==100||p.luminance||p.sharpen||p.colorNoise||p.removeCA;
  const fine=Math.max(1,Math.round(pixels*2)),broad=Math.max(2,Math.round(Math.min(w,h)*.012));
  // Sample texture and clarity from the corrected frame, not from the
  // unwarped original. A halo keeps adjoining worker strips seamless.
  let input=src,stride=w,rows=h,sx=x,sy=y,out;
  if(optical){
    const pad=Math.max(p.texture?fine:0,p.clarity?broad:0);
    const left=Math.max(0,x-pad),top=Math.max(0,y-pad);
    stride=Math.min(w,x+cw+pad)-left;rows=Math.min(h,y+ch+pad)-top;
    sx=x-left;sy=y-top;
    const settings={...p,exposure:0,contrast:0,temperature:0,tint:0,saturation:0};
    if(p.vignette&&p.crop&&p.postCropVignette){
      // Invert the display mirror and quarter turns to locate the final crop
      // in the source. Reuse the optical pass without changing its lens center.
      const frame=psStudioCropBounds(w,h,p);
      let dx=(frame.ox+(frame.ow-frame.w)/2)*(p.mirror?-1:1),dy=frame.oy+(frame.oh-frame.h)/2;
      for(let i=0;i<frame.q;i++)[dx,dy]=[dy,-dx];
      settings.effectFrame=[(w-1)/2+dx,(h-1)/2+dy,Math.max(1,(frame.ow**2+frame.oh**2)/4)];
    }
    input=psPhotoProcess(src,w,h,settings,{x:left,y:top,w:stride,h:rows});
    if(!pad)out=input;
  }
  if(!out){
    out=new Uint8ClampedArray(cw*ch*4);
    for(let v=0;v<ch;v++){
      const a=4*((sy+v)*stride+sx);
      out.set(input.subarray(a,a+4*cw),v*cw*4);
    }
  }
  const fast=!p.vibrance&&!p.clarity&&!p.texture&&!p.dehaze&&!p.temperature&&!p.tint&&!p.exposure&&!p.contrast&&!p.saturation&&!mix&&
     !p.grading.some(a=>a[1]||a[2])&&!p.shadows&&!p.highlights&&!p.whites&&!p.blacks&&p.curves.every(a=>a.every(([x,y])=>x===y));
  if(fast)return out;
  const clip=v=>v<=0?0:v>=255?255:(v+.5)|0;
  const luma=i=>(54*input[i]+183*input[i+1]+19*input[i+2])/256;
  function highpass(k,x,y,d){
    const a=k-Math.min(x,d)*4,b=k+Math.min(stride-x-1,d)*4,c=k-Math.min(y,d)*stride*4,e=k+Math.min(rows-y-1,d)*stride*4;
    const l=luma(k);
    return l-((input[a+3]?luma(a):l)+(input[b+3]?luma(b):l)+(input[c+3]?luma(c):l)+(input[e+3]?luma(e):l))/4;
  }
  for(let iy=0,k=0;iy<ch;iy++)for(let ix=0;ix<cw;ix++,k+=4){
    if(!out[k+3])continue;
    let r=out[k]*gain[0],g=out[k+1]*gain[1],b=out[k+2]*gain[2];
    const lum0=(54*r+183*g+19*b)/256,dark=Math.min(1,Math.max(0,lum0)/96),detailGain=dark*dark*(3-2*dark);
    r=psPhotoContrast(r,ct);g=psPhotoContrast(g,ct);b=psPhotoContrast(b,ct);
    let d=ramp[clip((54*r+183*g+19*b)/256)*4+3];
    if(p.texture||p.clarity){
      const xx=sx+ix,yy=sy+iy,off=(yy*stride+xx)*4;
      if(p.texture)d+=highpass(off,xx,yy,fine)*p.texture*.005*detailGain;
      if(p.clarity)d+=highpass(off,xx,yy,broad)*p.clarity*.004*detailGain;
    }
    const low=clip((54*r+183*g+19*b)/256)*4;
    r+=ramp[low]+d;g+=ramp[low+1]+d;b+=ramp[low+2]+d;
    const mid=(54*r+183*g+19*b)/256;
    const fac=sat+p.vibrance*.009*Math.max(0,1-(Math.max(r,g,b)-Math.min(r,g,b))/250);
    r=mid+(r-mid)*fac;g=mid+(g-mid)*fac;b=mid+(b-mid)*fac;
    if(mix){
      const mx=Math.max(r,g,b),mn=Math.min(r,g,b),diff=mx-mn;
      if(diff>.01){
        let hue=((mx===r?(g-b)/diff:mx===g?2+(b-r)/diff:4+(r-g)/diff)+6)%6;
        const i=Math.round(hue*60)*3;
        const light=(mx+mn)*.5+mix[i+2]*.009*diff;
        hue=(hue+mix[i]*.005+6)%6;
        const span=Math.min(Math.max(0,Math.min(light,255-light)*2),diff*(1+.01*mix[i+1]));
        const a=light-span*.5,c=a+span,u=span*(1-Math.abs(hue%2-1))+a;
        switch(hue|0){
          case 0:r=c;g=u;b=a;break;case 1:r=u;g=c;b=a;break;case 2:r=a;g=c;b=u;break;
          case 3:r=a;g=u;b=c;break;case 4:r=u;g=a;b=c;break;default:r=c;g=a;b=u;
        }
      }
    }
    out[k]=curves[1][curves[0][clip(r)]];
    out[k+1]=curves[2][curves[0][clip(g)]];
    out[k+2]=curves[3][curves[0][clip(b)]];
  }
  return out;
}

// Cache one input per renderer. Ignore stale results and interrupt long jobs
// between strips when the user changes the slider or moves to another frame.
function psStudioRenderer(){
  let worker=null,token=0,source=null,current=null;
  function cancel(){
    token++;
    if(current)current.reject(new DOMException("Canceled","AbortError"));
    current=null;
  }
  function clear(){
    cancel();worker?.terminate();worker=source=null;
  }
  function boot(){
    function run(){
      let src,seq=0;
      self.onmessage=({data:m})=>{
        const {p,id,w,h,pixels}=m;
        seq=id;
        if(m.buffer)src=m.buffer;
        const table=psStudioColor(p);
        let y=0;
        function step(){
          if(id!==seq)return;
          try{
            const hh=Math.min(h-y,Math.max(4,Math.floor(300000/w)));
            const strip=psStudioProcess(src,w,h,p,{x:0,y,w,h:hh},table,pixels);
            postMessage({id,y,strip},[strip.buffer]);
            y+=hh;if(y<h)setTimeout(step,0);
          }catch(error){postMessage({id,message:String(error.message)})}
        }
        step();
      };
    }
    const code="const PS_LENS_DATA="+JSON.stringify(PS_LENS_DATA)+";\n"+[psPhotoContrast,psPhotoProcess,psStudioCurve,psStudioColor,psStudioCropBounds,psStudioProcess].join("\n")+"\n("+run+")()";
    const url=URL.createObjectURL(new Blob([code],{type:"text/javascript"}));
    try{
      worker=new Worker(url);
      worker.onmessage=({data})=>{
        if(!current||data.id!==token)return;
        if(data.message){current.reject(Error(data.message));current=null;return}
        current.paint(data.strip,data.y);
      };
      worker.onerror=e=>{
        e.preventDefault();
        worker?.terminate();worker=null;source=null;
        if(current)current.fallback();
      };
    }finally{URL.revokeObjectURL(url)}
  }
  function render(canvas,p,pixels=1,progress=null){
    cancel();
    const id=token,w=canvas.width,h=canvas.height;
    const target=document.createElement("canvas");target.width=w;target.height=h;
    const ctx=target.getContext("2d");
    function raw(){return canvas.getContext("2d").getImageData(0,0,w,h).data}
    return new Promise((resolve,fail)=>{
      function reject(error){
        target.width=target.height=1;
        fail(error);
      }
      function paint(strip,y){
        if(id!==token)return;
        try{
          const hh=strip.length/(4*w);
          ctx.putImageData(new ImageData(strip,w,hh),0,y);
          if(progress)progress((y+hh)/h);
          if(y+hh===h){current=null;resolve(target)}
        }catch(err){reject(err);current=null}
      }
      function fallback(){
        let input;
        try{input=raw()}catch(err){reject(err);current=null;return}
        const table=psStudioColor(p);
        let y=0;
        function step(){
          if(id!==token)return;
          const hh=Math.min(h-y,Math.max(1,Math.floor(65000/w)));
          try{paint(psStudioProcess(input,w,h,p,{x:0,y,w,h:hh},table,pixels),y)}
          catch(error){current=null;reject(error);return}
          y+=hh;if(y<h)setTimeout(step,0);
        }
        setTimeout(step,0);
      }
      current={paint,fallback,reject};
      try{
        if(!worker)boot();
        const buffer=canvas===source?null:raw();
        worker.postMessage({buffer,p,w,h,id,pixels},buffer?[buffer.buffer]:[]);
        source=canvas;
      }catch{worker?.terminate();worker=source=null;fallback()}
    });
  }
  return {cancel,clear,render};
}
// One orientation and crop implementation for the filmstrip, detail and export.
function psStudioFrame(src,p,full=false,longSide=0,white=false){
  const sw=src.width,sh=src.height;
  const {q,w,h,ox,oy,ow,oh}=psStudioCropBounds(sw,sh,p,full);
  const scale=longSide>0?Math.min(1,longSide/Math.max(ow,oh)):1;
  if(!q&&!p.mirror&&!ox&&!oy&&ow===sw&&oh===sh&&scale===1&&!white)return src;
  const c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(ow*scale));c.height=Math.max(1,Math.round(oh*scale));
  const ctx=c.getContext("2d");
  if(white){ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height)}
  ctx.imageSmoothingQuality="high";
  ctx.scale(c.width/ow,c.height/oh);ctx.translate(w/2-ox,h/2-oy);ctx.scale(p.mirror?-1:1,1);
  ctx.rotate(q*Math.PI/2);ctx.drawImage(src,-sw/2,-sh/2);
  return c;
}
