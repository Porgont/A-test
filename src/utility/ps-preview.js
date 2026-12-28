/* 拖动预览专用合成器。主文档、历史和导出始终使用全分辨率像素。
   每次手势只上传一次静态背景、移动层、剪贴内容及前景。 */
function createPsDragRenderer(host){
  let gpu=null,failed=false;
  const canvas=document.createElement("canvas");
  canvas.className="ps-drag-preview";canvas.hidden=true;canvas.setAttribute("aria-hidden","true");
  host.after(canvas);
  function getGPU(){
    if(failed)return null;
    if(gpu)return gpu;
    let gl;
    try{
      gl=canvas.getContext("webgl2",{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,failIfMajorPerformanceCaveat:true});
      if(!gl)throw Error("WebGL2 unavailable");
      const program=gl.createProgram();
      function shader(kind,source){
        const s=gl.createShader(kind);
        gl.shaderSource(s,source);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(program,s);gl.deleteShader(s);
      }
      shader(gl.VERTEX_SHADER,`#version 300 es
        out vec2 uv;
        void main(){
          vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
          uv=vec2(v.x,1.0-v.y);
          gl_Position=vec4(v*2.0-1.0,0,1);
        }`);
      shader(gl.FRAGMENT_SHADER,`#version 300 es
        precision highp float;
        in vec2 uv;
        uniform sampler2D below,layer,clipContent,above;
        uniform vec2 delta;
        uniform float opacity;
        uniform int channels;
        out vec4 color;
        void main(){
          if(channels!=0){
            vec4 px=texture(below,uv);
            if(channels==1)px.rgb=px.rrr;
            else if(channels==2)px.rgb=px.ggg;
            else if(channels==4)px.rgb=px.bbb;
            else if(channels==3)px.b=0.;
            else if(channels==5)px.g=0.;
            else if(channels==6)px.r=0.;
            color=px;
            return;
          }
          vec2 p=uv-delta;
          vec4 base=texture(layer,p);
          if(any(lessThan(p,vec2(0)))||any(greaterThan(p,vec2(1))))base=vec4(0);
          vec4 clip=texture(clipContent,uv);
          vec4 group=(base*(1.0-clip.a)+clip*base.a)*opacity;
          vec4 background=group+texture(below,uv)*(1.0-group.a);
          vec4 front=texture(above,uv);
          color=front+background*(1.0-front.a);
        }`);
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);
      const delta=gl.getUniformLocation(program,"delta"),opacity=gl.getUniformLocation(program,"opacity");
      const names=["below","layer","clipContent","above"];
      names.forEach((name,i)=>gl.uniform1i(gl.getUniformLocation(program,name),i));
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
      gl.disable(gl.DITHER);
      gpu={gl,delta,opacity,channels:gl.getUniformLocation(program,"channels")};return gpu;
    }catch{
      failed=true;return null;
    }
  }
  let recover=null;
  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();gpu=null;failed=true;releaseChannels();recover?.()});
  canvas.addEventListener("webglcontextrestored",()=>{gpu=null;failed=false});
  // Project the viewport rather than uploading the full-resolution document.
  // Channel switches share the last source texture. An edit, a changed viewport
  // or a new document invalidates the key before it can be reused.
  let projected=null;
  function releaseChannels(){
    if(!projected)return;
    const {gl,texture,stage}=projected;projected=null;
    if(!gl.isContextLost())gl.deleteTexture(texture);
    stage.width=stage.height=1;
    if(!recover)canvas.width=canvas.height=1;
  }
  function project(source,epoch,mask,sx,sy,sw,sh,w,h,smooth){
    if(recover||!mask||mask===7||!w||!h)return null;
    const ctx=getGPU(),gl=ctx?.gl;
    if(!gl||gl.isContextLost())return null;
    const key=[epoch,sx,sy,sw,sh,w,h,smooth].join(",");
    try{
      if(!projected){
        const stage=document.createElement("canvas"),texture=gl.createTexture();
        if(!texture)return null;
        projected={stage,texture,gl,key:null};
        // The shared drag program has four samplers. Only the first one
        // contributes to a projection, but every unit must be complete.
        for(let i=3;i>=0;i--){
          gl.activeTexture(gl.TEXTURE0+i);
          gl.bindTexture(gl.TEXTURE_2D,texture);
        }
        for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.NEAREST);
        for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
      }
      const {stage}=projected;
      if(projected.key!==key){
        const width=Math.ceil(w),height=Math.ceil(h);
        for(const surface of [stage,canvas]){
          if(surface.height>height)surface.height=height;
          if(surface.width!==width)surface.width=width;
          if(surface.height!==height)surface.height=height;
        }
        const c=stage.getContext("2d");
        c.clearRect(0,0,width,height);c.imageSmoothingEnabled=smooth;c.imageSmoothingQuality="high";
        c.drawImage(source,sx,sy,sw,sh,0,0,w,h);
        if(gl.drawingBufferWidth!==width||gl.drawingBufferHeight!==height)throw Error("Viewport unavailable");
        gl.viewport(0,0,width,height);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,stage);
        if(gl.getError()!==gl.NO_ERROR)throw Error("Upload failed");
        projected.key=key;
      }
      gl.uniform1i(ctx.channels,mask);
      gl.drawArrays(gl.TRIANGLES,0,3);
      if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error("Projection failed");
      return canvas;
    }catch{releaseChannels();return null}
  }
  function start(images,w,h,alpha,useGPU){
    releaseChannels();
    const ctx=useGPU?getGPU():null,gl=ctx?.gl;
    const textures=[];
    let software=null,buffer=null,accelerated=!!gl,closed=false;
    if(accelerated){
      canvas.width=w;canvas.height=h;
      gl.uniform1i(ctx.channels,0);gl.viewport(0,0,w,h);
      for(let i=0;i<images.length;i++){
        const t=gl.createTexture();textures.push(t);
        gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,t);
        for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);
        for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,images[i]);
      }
      gl.uniform1f(ctx.opacity,alpha);
      accelerated=!gl.isContextLost()&&gl.getError()===gl.NO_ERROR;
    }
    let last=null;
    recover=()=>{accelerated=false;if(last&&!closed)draw(...last)};
    function draw(dx,dy){
      if(closed)return;
      last=[dx,dy];
      if(accelerated&&!gl.isContextLost()){
        gl.uniform2f(ctx.delta,dx,dy);
        gl.drawArrays(gl.TRIANGLES,0,3);
        canvas.hidden=false;
      }else{
        accelerated=false;canvas.hidden=true;
        if(!software){
          software=document.createElement("canvas");buffer=document.createElement("canvas");
          software.width=buffer.width=w;software.height=buffer.height=h;
          software.className=canvas.className;software.setAttribute("aria-hidden","true");canvas.after(software);
        }
        const c=software.getContext("2d"),b=buffer.getContext("2d");
        b.clearRect(0,0,w,h);b.drawImage(images[1],dx*w,dy*h);
        b.globalCompositeOperation="source-atop";b.drawImage(images[2],0,0);b.globalCompositeOperation="source-over";
        c.clearRect(0,0,w,h);c.drawImage(images[0],0,0);
        c.globalAlpha=alpha;c.drawImage(buffer,0,0);c.globalAlpha=1;c.drawImage(images[3],0,0);
      }
      host.style.visibility="hidden";
      return accelerated?"webgl2":"canvas2d";
    }
    function dispose(){
      if(closed)return;
      closed=true;recover=null;host.style.visibility="";canvas.hidden=true;
      for(const t of textures)gl.deleteTexture(t);
      if(gl)canvas.width=canvas.height=1;
      if(software){software.remove();software.width=buffer.width=1}
      for(const img of images)img.width=img.height=1;
    }
    return {draw,dispose};
  }
  return {start,project,releaseChannels,available:()=>!!getGPU()};
}

