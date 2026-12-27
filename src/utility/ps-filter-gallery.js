// Creative filters shared by the regular, smart and gallery preview paths.
(function(){
  "use strict";
  const slider=(name,label,min,max,value,unit="",step=1)=>[name,label,min,max,step,unit,value];
  const choice=(name,label,items,value=0)=>[name,label,0,items.length-1,1,"",value,items];
  const radius=(v=5,max=100)=>slider("radius","半径",1,max,v," px");
  const size=(v=12)=>slider("size","大小",2,200,v," px");
  const amount=(v=60,max=100)=>slider("amount","强度",0,max,v,"%");
  const angle=slider("angle","角度",-180,180,0,"°");
  const threshold=slider("threshold","阈值",1,255,32);
  const center=[slider("x","中心 X",0,100,50,"%",.1),slider("y","中心 Y",0,100,50,"%",.1)];
  const levels=slider("levels","色阶数",2,24,6);
  const brush=slider("width","描边宽度",1,10,2," px");
  const cell=slider("size","单元格大小",2,200,14," px");
  const spread=slider("spread","范围",1,150,45,"%");
  const filter=(name,...fields)=>({name,fields,detail:true});
  const defs={
    traceContour:filter("等高线",slider("level","色阶",0,255,128),choice("side","边缘",["较低","较高"])),
    diffuse:filter("扩散",choice("mode","模式",["正常","变暗优先","变亮优先","各向异性"]),radius(2,12)),
    tiles:filter("拼贴",size(36),slider("shift","最大位移",0,80,22,"%")),
    extrude:filter("凸出",size(24),slider("depth","深度",1,90,40,"%"),choice("form","类型",["块","金字塔"])),
    oilPaint:filter("油画",radius(4,18),slider("detail","细节",3,16,7),slider("shine","光泽",0,100,26,"%")),
    glowingEdges:filter("照亮边缘",brush,slider("brightness","亮度",1,12,5)),
    average:filter("平均"),blur:filter("模糊"),blurMore:filter("进一步模糊"),
    lensBlur:filter("镜头模糊",radius(7,80),slider("blades","光圈叶片",3,9,6),slider("brightness","高光亮度",0,100,15,"%")),
    shapeBlur:filter("形状模糊",radius(6,80),choice("shape","形状",["菱形","十字形","圆形","星形"])),
    smartBlur:filter("特殊模糊",radius(5,80),threshold,choice("mode","模式",["正常","仅限边缘","叠加边缘"])),
    surfaceBlur:filter("表面模糊",radius(8,100),threshold),
    fieldBlur:filter("场景模糊",radius(15,160),...center,spread,slider("focus","中心模糊",0,160,0," px")),
    irisBlur:filter("光圈模糊",radius(14,160),...center,spread,slider("aspect","纵横比",25,300,135,"%"),angle),
    tiltShift:filter("移轴模糊",radius(12,160),...center,spread,angle),
    pathBlur:filter("路径模糊",slider("distance","距离",1,500,42," px"),angle,slider("bend","弯曲",-100,100,28,"%")),
    spinBlur:filter("旋转模糊",slider("angle","模糊角度",1,360,24,"°"),...center,spread),
    polar:filter("极坐标",choice("mode","转换",["平面坐标到极坐标","极坐标到平面坐标"])),
    shear:filter("切变",slider("amount","偏移量",-100,100,18,"%"),slider("waves","周期",1,12,1),choice("edge","未定义区域",["重复边缘像素","绕回"])),
    zigzag:filter("水波",slider("amount","数量",-100,100,34,"%"),slider("ridges","起伏",1,30,6),choice("mode","样式",["水池波纹","从中心向外","围绕中心"])),
    displace:filter("置换",slider("dx","水平比例",-160,160,12," px"),slider("dy","垂直比例",-160,160,8," px"),choice("source","置换源",["图像亮度","红色与绿色通道"])),
    glass:filter("玻璃",slider("distortion","扭曲",1,30,8," px"),size(9)),
    oceanRipple:filter("海洋波纹",size(12),slider("distortion","波纹强度",1,28,5," px")),
    diffuseGlow:filter("扩散亮光",radius(8,64),amount(65)),
    sharpenEdges:filter("锐化边缘",amount(140,500),threshold),
    sharpenMore:filter("进一步锐化"),
    ntsc:filter("NTSC 颜色"),
    deinterlace:filter("逐行",choice("parity","消除",["奇数行","偶数行"]),choice("method","创建方法",["插值法","复制"])),
    crystallize:filter("晶格化",cell),
    facet:filter("彩块化",radius(4,24),levels),
    fragment:filter("碎片",radius(4,50)),
    mezzotint:filter("铜版雕刻",choice("type","类型",["细点","粗点","短线","长线","颗粒"]),choice("mono","颜色",["彩色","黑白"])),
    fibers:filter("纤维",slider("variance","差异",1,64,20),slider("strength","强度",1,64,18)),
    lighting:filter("光照效果",...center,spread,slider("brightness","亮度",-100,200,75,"%"),slider("ambient","环境光",0,150,60,"%")),
    despeckle:filter("去斑"),
    customKernel:filter("自定",...Array.from({length:9},(_,i)=>slider("k"+i,"系数 "+(i+1),-99,99,[0,-1,0,-1,5,-1,0,-1,0][i])),slider("scale","缩放",1,255,1),slider("offset","补偿",-255,255,0)),
    hsbHsl:filter("HSB/HSL",choice("from","输入模式",["RGB","HSB","HSL"]),choice("to","输出模式",["RGB","HSB","HSL"],1)),
    cutout:filter("木刻",levels,radius(3,15)),posterEdges:filter("海报边缘",levels,brush,amount(75)),
    coloredPencil:filter("彩色铅笔",brush,amount(80)),watercolor:filter("水彩",radius(5,20),levels,amount(65)),
    filmGrain:filter("胶片颗粒",amount(36),slider("highlights","高光",0,100,45,"%")),
    stamp:filter("图章",slider("level","明暗平衡",0,255,128),radius(2,12)),
    photocopy:filter("影印",brush,amount(65)),halfPattern:filter("半调图案",size(8),choice("pattern","图案",["圆点","直线","同心圆"])),
    stainedGlass:filter("染色玻璃",cell,slider("border","边框宽度",1,12,2," px")),
    patchwork:filter("拼缀图",cell,slider("depth","凸现",0,100,42,"%")),
    textureGrain:filter("颗粒",amount(48),choice("mode","类型",["常规","水平","垂直"])),
    crosshatch:filter("阴影线",size(6),amount(60)),accentEdges:filter("强化的边缘",brush,amount(70)),
    inkOutline:filter("墨水轮廓",brush,amount(65))
  };
  const creative=[
    ["artistic","艺术效果",["cutout","coloredPencil","filmGrain","posterEdges","watercolor"]],
    ["strokes","画笔描边",["accentEdges","crosshatch","inkOutline"]],
    ["sketch","素描",["stamp","photocopy","halfPattern"]],
    ["texture","纹理",["stainedGlass","patchwork","textureGrain"]]
  ];
  const pi=Math.PI,tau=2*pi,clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=t=>(t=clamp(t),t*t*(3-2*t));
  function hash(x,y,seed){
    let a=Math.imul(x,0x1f1f1f1f)^Math.imul(y,0x31b1c8a9)^seed;
    a=Math.imul(a^(a>>>16),0x7feb352d);a=Math.imul(a^(a>>>15),0x846ca68b);
    return ((a^(a>>>16))>>>0)/4294967296;
  }
  const lum=(a,i)=>a[i]*.299+a[i+1]*.587+a[i+2]*.114;
  function conversion(out,i,from,to){
    if(from===to)return;
    let r=out[i]/255,g=out[i+1]/255,b=out[i+2]/255;
    if(from){
      const h=r*6,c=from===1?b*g:(1-Math.abs(2*b-1))*g,m=from===1?b-c:b-c/2;
      const channel=k=>m+c*clamp(Math.abs((h+k)%6-3)-1);
      r=channel(0);g=channel(4);b=channel(2);
    }
    if(to){
      const hi=Math.max(r,g,b),lo=Math.min(r,g,b),c=hi-lo,l=(hi+lo)/2;
      const hue=!c?0:hi===r?((g-b)/c+6)%6:hi===g?(b-r)/c+2:(r-g)/c+4;
      r=hue/6;g=!c?0:to===1?c/hi:c/(1-Math.abs(l*2-1));b=to===1?hi:l;
    }
    out[i]=255*r;out[i+1]=255*g;out[i+2]=255*b;
  }
  function apply(kind,params,w,h,src,run){
    const def=defs[kind],p={};
    for(const [key,,min,max,,,fallback] of def.fields){
      const value=params[key];
      p[key]=Number.isFinite(value)?clamp(value,min,max):fallback;
    }
    const seed=(params._seed*65536)|0,random=(x,y)=>hash(x,y,seed);
    const at=(x,y)=>4*(clamp(Math.round(y),0,h-1)*w+clamp(Math.round(x),0,w-1));
    const gaussian=r=>run("gaussian",{radius:r},w,h,src);
    if(kind==="blur")return run("box",{radius:1},w,h,src);
    if(kind==="blurMore")return gaussian(3.2);
    if(kind==="sharpenMore")return run("usm",{radius:1.5,amount:205,threshold:0},w,h,src);
    const out=new Uint8ClampedArray(src),n=w*h*4;
    const cx=(w-1)*(p.x??50)/100,cy=(h-1)*(p.y??50)/100;
    const rad=(p.angle||0)*pi/180,ca=Math.cos(rad),sa=Math.sin(rad);
    const range=Math.max(1,Math.min(w,h)*(p.spread||50)/100),s=Math.max(2,Math.round(p.size||2));
    const strength=(p.amount??100)/100,r=p.radius||1;
    if(kind==="average"){
      let ar=0,ag=0,ab=0,aw=0;
      for(let i=0;i<n;i+=4){const a=src[i+3];ar+=src[i]*a;ag+=src[i+1]*a;ab+=src[i+2]*a;aw+=a}
      if(aw)for(let i=0;i<n;i+=4){out[i]=ar/aw;out[i+1]=ag/aw;out[i+2]=ab/aw}
      return out;
    }
    if(kind==="fieldBlur"||kind==="irisBlur"||kind==="tiltShift"||kind==="spinBlur"){
      const soft=kind==="spinBlur"?run("spin",{x:p.x,y:p.y,angle:p.angle,quality:1},w,h,src):gaussian(r);
      const base=p.focus?gaussian(p.focus):src;
      for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
        const u=(x-cx)*ca+(y-cy)*sa,v=(y-cy)*ca-(x-cx)*sa;
        const d=Math.hypot(u,v)/range;
        const t=kind==="irisBlur"?smooth((Math.hypot(u*100/p.aspect,v)/range-.42)*1.9):
          kind==="tiltShift"?smooth((Math.abs(v)/range-.22)*1.7):kind==="spinBlur"?smooth((1-d)*4):smooth(d);
        for(let c=i;c<i+4;c++)out[c]=mix(base[c],soft[c],t);
      }
      return out;
    }
    // Spatial kernels are prepared once per image. Fractional radii in the
    // preview target use the same normalized sample pattern as the final image.
    if(["pathBlur","lensBlur","shapeBlur","fragment","surfaceBlur","smartBlur","despeckle","oilPaint"].includes(kind)){
      const taps=[],add=(x,y)=>taps.push([Math.round(x),Math.round(y)]);
      const bilateral=["surfaceBlur","smartBlur","despeckle"].includes(kind),oil=kind==="oilPaint";
      const bins=oil?new Float64Array(p.detail*4):null;
      if(kind==="fragment"){add(-r,0);add(r,0);add(0,-r);add(0,r)}
      else if(kind==="pathBlur"){
        const steps=clamp(Math.round(p.distance),6,40);
        for(let k=0;k<=steps;k++){
          const u=k/steps-.5,x=p.distance*u,y=u*u*p.distance*p.bend/50;
          add(x*ca-y*sa,x*sa+y*ca);
        }
      }else if(kind==="despeckle"){
        for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)add(i,j);
      }else{
        const count=oil?19:bilateral?17:31;
        for(let k=0;k<count;k++){
          const a=k*2.3999632297,dx=Math.cos(a),dy=Math.sin(a);
          let rho=r*Math.sqrt(k/(count-1));
          if(p.blades)rho*=Math.cos(pi/p.blades)/Math.cos(a%(tau/p.blades)-pi/p.blades);
          if(p.shape===0)rho/=Math.abs(dx)+Math.abs(dy);
          if(p.shape===1){add(k%2?0:rho*Math.sign(dx),k%2?rho*Math.sign(dy):0);continue}
          if(p.shape===3)rho*=.7+.3*Math.cos(a*5);
          add(rho*dx,rho*dy);
        }
      }
      const cutoff=p.threshold||36;
      for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
        let R=0,G=0,B=0,A=0,T=0,best=0;
        const level=lum(src,i);
        if(oil)bins.fill(0);
        for(let k=0;k<taps.length;k++){
          const j=at(x+taps[k][0],y+taps[k][1]),v=lum(src,j);
          let f=1;
          if(bilateral){f=Math.max(0,1-Math.abs(level-v)/cutoff);f*=f}
          if(p.brightness)f+=p.brightness*.01*Math.max(0,(v-185)/35);
          const a=src[j+3]*f;
          if(oil){
            const b=Math.floor(v*p.detail/256)*4;
            bins[b]+=a;bins[b+1]+=src[j]*a;bins[b+2]+=src[j+1]*a;bins[b+3]+=src[j+2]*a;
            if(bins[b]>bins[best])best=b;
          }else{R+=src[j]*a;G+=src[j+1]*a;B+=src[j+2]*a;A+=a;T+=f}
        }
        if(oil&&bins[best]){
          const shine=(lum(src,at(x-1,y-1))-lum(src,at(x+1,y+1)))*p.shine/280;
          for(let c=0;c<3;c++)out[i+c]=bins[best+1+c]/bins[best]+shine;
        }else if(A){
          out[i]=R/A;out[i+1]=G/A;out[i+2]=B/A;
          if(!bilateral)out[i+3]=A/T;
        }
        if(kind==="smartBlur"&&p.mode){
          const edge=255*clamp((Math.abs(lum(src,at(x+1,y))-level)+Math.abs(lum(src,at(x,y+1))-level))/cutoff);
          for(let c=0;c<3;c++)out[i+c]=p.mode===1?edge:out[i+c]*(1-edge/255);
        }
      }
      return out;
    }
    if(["polar","shear","zigzag","glass","oceanRipple","displace","tiles"].includes(kind)){
      // Inverse-map each output pixel. Weight samples by opacity to avoid
      // dark fringes where a mapped coordinate crosses a transparent edge.
      for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
        let u=x,v=y;
        if(kind==="polar"||kind==="zigzag"){
          const dx=(x-cx)*2/w,dy=(y-cy)*2/h,d=Math.hypot(dx,dy),a=Math.atan2(dy,dx);
          if(kind==="zigzag"){
            if(d>=1)continue;
            const delta=strength*Math.sin(tau*p.ridges*d)*Math.min(.2,d)*(1-d);
            const b=p.mode===2?a+delta*3:a,l=p.mode===1?d+delta:d;
            u=cx+Math.cos(b)*l*w*.5;v=cy+Math.sin(b)*l*h*.5+(!p.mode?delta*h:0);
          }else if(!p.mode){u=((a/tau+1.25)%1)*(w-1);v=d*(h-1)}
          else{const b=x/Math.max(1,w-1)*tau,d=y/Math.max(1,h-1);u=cx+cx*Math.sin(b)*d;v=cy-cy*Math.cos(b)*d}
        }else if(kind==="shear"){
          u+=Math.sin(y*tau*p.waves/h)*strength*w/2;
          if(p.edge)u=(u%w+w)%w;
        }else if(kind==="displace"){
          const light=lum(src,i);
          u+=((p.source?src[i]:light)/127.5-1)*p.dx;
          v+=((p.source?src[i+1]:light)/127.5-1)*p.dy;
        }else if(kind==="tiles"){
          const bx=Math.floor(x/s),by=Math.floor(y/s);
          u+=s*(random(bx,by)-.5)*p.shift/50;v+=s*(random(bx+292,by)-.5)*p.shift/50;
        }else if(kind==="glass"){
          u+=Math.sin(y*5.8/s+.7*Math.cos(x/s))*p.distortion;
          v+=Math.sin(x*5.8/s+.7*Math.cos(y/s))*p.distortion;
        }else{
          u+=Math.cos(y*5/s+Math.sin(x/s)*2)*p.distortion;
          v+=Math.sin(y*4.7/s+Math.sin(x*3/s)*2)*p.distortion;
        }
        u=clamp(u,0,w-1);v=clamp(v,0,h-1);
        const a=Math.floor(u),b=Math.floor(v),fx=u-a,fy=v-b;
        const j=(b*w+a)*4,k=j+(a+1<w?4:0),row=b+1<h?w*4:0;
        const A=src[j+3]*(1-fx)*(1-fy),B=src[k+3]*fx*(1-fy);
        const C=src[j+row+3]*(1-fx)*fy,D=src[k+row+3]*fx*fy,sum=A+B+C+D;
        if(sum)for(let c=0;c<3;c++)out[i+c]=(src[j+c]*A+src[k+c]*B+src[j+row+c]*C+src[k+row+c]*D)/sum;
        out[i+3]=sum;
      }
      return out;
    }
    if(kind==="crystallize"||kind==="stainedGlass"){
      // Jittered Voronoi cells. The gap between the two nearest seeds
      // determines the width of the lead outline on stained glass.
      for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
        let nearest=Infinity,second=Infinity,j=i;
        const a=Math.floor(x/s),b=Math.floor(y/s);
        for(let cy=b-1;cy<=b+1;cy++)for(let cx=a-1;cx<=a+1;cx++){
          if(cx<0||cy<0||cx*s>=w||cy*s>=h)continue;
          const u=cx*s+Math.min(w-cx*s,s)*(.12+.76*random(cx,cy));
          const v=cy*s+Math.min(h-cy*s,s)*(.12+.76*random(cx+329,cy));
          const d=(u-x)**2+(v-y)**2;
          if(d<nearest){second=nearest;nearest=d;j=at(u,v)}
          else if(d<second)second=d;
        }
        const f=p.border?clamp(Math.sqrt(second)-Math.sqrt(nearest)-p.border+1):1;
        for(let c=0;c<3;c++)out[i+c]=src[j+c]*f;
      }
      return out;
    }
    if(kind==="deinterlace"){
      for(let y=p.parity;y<h;y+=2){
        const a=(y?y-1:Math.min(1,h-1))*w*4,b=(y+1<h?y+1:Math.max(0,y-1))*w*4;
        for(let i=0;i<w*4;i++)out[y*w*4+i]=p.method?src[a+i]:(src[a+i]+src[b+i])*.5;
      }
      return out;
    }
    if(kind==="customKernel"){
      const kernel=Array.from({length:9},(_,i)=>p["k"+i]);
      for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
        let R=0,G=0,B=0;
        for(let k=0;k<9;k++){
          if(!kernel[k])continue;
          const j=at(x+k%3-1,y+Math.floor(k/3)-1);
          R+=src[j]*kernel[k];G+=src[j+1]*kernel[k];B+=src[j+2]*kernel[k];
        }
        out[i]=R/p.scale+p.offset;out[i+1]=G/p.scale+p.offset;out[i+2]=B/p.scale+p.offset;
      }
      return out;
    }
    const soft=kind==="sharpenEdges"?gaussian(3):["diffuseGlow","watercolor","stamp","cutout","facet"].includes(kind)?gaussian(r):null;
    const q=255/((p.levels||6)-1),bw=p.width||1;
    for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
      const level=lum(src,i);
      if(kind==="hsbHsl"){conversion(out,i,p.from,p.to);continue}
      if(kind==="ntsc"){
        const I=.596*src[i]-.274*src[i+1]-.322*src[i+2],Q=.211*src[i]-.523*src[i+1]+.312*src[i+2];
        const gain=Math.min(1,Math.min(115,level+42,288-level)/Math.max(1,Math.hypot(I,Q)));
        for(let c=0;c<3;c++)out[i+c]=mix(level,src[i+c],gain);
      }else if(kind==="fibers"){
        const a=y/p.strength,b=Math.floor(a);
        const f=mix(random(x,b),random(x,b+1),smooth(a-b));
        out[i]=out[i+1]=out[i+2]=128+(f-.5)*(150+5*p.variance);
      }else if(kind==="lighting"){
        const gain=(p.ambient+p.brightness*Math.exp(-((x-cx)**2+(y-cy)**2)/(range*range)))/100;
        for(let c=0;c<3;c++)out[i+c]=src[i+c]*gain;
      }else if(kind==="mezzotint"){
        const a=Math.floor(x/[1,3,6,15,2][p.type]),b=Math.floor(y/[1,3,1,2,5][p.type]);
        const limit=255*random(a,b);
        for(let c=0;c<3;c++)out[i+c]=(p.mono?level:src[i+c])>limit?255:0;
      }else if(kind==="diffuse"){
        const j=at(x+r*(random(x,y)*2-1),y+r*(random(x+795,y)*2-1)),v=lum(src,j);
        if(p.mode===1&&level<=v||p.mode===2&&level>=v)continue;
        const f=p.mode===3?.5*Math.exp(-Math.abs(v-level)/18):1;
        for(let c=0;c<3;c++)out[i+c]=mix(src[i+c],src[j+c],f);
      }else if(kind==="extrude"||kind==="patchwork"){
        const u=(x%s+.5)/s-.5,v=(y%s+.5)/s-.5,j=at(x-u*s,y-v*s);
        const depth=p.depth/100,edge=Math.max(Math.abs(u),Math.abs(v));
        const normal=Math.abs(v)>Math.abs(u)?Math.sign(v):Math.sign(u);
        const hlight=kind==="patchwork"?clamp(edge*s-s/2+1.5):p.form?1:clamp((edge*2-1+depth)*s);
        const gain=1-normal*hlight*depth;
        const k=kind==="patchwork"||p.form?j:at(x-u*depth*s,y-v*depth*s);
        for(let c=0;c<3;c++)out[i+c]=src[k+c]*gain;
      }else if(kind==="filmGrain"||kind==="textureGrain"){
        const f=kind==="filmGrain"?1-p.highlights/100*level/255:1;
        const delta=(random(p.mode===1?Math.floor(x/9):x,p.mode===2?Math.floor(y/9):y)-.5)*strength*f*145;
        for(let c=0;c<3;c++)out[i+c]=src[i+c]+delta;
      }else if(kind==="stamp"||kind==="halfPattern"){
        const value=kind==="stamp"?lum(soft,i)-p.level:
          level-127.5+100*(p.pattern===1?Math.sin(y*tau/s):p.pattern===2?Math.sin(Math.hypot(x-cx,y-cy)*tau/s):
            (Math.sin(x*tau/s)+Math.sin(y*tau/s))*.5);
        out[i]=out[i+1]=out[i+2]=clamp(value/14+.5)*255;
      }else if(kind==="cutout"||kind==="facet"||kind==="diffuseGlow"){
        for(let c=0;c<3;c++){
          const v=soft[i+c];
          out[i+c]=kind==="diffuseGlow"?src[i+c]+(255-src[i+c])*strength*(v/255)**2:
            kind==="facet"?mix(src[i+c],Math.round(v/q)*q,clamp(1-Math.abs(v-src[i+c])/65)):Math.round(v/q)*q;
        }
      }else{
        const right=lum(src,at(x+bw,y)),down=lum(src,at(x,y+bw));
        const edge=clamp((Math.abs(level-right)+Math.abs(level-down))/90);
        if(kind==="traceContour"){
          const above=level>=p.level;
          const mark=(+above===p.side)&&((right>=p.level)!==above||(down>=p.level)!==above||
            (lum(src,at(x-1,y))>=p.level)!==above||(lum(src,at(x,y-1))>=p.level)!==above);
          out[i]=out[i+1]=out[i+2]=mark?0:255;continue;
        }
        for(let c=0;c<3;c++){
          const v=src[i+c];
          if(kind==="sharpenEdges")out[i+c]=v+(v-soft[i+c])*strength*clamp(edge*90/p.threshold);
          else if(kind==="glowingEdges")out[i+c]=(25+v)*edge*p.brightness*.5;
          else if(kind==="watercolor")out[i+c]=mix(v,Math.round(soft[i+c]/q)*q,strength)*(1-edge*.34);
          else if(kind==="posterEdges")out[i+c]=Math.round(v/q)*q*(1-strength*edge);
          else if(kind==="photocopy")out[i+c]=255*(1-clamp((edge+(1-level/255)*.35)*strength*2));
          else if(kind==="coloredPencil")out[i+c]=255-(255-v)*strength*(.26+.42*random(x,y)+.67*edge);
          else if(kind==="accentEdges")out[i+c]=v+edge*strength*160;
          else if(kind==="inkOutline")out[i+c]=v*(1-clamp(edge*strength*2.5));
          else if(kind==="crosshatch"){
            const dark=1-level/255;
            const ink=(x+y)%s<dark*s*.7||(x-y+h*s)%s<(dark-.4)*s;
            out[i+c]=mix(v,ink?16:255,strength);
          }
        }
      }
    }
    return out;
  }
  // Browsing uses a small copy of the original, never the live preview.
  // Parameters apply through the editor's normal filter transaction.
  function create({groups,definitions,layer,defaults,run,select}){
    const categories=[...creative,...groups];
    const source=document.createElement("canvas");source.width=112;source.height=80;
    const ctx=source.getContext("2d",{willReadFrequently:true});
    const fit=Math.max(source.width/layer.width,source.height/layer.height);
    ctx.imageSmoothingQuality="high";
    ctx.drawImage(layer,(source.width-layer.width*fit)/2,(source.height-layer.height*fit)/2,layer.width*fit,layer.height*fit);
    const original=ctx.getImageData(0,0,source.width,source.height);
    const browser=document.createElement("section");browser.className="ps-gallery-browser";
    browser.innerHTML='<select aria-label="滤镜分类"></select><input type="search" placeholder="搜索滤镜" aria-label="搜索滤镜"><div class="ps-gallery-grid"></div>';
    const [category,search,grid]=browser.children;
    for(const [id,title] of categories)category.add(new Option(title,id));
    category.add(new Option("全部滤镜","all"));
    const cache=new Map(),settings=new Map();
    let frame=0,active="",zoom=1;
    function mark(){
      for(const item of grid.querySelectorAll("button"))item.setAttribute("aria-pressed",String(item.dataset.filterKind===active));
    }
    function populate(){
      cancelAnimationFrame(frame);grid.replaceChildren();grid.scrollTop=0;
      const needle=search.value.trim().toLowerCase(),pending=[];
      for(const [id,title,kinds] of categories){
        if(!needle&&category.value!=="all"&&category.value!==id)continue;
        for(const kind of kinds){
          const def=definitions[kind],en=window.caEnglish||{};
          if(needle&&![title,kind,def.name,en[title],en[def.name]].some(v=>v?.toLowerCase?.().includes(needle)))continue;
          const b=document.createElement("button");b.type="button";b.dataset.filterKind=kind;b.title=def.name;
          const name=document.createElement("span");name.textContent=def.name;
          let thumb=cache.get(kind);
          if(!thumb){
            thumb=document.createElement("canvas");thumb.width=source.width;thumb.height=source.height;
            thumb.getContext("2d").putImageData(original,0,0);
            pending.push({kind,thumb});
          }
          b.append(thumb,name);grid.append(b);
          b.onclick=()=>{if(active!==kind)select(kind)};
        }
      }
      mark();
      if(!grid.childElementCount){
        const empty=document.createElement("small");empty.textContent="没有匹配的滤镜";grid.append(empty);return;
      }
      function paint(){
        const start=performance.now();
        while(pending.length){
          const {kind,thumb}=pending.shift(),params=defaults(definitions[kind]);
          const data=run(kind,{...params,_seed:11},source.width,source.height,original.data);
          thumb.getContext("2d").putImageData(new ImageData(data,source.width,source.height),0,0);cache.set(kind,thumb);
          if(performance.now()-start>=7)break;
        }
        if(pending.length)frame=requestAnimationFrame(paint);
      }
      frame=requestAnimationFrame(paint);
    }
    category.onchange=()=>{search.value="";populate()};
    search.oninput=populate;
    function mount(wrap,state){
      active=state.kind;
      const left=document.createElement("div");left.className="ps-gallery-stage";
      const tools=document.createElement("div");tools.className="ps-gallery-tools";
      tools.innerHTML='<button type="button" class="ps-btn" aria-label="缩小">−</button><button type="button" class="ps-btn" title="适合窗口"></button><button type="button" class="ps-btn" aria-label="放大">+</button>';
      const preview=wrap.querySelector(".ps-filt-preview"),canvas=preview.querySelector("canvas");
      canvas.style.setProperty("--gallery-ratio",canvas.width/canvas.height);
      const [less,fitButton,more]=tools.children;
      function magnify(next){
        zoom=clamp(next,1,6);less.disabled=zoom===1;more.disabled=zoom===6;
        fitButton.textContent=zoom===1?"适合窗口":Math.round(zoom*100)+"%";
        if(zoom===1){canvas.style.removeProperty("width");canvas.style.removeProperty("height");preview.classList.remove("is-zoomed")}
        else{
          const w=canvas.width*Math.min(preview.clientWidth/canvas.width,preview.clientHeight/canvas.height)*zoom;
          preview.classList.add("is-zoomed");canvas.style.width=w+"px";canvas.style.height=w*canvas.height/canvas.width+"px";
          preview.scrollLeft=(preview.scrollWidth-preview.clientWidth)/2;preview.scrollTop=(preview.scrollHeight-preview.clientHeight)/2;
        }
      }
      less.onclick=()=>magnify(zoom/1.5);more.onclick=()=>magnify(zoom*1.5);fitButton.onclick=()=>magnify(1);
      const controls=wrap.querySelector(".ps-filt-controls"),title=document.createElement("h4");
      title.textContent=state.def.name;controls.prepend(title);
      if(!state.def.fields.length){
        const note=document.createElement("small");note.textContent="此滤镜无需调整参数";controls.append(note);
      }
      left.append(preview,tools,...wrap.querySelectorAll(":scope > small"));
      wrap.prepend(left,browser);
      if(!grid.childElementCount)populate();else mark();
      magnify(zoom);
    }
    return {mount,settings,dispose:()=>cancelAnimationFrame(frame)};
  }
  window.PsFilterGallery={defs,create,apply};
})();
