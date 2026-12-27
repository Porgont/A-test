// Two locally trained 3x3 networks. The 16 hidden responses predict a
// luminance correction, with the same parameters on WebGL 2 and on the CPU.
const psDetailFilters=(()=>{
  const defs={
    aiDenoise:{name:"AI 降噪",detail:true,fields:[
      ["amount","强度",0,100,1,"%",75],["sigma","噪声水平",2,42,1,"",12],["color","减少颜色杂色",0,100,1,"%",95]
    ]},
    aiSharpen:{name:"AI 锐化",detail:true,fields:[
      ["amount","强度",0,160,1,"%",65],["protect","噪声保护",0,100,1,"%",45],["limit","光晕限制",1,64,1,"",24]
    ]}
  };
  function options(kind,p){
    const noise=kind==="aiDenoise";
    return {noise,weights:noise?psDetailModels.denoise:psDetailModels.sharpen,
      gain:Math.max(.12,Math.min(3,noise?p.sigma/14:1)),limit:noise?64:p.limit,
      amount:p.amount*.01,color:noise?p.color*.01:0,threshold:noise?0:p.protect*.12};
  }
  function cpu(o,w,h,s){
    const {gain,amount,color,threshold,limit}=o,weights=new Float32Array(o.weights.flat()),d=new Uint8ClampedArray(s);
    const row=w+2,y0=new Float32Array(row),y1=new Float32Array(row),y2=new Float32Array(row);
    function sample(a,y){
      let k=Math.min(Math.max(0,y),h-1)*w*4;
      for(let x=1;x<=w;x++,k+=4)a[x]=s[k]*.2126+s[k+1]*.7152+s[k+2]*.0722;
      a[0]=a[1];a[row-1]=a[row-2];
    }
    sample(y0,0);sample(y1,0);
    let a=y0,b=y1,c=y2;
    for(let y=0;y<h;y++){
      sample(c,y+1);
      for(let i=y*w*4,x=1;x<=w;x++,i+=4){
        if(!s[i+3])continue;
        const v=b[x],yA=a[x-1],yB=a[x],yC=a[x+1],yD=b[x-1],yE=b[x+1],yF=c[x-1],yG=c[x],yH=c[x+1];
        const v0=.5*(yA+yH)-v,v1=.5*(yB+yG)-v,v2=.5*(yC+yF)-v,v3=.5*(yD+yE)-v;
        const v4=.5*Math.abs(yA-yH),v5=.5*Math.abs(yB-yG),v6=.5*Math.abs(yC-yF),v7=.5*Math.abs(yD-yE);
        let delta=0;
        for(let j=0;j<160;j+=10){
          const offset=weights[j+8]*gain*32;
          const h0=v0*weights[j]+v1*weights[j+1]+v2*weights[j+2]+v3*weights[j+3]+
            v4*weights[j+4]+v5*weights[j+5]+v6*weights[j+6]+v7*weights[j+7]+offset;
          delta+=(Math.max(0,h0)-Math.max(0,offset))*weights[j+9];
        }
        if(threshold)delta*=Math.min(1,(Math.abs(v0)+Math.abs(v1)+Math.abs(v2)+Math.abs(v3))*.25/threshold);
        delta=Math.max(-limit,Math.min(limit,delta*amount));
        const mix=color?color*amount*gain*48/(gain*48+v4+v5+v6+v7):0;
        const u0=x>1?i-4:i,u1=x<w?i+4:i,u2=y?i-w*4:i,u3=y+1<h?i+w*4:i;
        for(let k=0;k<3;k++){
          const chroma=mix?((s[u0+k]+s[u1+k]+s[u2+k]+s[u3+k]-yB-yD-yE-yG)*.25-(s[i+k]-v)):0;
          d[i+k]=s[i+k]+delta+chroma*mix;
        }
      }
      const old=a;a=b;b=c;c=old;
    }
    return d;
  }
  let gpu=null,unavailable=false;
  function create(){
    const canvas=document.createElement("canvas");
    const gl=canvas.getContext("webgl2",{alpha:true,premultipliedAlpha:false,antialias:false,depth:false,stencil:false,failIfMajorPerformanceCaveat:true});
    if(!gl)return null;
    const program=gl.createProgram();
    function attach(type,body){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,"#version 300 es\nprecision highp float;\nprecision highp int;\n"+body);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER,"void main(){gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0,1);}");
    attach(gl.FRAGMENT_SHADER,`
      uniform highp sampler2D photo;
      uniform vec4 weightsA[16],weightsB[16],amounts;
      uniform vec2 bias[16];
      uniform float cap;
      uniform ivec2 start;
      out vec4 result;
      vec4 readAt(ivec2 p) {
        return texelFetch(photo,clamp(p,ivec2(0),textureSize(photo,0)-1),0)*255.;
      }
      float lum(vec4 c){return dot(c.rgb,vec3(.2126,.7152,.0722));}
      void main(){
        ivec2 p=ivec2(gl_FragCoord.xy)+start;
        vec4 ctr=readAt(p),n=readAt(p+ivec2(0,-1)),s=readAt(p+ivec2(0,1)),w=readAt(p+ivec2(-1,0)),e=readAt(p+ivec2(1,0));
        vec4 lo=vec4(lum(readAt(p-ivec2(1))),lum(n),lum(readAt(p+ivec2(1,-1))),lum(w));
        vec4 hi=vec4(lum(readAt(p+ivec2(1))),lum(s),lum(readAt(p+ivec2(-1,1))),lum(e));
        vec4 a=(lo+hi)*.5-lum(ctr),b=abs(lo-hi)*.5;
        float d=0.;
        for(int i=0;i<16;i++){
          float z=bias[i].x*amounts.x*32.;
          d+=(max(0.,dot(a,weightsA[i])+dot(b,weightsB[i])+z)-max(0.,z))*bias[i].y;
        }
        if(amounts.w>0.)d*=min(1.,dot(abs(a),vec4(.25))/amounts.w);
        d=clamp(d*amounts.y,-cap,cap);
        vec3 chroma=(n.rgb+s.rgb+w.rgb+e.rgb-lum(n)-lum(s)-lum(w)-lum(e))*.25-ctr.rgb+lum(ctr);
        float m=amounts.z*amounts.y*amounts.x*48./(amounts.x*48.+dot(b,vec4(1.)));
        result=(ctr.a>0.?vec4(ctr.rgb+d+m*chroma,ctr.a):ctr)/255.;
      }
    `);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);gl.disable(gl.DITHER);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    for(const name of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,name,gl.NEAREST);
    const loc=name=>gl.getUniformLocation(program,name);
    const tile=Math.min(1024,gl.getParameter(gl.MAX_TEXTURE_SIZE)-2);
    canvas.addEventListener("webglcontextlost",e=>{e.preventDefault();gpu=null;unavailable=true});
    canvas.addEventListener("webglcontextrestored",()=>{unavailable=false});
    return (o,w,h,src)=>{
      const s=new Uint8Array(src.buffer,src.byteOffset,src.byteLength);
      const d=new Uint8Array(s.length);
      canvas.width=Math.min(w,tile);canvas.height=Math.min(h,tile);
      if(gl.isContextLost()||!canvas.width||!canvas.height)throw Error("GPU lost");
      gl.uniform4fv(loc("weightsA[0]"),o.weights.flatMap(a=>a.slice(0,4)));
      gl.uniform4fv(loc("weightsB[0]"),o.weights.flatMap(a=>a.slice(4,8)));
      gl.uniform2fv(loc("bias[0]"),o.weights.flatMap(a=>a.slice(8)));
      gl.uniform4f(loc("amounts"),o.gain,o.amount,o.color,o.threshold);gl.uniform1f(loc("cap"),o.limit);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH,w);gl.pixelStorei(gl.PACK_ROW_LENGTH,w);
      for(let y=0;y<h;y+=tile)for(let x=0;x<w;x+=tile){
        const a=Math.max(0,x-1),b=Math.max(0,y-1),tw=Math.min(w-x,tile),th=Math.min(h-y,tile);
        const sw=Math.min(w,x+tw+1)-a,sh=Math.min(h,y+th+1)-b;
        gl.pixelStorei(gl.UNPACK_SKIP_PIXELS,a);gl.pixelStorei(gl.UNPACK_SKIP_ROWS,b);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,sw,sh,0,gl.RGBA,gl.UNSIGNED_BYTE,s);
        gl.uniform2i(loc("start"),x-a,y-b);gl.viewport(0,0,tw,th);gl.drawArrays(gl.TRIANGLES,0,3);
        gl.pixelStorei(gl.PACK_SKIP_PIXELS,x);gl.pixelStorei(gl.PACK_SKIP_ROWS,y);
        gl.readPixels(0,0,tw,th,gl.RGBA,gl.UNSIGNED_BYTE,d);
        if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error("GPU readback failed");
      }
      return new Uint8ClampedArray(d.buffer);
    };
  }
  function apply(kind,p,w,h,src,useGpu=true){
    const o=options(kind,p);
    if(!o.amount)return new Uint8ClampedArray(src);
    if(useGpu&&!unavailable&&w*h>=16384){
      try{
        gpu??=create();
        if(gpu){
          const result=gpu(o,w,h,src);apply.backend="webgl2";return result;
        }
        unavailable=true;
      }catch{gpu=null;unavailable=true}
    }
    apply.backend="cpu";return cpu(o,w,h,src);
  }
  return {defs,apply};
})();