/* GPU previews share the same mesh and triangle order as the final raster.
   Source images belong to a transform session. Only their immutable sampling
   rectangle is uploaded. Picking, document history and export keep the
   high-resolution rasterizer, including its subpixel edge coverage. */
function createPsWarpPreview(makeCanvas){
  const view=makeCanvas(1,1);
  let state=null,failed=false,timer=0;
  view.addEventListener("webglcontextlost",e=>{e.preventDefault();state=null;failed=true});
  view.addEventListener("webglcontextrestored",()=>{state=null;failed=false});
  function init(){
    if(failed)return null;
    const gl=view.getContext("webgl2",{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,
      stencil:false,failIfMajorPerformanceCaveat:true});
    if(!gl){failed=true;return null}
    const program=gl.createProgram();
    const add=(type,source)=>{
      const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
      gl.attachShader(program,s);gl.deleteShader(s);
    };
    add(gl.VERTEX_SHADER,`#version 300 es
      layout(location=0) in vec4 vertex;
      out vec2 uv;
      void main(){gl_Position=vec4(vertex.xy,0.0,1.0);uv=vertex.zw;}`);
    add(gl.FRAGMENT_SHADER,`#version 300 es
      precision highp float;
      in vec2 uv;
      uniform sampler2D picture;
      out vec4 color;
      void main(){color=texture(picture,uv);}`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){gl.deleteProgram(program);failed=true;return null}
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.vertexAttribPointer(0,4,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(0);
    gl.disable(gl.DITHER);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    return state={gl,limit:Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)),
      sources:[],cost:0,div:0,vertices:null};
  }
  function drop(s){
    const item=s.sources.shift();s.gl.deleteTexture(item.texture);s.cost-=item.cost;
  }
  function release(){
    clearTimeout(timer);timer=0;
    if(!state)return;
    while(state.sources.length)drop(state);
    if(view.width!==1||view.height!==1)view.width=view.height=1;
  }
  function draw(t,{points,div},src,left,top,{x,y,w,h},coarse){
    if(failed||!src||div>254||!Number.isFinite(x+y+w+h)||w<=0||h<=0)return null;
    const ox=Math.floor(t.bx),oy=Math.floor(t.by),sx=ox-left,sy=oy-top;
    const sw=Math.ceil(t.bx+t.bw)-ox,sh=Math.ceil(t.by+t.bh)-oy;
    const budget=coarse?16000000:36000000,cost=sw*sh;
    if(!Number.isInteger(sx)||!Number.isInteger(sy)||sx<0||sy<0||sx+sw>src.width||sy+sh>src.height||
        cost>budget||sw<1||sh<1)return null;
    const s=state||init();if(!s||Math.max(sw,sh)>s.limit)return null;
    const {gl}=s;
    if(gl.isContextLost())return null;
    const size=Math.min(4096,s.limit);
    const scale=Math.min(1,Math.sqrt((coarse?1800000:4600000)/(w*h)),size/w,size/h);
    const rw=Math.ceil(w*scale),rh=Math.ceil(h*scale),near=t.interp==="nearest";
    clearTimeout(timer);timer=setTimeout(release,2500);
    if(view.width!==rw)view.width=rw;
    if(view.height!==rh)view.height=rh;
    if(gl.drawingBufferWidth!==rw||gl.drawingBufferHeight!==rh)return null;
    gl.viewport(0,0,rw,rh);
    const owner=t.warpSources;
    let item=owner&&s.sources.find(i=>i.src===src&&i.owner===owner&&i.x===sx&&i.y===sy&&i.w===sw&&i.h===sh);
    if(!item){
      while(s.sources.length>=4||s.cost+cost>budget)drop(s);
      const texture=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,texture);
      for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS,sx);gl.pixelStorei(gl.UNPACK_SKIP_ROWS,sy);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,sw,sh,0,gl.RGBA,gl.UNSIGNED_BYTE,src);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS,0);gl.pixelStorei(gl.UNPACK_SKIP_ROWS,0);
      if(gl.getError()!==gl.NO_ERROR){gl.deleteTexture(texture);return null}
      item={src,owner,x:sx,y:sy,w:sw,h:sh,cost,texture};
      s.sources.push(item);s.cost+=cost;
    }else gl.bindTexture(gl.TEXTURE_2D,item.texture);
    if(!near&&!item.mips&&scale<.85){gl.generateMipmap(gl.TEXTURE_2D);item.mips=true}
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,near?gl.NEAREST:gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,near?gl.NEAREST:item.mips?gl.LINEAR_MIPMAP_LINEAR:gl.LINEAR);
    if(s.div!==div){
      const order=new Uint16Array(div*div*6);let k=0;
      for(let j=0;j<div;j++)for(let i=0;i<div;i++){
        const a=j*(div+1)+i,b=a+1,c=a+div+2,d=c-1;
        order[k++]=a;order[k++]=b;order[k++]=c;order[k++]=a;order[k++]=c;order[k++]=d;
      }
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,order,gl.STATIC_DRAW);
      s.vertices=new Float32Array(points.length*4);s.div=div;
    }
    const v=s.vertices;let n=0;
    for(const p of points){
      v[n++]=2*(p.x-x)/w-1;v[n++]=1-2*(p.y-y)/h;
      v[n++]=(t.bx-ox+p.u*t.bw)/sw;v[n++]=(t.by-oy+p.v*t.bh)/sh;
    }
    gl.bufferData(gl.ARRAY_BUFFER,v,gl.STREAM_DRAW);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES,div*div*6,gl.UNSIGNED_SHORT,0);
    if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)return null;
    // Snapshot synchronously, before this drawing buffer is reused for a
    // layer mask or another layer in the same frame. No readPixels.
    const out=makeCanvas(rw,rh);out.getContext("2d").drawImage(view,0,0);
    return out;
  }
  function render(...args){
    try{return draw(...args)}
    catch{release();failed=true;return null}
  }
  return {render,release};
}
