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
        out vec4 color;
        void main(){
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
      gpu={gl,delta,opacity};return gpu;
    }catch{
      failed=true;return null;
    }
  }
  let recover=null;
  canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();gpu=null;failed=true;recover?.()});
  canvas.addEventListener("webglcontextrestored",()=>{gpu=null;failed=false});
  function start(images,w,h,alpha,useGPU){
    const ctx=useGPU?getGPU():null,gl=ctx?.gl;
    const textures=[];
    let software=null,buffer=null,accelerated=!!gl,closed=false;
    if(accelerated){
      canvas.width=w;canvas.height=h;
      gl.viewport(0,0,w,h);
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
  return {start,available:()=>!!getGPU()};
}
