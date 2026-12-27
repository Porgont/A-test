// Pixel geometry for the interactive filters. All control points and brush
// tracks use normalized coordinates so smart filters can replay at any size.
const psSpatialFilters=(()=>{
  const defs={
    liquify:{name:"液化",fields:[
      ["size","画笔大小",2,2400,1," px",140],["pressure","压力",1,100,1,"%",70],
      ["density","浓度",0,100,1,"%",55],["rate","速率",1,100,1,"%",32],
      ["mask","冻结区域",0,1,1,"",1,["隐藏","显示"]],["grid","网格",0,2,1,"",0,["关闭","稀疏","密集"]]
    ]},
    vanishing:{name:"消失点",fields:[
      ["columns","网格列数",2,32,1,"",10],["rows","网格行数",2,32,1,"",8],
      ["size","画笔大小",2,1800,1," px",64],["opacity","不透明度",1,100,1,"%",100],
      ["hard","硬度",0,100,1,"%",65],["grid","显示网格",0,1,1,"",1,["关闭","显示"]]
    ]}
  };
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const point=v=>Array.isArray(v)&&v.length>=2&&Number.isFinite(v[0])&&Number.isFinite(v[1]);
  const valid=arr=>Array.isArray(arr)?arr:[];
  const helpers={
    liquify:[
      ["push","向前变形","沿拖动方向推动像素，按住 Alt 反向推动"],
      ["restore","重建","涂过变形区域，逐步恢复原貌"],
      ["twirl","旋转","按住或拖动旋转，Alt 切换方向"],
      ["pinch","褶皱","将画笔范围内的像素拉向中心"],
      ["bloat","膨胀","将画笔范围内的像素向外推开"],
      ["freeze","冻结","涂红需要保护的区域"],
      ["thaw","解冻","擦除冻结蒙版"]
    ],
    vanishing:[
      ["plane","创建平面","沿同一平面依次点击四个角，拖动角点可校准透视"],
      ["source","取样","在透视网格内选择仿制源点"],
      ["stamp","仿制图章","先按 Alt 点击或用取样工具指定源点，再在平面内涂抹"],
      ["paint","画笔","用前景色在透视平面上绘制"]
    ]
  };
  function tools(kind){return helpers[kind]||window.PsOptics.tools(kind)}
  function field(w,h){
    const gx=Math.max(2,Math.round(w*Math.min(1,640/Math.max(w,h))))+1;
    const gy=Math.max(2,Math.round(h*Math.min(1,640/Math.max(w,h))))+1;
    return {gx,gy,aspect:h/w,data:new Float32Array(gx*gy*2),frozen:new Float32Array(gx*gy)};
  }
  function warpDab(f,s,u,v,dx,dy){
    const {gx,gy,data,frozen,aspect}=f,r=clamp(s.r,.0001,4);
    const x0=Math.max(0,Math.floor((u-r)*(gx-1))),x1=Math.min(gx-1,Math.ceil((u+r)*(gx-1)));
    const y0=Math.max(0,Math.floor((v-r/aspect)*(gy-1))),y1=Math.min(gy-1,Math.ceil((v+r/aspect)*(gy-1)));
    const strength=clamp(s.strength),reverse=s.reverse?-1:1,flow=clamp(s.rate),feather=Math.max(.08,1-.9*clamp(s.density));
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const xx=x/(gx-1)-u,yy=(y/(gy-1)-v)*aspect,d2=(xx*xx+yy*yy)/(r*r);
      if(d2>=1)continue;
      const i=y*gx+x,t=clamp((1-Math.sqrt(d2))/feather),alpha=strength*t*t*(3-2*t);
      if(s.type==="freeze"||s.type==="thaw"){
        // Pressure controls displacement. A mask's solid core always protects
        // completely, even at the default (70%) deformation pressure.
        const coverage=t*t*(3-2*t);
        frozen[i]=s.type==="freeze"?Math.min(1,frozen[i]+coverage):Math.max(0,frozen[i]-coverage);continue;
      }
      const a=alpha*(1-frozen[i]),k=2*i;
      if(s.type==="restore"){data[k]*=1-a;data[k+1]*=1-a;continue}
      let mx=0,my=0;
      if(s.type==="push"){mx=dx*a*reverse;my=dy*a*reverse}
      else if(s.type==="twirl"){
        const angle=-a*reverse*flow*.42,c=1-Math.cos(angle),sn=Math.sin(angle);
        mx=c*xx+sn*yy;my=(c*yy-sn*xx)/aspect;
      }else{
        const m=(s.type==="bloat"?1:-1)*a*reverse*flow*.42;
        mx=xx*m;my=yy*m/aspect;
      }
      data[k]=clamp(data[k]-mx,-1,1);data[k+1]=clamp(data[k+1]-my,-1,1);
    }
  }
  function warpStroke(f,s,from=0){
    if(!helpers.liquify.some(t=>t[0]===s?.type)||![s.r,s.strength,s.rate,s.density].every(Number.isFinite))return;
    const pts=valid(s.points);
    for(let i=from;i<pts.length;i++){
      const b=pts[i],a=pts[i-1]||b;if(!point(a)||!point(b))continue;
      const dx=b[0]-a[0],dy=b[1]-a[1];
      const n=Math.ceil(clamp(Math.hypot(dx,dy*f.aspect)/Math.max(.001,s.r*.23),1,128));
      for(let t=1;t<=n;t++)warpDab(f,s,a[0]+dx*t/n,a[1]+dy*t/n,dx/n,dy/n);
    }
  }
  let cache=null;
  function buildField(p,w,h){
    const strokes=valid(p.strokes);
    if(cache&&cache.strokes===strokes&&cache.w===w&&cache.h===h&&cache.length<=strokes.length){
      if(cache.length&&strokes[cache.length-1]===cache.last){
        warpStroke(cache.field,cache.last,cache.count);
        for(let j=cache.length;j<strokes.length;j++)warpStroke(cache.field,strokes[j]);
        cache.length=strokes.length;cache.last=strokes.at(-1);cache.count=valid(cache.last?.points).length;
        return cache.field;
      }
    }
    const f=field(w,h);
    for(const s of strokes)warpStroke(f,s);
    cache={field:f,strokes,w,h,length:strokes.length,last:strokes.at(-1),count:valid(strokes.at(-1)?.points).length};
    return f;
  }
  function sample(src,out,k,w,h,x,y){
    x=clamp(x,0,w-1);y=clamp(y,0,h-1);
    const ix=x|0,iy=y|0,a=(iy*w+ix)*4,b=ix<w-1?a+4:a,c=iy<h-1?a+4*w:a,d=b+c-a;
    const dx=x-ix,dy=y-iy;
    let fa=(1-dx)*(1-dy),fb=dx*(1-dy),fc=(1-dx)*dy,fd=dx*dy;
    if((src[a+3]&src[b+3]&src[c+3]&src[d+3])!==255){
      fa*=src[a+3];fb*=src[b+3];fc*=src[c+3];fd*=src[d+3];
      const alpha=fa+fb+fc+fd;
      out[k+3]=alpha;
      if(alpha<.5){out[k]=out[k+1]=out[k+2]=0;return}
      fa/=alpha;fb/=alpha;fc/=alpha;fd/=alpha;
    }else out[k+3]=255;
    for(let i=0;i<3;i++)out[k+i]=fa*src[a+i]+fb*src[b+i]+fc*src[c+i]+fd*src[d+i];
  }
  function warp(p,w,h,src){
    const {gx,gy,data}=buildField(p,w,h),out=new Uint8ClampedArray(src);
    for(let y=0;y<h;y++){
      const gy0=(y+.5)*(gy-1)/h,my=gy0|0,fy=gy0-my;
      for(let x=0;x<w;x++){
        const gx0=(x+.5)*(gx-1)/w,mx=gx0|0,fx=gx0-mx;
        const i=2*(my*gx+mx),j=i+2*gx;
        const dx=(1-fy)*((1-fx)*data[i]+fx*data[i+2])+fy*((1-fx)*data[j]+fx*data[j+2]);
        const dy=(1-fy)*((1-fx)*data[i+1]+fx*data[i+3])+fy*((1-fx)*data[j+1]+fx*data[j+3]);
        if(dx||dy)sample(src,out,4*(y*w+x),w,h,x+w*dx,y+h*dy);
      }
    }
    return out;
  }

  // A homography maps the unit square onto the four marked corners. All brush
  // samples live on the unit square, not in a screen-space rectangle.
  function project(m,x,y){
    const z=m[6]*x+m[7]*y+m[8];
    return [(m[0]*x+m[1]*y+m[2])/z,(m[3]*x+m[4]*y+m[5])/z];
  }
  function planeOf(p){
    const pts=valid(p.plane);if(pts.length!==4||!pts.every(point))return null;
    let sign=0;
    for(let i=0;i<4;i++){
      const a=pts[i],b=pts[(i+1)%4],c=pts[(i+2)%4];
      const z=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);
      if(!Number.isFinite(z)||Math.abs(z)<1e-6||sign&&Math.sign(z)!==sign)return null;
      sign=Math.sign(z);
    }
    const [[ax,ay],[bx,by],[cx,cy],[dx,dy]]=pts;
    const u=bx-cx,v=dx-cx,q=by-cy,r=dy-cy,s=ax-bx+cx-dx,t=ay-by+cy-dy;
    const det=u*r-q*v,g=(s*r-t*v)/det,h=(u*t-s*q)/det;
    const a=bx-ax+g*bx,b=dx-ax+h*dx,c=ax,d=by-ay+g*by,e=dy-ay+h*dy,f=ay;
    const forward=[a,b,c,d,e,f,g,h,1];
    const inverse=[e-f*h,c*h-b,b*f-c*e,f*g-d,a-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d];
    return forward.every(Number.isFinite)&&inverse.every(Number.isFinite)?{forward,inverse}:null;
  }
  function inside(v){return v[0]>=0&&v[0]<=1&&v[1]>=0&&v[1]<=1}
  function stamp(p,w,h,src){
    const m=planeOf(p),out=new Uint8ClampedArray(src);
    if(!m)return out;
    const color=new Uint8ClampedArray(4);
    for(const s of valid(p.strokes)){
      if(!s||!["paint","stamp"].includes(s.type)||!Number.isFinite(s.r)||!Number.isFinite(s.hard)||!Number.isFinite(s.opacity))continue;
      const clone=s.type==="stamp",pts=valid(s.points);
      if(!point(pts[0])||clone&&!point(s.source)||!clone&&!Array.isArray(s.rgb))continue;
      const rx=clamp(s.r,.0005,1),ry=rx*clamp(s.ratio||1,.1,10);
      const feather=Math.max(.03,1-clamp(s.hard)),opacity=clamp(s.opacity);
      const ox=clone?s.source[0]-pts[0][0]:0,oy=clone?s.source[1]-pts[0][1]:0;
      const blocks=new Map();
      // Cache only the pixels in touched 64-pixel blocks. Overlapping dabs
      // cannot pile up opacity or read back their own cloned pixels.
      const dab=(u,v)=>{
        const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>project(m.forward,clamp(u+x*rx),clamp(v+y*ry)));
        const left=Math.max(0,Math.floor(Math.min(...corners.map(a=>a[0]))*w)),right=Math.min(w,Math.ceil(Math.max(...corners.map(a=>a[0]))*w));
        const top=Math.max(0,Math.floor(Math.min(...corners.map(a=>a[1]))*h)),bottom=Math.min(h,Math.ceil(Math.max(...corners.map(a=>a[1]))*h));
        for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
          const xy=project(m.inverse,(x+.5)/w,(y+.5)/h);if(!inside(xy))continue;
          const dx=(xy[0]-u)/rx,dy=(xy[1]-v)/ry,l=dx*dx+dy*dy;if(l>=1)continue;
          const id=(y>>6)*65536+(x>>6);let tile=blocks.get(id);
          if(!tile){tile=new Uint8Array(4096);blocks.set(id,tile)}
          const k=(y&63)*64+(x&63);
          tile[k]=Math.max(tile[k],Math.round(255*opacity*clamp((1-Math.sqrt(l))/feather)));
        }
      };
      for(let i=0;i<pts.length;i++){
        const a=pts[i-1]||pts[i],b=pts[i];if(!point(a)||!point(b))continue;
        const n=Math.ceil(clamp(Math.hypot((a[0]-b[0])/rx,(a[1]-b[1])/ry)*3,1,256));
        for(let q=1;q<=n;q++)dab(a[0]+(b[0]-a[0])*q/n,a[1]+(b[1]-a[1])*q/n);
      }
      if(!clone){for(let k=0;k<3;k++)color[k]=s.rgb[k];color[3]=255}
      for(const [id,tile] of blocks)for(let i=0;i<4096;i++){
        if(!tile[i])continue;
        const x=(id%65536)*64+(i&63),y=Math.floor(id/65536)*64+(i>>6),k=(y*w+x)*4;
        if(clone){
          const [u,v]=project(m.inverse,(x+.5)/w,(y+.5)/h);
          if(!inside([u+ox,v+oy]))continue;
          const [sx,sy]=project(m.forward,u+ox,v+oy);
          sample(src,color,0,w,h,sx*w-.5,sy*h-.5);
        }
        const a=tile[i]*color[3]/65025,alpha=a+out[k+3]/255*(1-a);
        if(!alpha)continue;
        for(let z=0;z<3;z++)out[k+z]+=(color[z]-out[k+z])*a/alpha;
        out[k+3]=alpha*255;
      }
    }
    return out;
  }

  function gesture(kind,p,tool,e){
    if(!defs[kind])return window.PsOptics.gesture(kind,p,tool,e);
    const {x,y,phase,w,h,px,start}=e,down=phase==="down";
    if(!down&&phase!=="move")return false;
    if(kind==="liquify"){
      p.strokes??=[];
      if(down){
        p.strokes.push({type:tool,strength:p.pressure/100,density:p.density/100,reverse:e.alt,rate:p.rate/100,
          r:p.size/(2*e.width),points:[[x,y]]});return true;
      }
      const s=p.strokes.at(-1);
      if(!s||s.type!==tool||s.points.length>=12000)return false;
      const prev=s.points.at(-1);
      if(tool!=="twirl"&&tool!=="pinch"&&tool!=="bloat"&&Math.hypot((prev[0]-x)*w,(prev[1]-y)*h)<.16*px)return false;
      s.points.push([x,y]);return true;
    }
    p.plane??=[];
    if(tool==="plane"){
      const old=valid(start.plane);
      let index=old.findIndex(a=>point(a)&&Math.hypot((a[0]-e.sx)*w,(a[1]-e.sy)*h)<12*px);
      if(index<0&&old.length<4)index=old.length;
      if(index>=0){p.plane[index]=[x,y];return true}
      if(!down&&planeOf(start)){
        const minX=Math.min(...old.map(a=>a[0])),maxX=Math.max(...old.map(a=>a[0]));
        const minY=Math.min(...old.map(a=>a[1])),maxY=Math.max(...old.map(a=>a[1]));
        p.plane=old.map(([u,v])=>[u+clamp(x-e.sx,-minX,1-maxX),v+clamp(y-e.sy,-minY,1-maxY)]);return true;
      }
      return false;
    }
    const m=planeOf(p);if(!m)return false;
    const q=project(m.inverse,x,y);if(!inside(q))return false;
    if(tool==="source"||e.alt){p.source=q;return true}
    if(tool==="stamp"&&!point(p.source))return false;
    if(down){
      const at=project(m.forward,.5,.5);
      const length=(u,v)=>{const b=project(m.forward,u,v);return Math.hypot((b[0]-at[0])*e.width,(b[1]-at[1])*e.height)*100};
      const sx=Math.max(1,length(.51,.5)),sy=Math.max(1,length(.5,.51));
      (p.strokes??=[]).push({type:tool,source:p.source,r:p.size/(2*sx),ratio:sx/sy,rgb:e.rgb,
        hard:p.hard/100,opacity:p.opacity/100,points:[q]});return true;
    }
    if(p.strokes?.length>valid(start.strokes).length&&p.strokes.at(-1).points.length<12000){
      p.strokes.at(-1).points.push(q);return true;
    }
    return false;
  }
  function draw(kind,p,c,w,h,tool,px=1){
    if(!defs[kind])return window.PsOptics.draw(kind,p,c,w,h,tool,px);
    c.save();c.lineWidth=px;c.strokeStyle="#72d2ff";
    if(kind==="liquify"){
      const {gx,gy,frozen,data}=buildField(p,w,h);
      if(p.mask&&frozen.some(q=>q)){
        const mask=document.createElement("canvas");mask.width=gx;mask.height=gy;
        const mc=mask.getContext("2d"),m=mc.createImageData(gx,gy);
        for(let i=0;i<frozen.length;i++){m.data[4*i]=244;m.data[4*i+1]=44;m.data[4*i+2]=60;m.data[4*i+3]=frozen[i]*155}
        mc.putImageData(m,0,0);c.drawImage(mask,0,0,w,h);
      }
      if(p.grid){
        const step=Math.max(4,Math.round(Math.max(gx,gy)/(p.grid===1?14:32)));
        c.beginPath();c.strokeStyle="rgba(69,174,252,.88)";
        const grid=(x,y,move)=>{
          const j=2*(y*gx+x);
          c[move?"moveTo":"lineTo"]((x/(gx-1)-data[j])*w,(y/(gy-1)-data[j+1])*h);
        };
        for(let x=0;x<gx;x+=step)for(let y=0;y<gy;y++)grid(x,y,!y);
        for(let y=0;y<gy;y+=step)for(let x=0;x<gx;x++)grid(x,y,!x);
        c.stroke();
      }
    }else{
      const m=planeOf(p),pts=valid(p.plane),line=(a,b)=>{c.moveTo(a[0]*w,a[1]*h);c.lineTo(b[0]*w,b[1]*h)};
      c.beginPath();
      if(m&&p.grid){
        for(let j=1;j<p.columns;j++)line(project(m.forward,j/p.columns,0),project(m.forward,j/p.columns,1));
        for(let j=1;j<p.rows;j++)line(project(m.forward,0,j/p.rows),project(m.forward,1,j/p.rows));
      }
      for(let i=1;i<pts.length;i++)line(pts[i-1],pts[i]);
      if(pts.length===4)line(pts[3],pts[0]);
      c.lineWidth=2.4*px;c.strokeStyle="rgba(10,20,40,.55)";c.stroke();
      c.lineWidth=px;c.strokeStyle=pts.length===4&&!m?"#ff5a52":"#59baff";c.stroke();
      for(const a of pts){
        c.fillStyle="#fff";c.fillRect(a[0]*w-4*px,a[1]*h-4*px,8*px,8*px);
        c.strokeRect(a[0]*w-4*px,a[1]*h-4*px,8*px,8*px);
      }
      if(m&&point(p.source)){
        const [x,y]=project(m.forward,...p.source);
        c.translate(x*w,y*h);c.beginPath();c.arc(0,0,9*px,0,Math.PI*2);
        c.moveTo(-13*px,0);c.lineTo(13*px,0);c.moveTo(0,-13*px);c.lineTo(0,13*px);
        c.lineWidth=3*px;c.strokeStyle="#000";c.stroke();c.lineWidth=1.5*px;c.strokeStyle="#ffe159";c.stroke();
      }
    }
    c.restore();
  }
  function apply(kind,p,w,h,src){
    if(kind==="liquify")return warp(p,w,h,src);
    if(kind==="vanishing")return stamp(p,w,h,src);
    return window.PsOptics.apply(kind,p,w,h,src);
  }
  function ready(kind,p){
    return kind==="liquify"?valid(p.strokes).some(s=>s.type!=="freeze"&&s.type!=="thaw"&&(s.type!=="push"||s.points?.length>1)):
      kind==="vanishing"?!!(planeOf(p)&&p.strokes?.length):true;
  }
  // Keep the source on the GPU throughout a drag. Interpolate both the
  // displacement and the premultiplied color explicitly, so transparent edges
  // match the CPU sampler without requiring any float-filtering extensions.
  function previewWarp(canvas,w,h,src,onLoss,scope){
    const gl=canvas.getContext("webgl2",{alpha:true,premultipliedAlpha:false,antialias:false,depth:false,stencil:false,preserveDrawingBuffer:true});
    if(!gl)return null;
    const textures=[],program=gl.createProgram();
    function dispose(){
      canvas.removeEventListener("webglcontextlost",lost);
      for(const t of textures)gl.deleteTexture(t);
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
    function lost(e){e.preventDefault();onLoss()}
    canvas.addEventListener("webglcontextlost",lost);
    function compile(type,code){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,code);gl.compileShader(shader);
      const ok=gl.getShaderParameter(shader,gl.COMPILE_STATUS);
      if(ok)gl.attachShader(program,shader);
      gl.deleteShader(shader);
      if(!ok)throw Error("Shader compilation failed");
    }
    function texture(unit,loc){
      const t=gl.createTexture();textures.push(t);gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);
      for(const id of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,id,gl.NEAREST);
      for(const id of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,id,gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(program,loc),unit);
    }
    try{
      compile(gl.VERTEX_SHADER,`#version 300 es
      void main(){
        vec2 p=vec2(float((gl_VertexID << 1) & 2),float(gl_VertexID & 2));
        gl_Position=vec4(p*2.-1.,0.,1.);
      }`);
      compile(gl.FRAGMENT_SHADER,`#version 300 es
      precision highp float;
      uniform highp sampler2D imageData;
      uniform highp sampler2D displacement;
      uniform highp sampler2D coverage;
      uniform bool masked,locked;
      uniform int component;
      out vec4 color;
      vec4 pixel(ivec2 k){
        vec4 t=texelFetch(imageData,k,0);
        return vec4(t.rgb*t.a,t.a);
      }
      void main(){
        ivec2 size=textureSize(imageData,0);
        vec2 p=vec2(gl_FragCoord.x,float(size.y)-gl_FragCoord.y);
        vec2 q=(p/vec2(size))*vec2(textureSize(displacement,0)-1);
        ivec2 j=ivec2(q);vec2 f=fract(q);
        vec2 d=mix(mix(texelFetch(displacement,j,0).xy,texelFetch(displacement,j+ivec2(1,0),0).xy,f.x),
                   mix(texelFetch(displacement,j+ivec2(0,1),0).xy,texelFetch(displacement,j+ivec2(1),0).xy,f.x),f.y);
        vec2 x=clamp(p-0.5+d*vec2(size),vec2(0.),vec2(size-1));
        ivec2 a=ivec2(x),b=min(a+1,size-1);vec2 t=fract(x);
        vec4 c=mix(mix(pixel(a),pixel(ivec2(b.x,a.y)),t.x),mix(pixel(ivec2(a.x,b.y)),pixel(b),t.x),t.y);
        vec4 result=c.a>0.?vec4(c.rgb/c.a,c.a):vec4(0.);
        if(masked||locked||component>=0){
          vec4 old=texelFetch(imageData,ivec2(p),0);
          float m=masked?texelFetch(coverage,ivec2(p),0).r:1.;
          if(component>=0){
            if(old.a>0.)old[component]=mix(old[component],result[component],m);
            result=old;
          }else{
            vec4 v=mix(vec4(old.rgb*old.a,old.a),c,m);
            result=vec4(v.a>0.?v.rgb/v.a:old.rgb,locked?old.a:v.a);
          }
        }
        color=floor(clamp(result,0.,1.)*255.+.5)/255.;
      }`);
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error("Shader link failed");
      gl.useProgram(program);gl.disable(gl.DITHER);gl.viewport(0,0,w,h);
      texture(0,"imageData");gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,src);
      texture(2,"coverage");
      gl.uniform1i(gl.getUniformLocation(program,"masked"),scope?.alpha?1:0);
      gl.uniform1i(gl.getUniformLocation(program,"locked"),scope?.lock?1:0);
      gl.uniform1i(gl.getUniformLocation(program,"component"),scope?.channel??-1);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,scope?.alpha?w:1,scope?.alpha?h:1,0,gl.RED,gl.UNSIGNED_BYTE,scope?.alpha||new Uint8Array([255]));
      const {gx,gy}=field(w,h);
      texture(1,"displacement");gl.texStorage2D(gl.TEXTURE_2D,1,gl.RG32F,gx,gy);
      if(gl.getError()!==gl.NO_ERROR)throw Error("Texture not supported");
      return {paint(p){
        if(gl.isContextLost())return false;
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gx,gy,gl.RG,gl.FLOAT,buildField(p,w,h).data);
        gl.drawArrays(gl.TRIANGLES,0,3);return !gl.isContextLost();
      },dispose};
    }catch{dispose();return null}
  }
  return {defs,tools,gesture,draw,apply,planeOf,ready,previewWarp,reset(){cache=null}};
})();
