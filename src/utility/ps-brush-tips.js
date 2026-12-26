/* 原创笔刷资源。笔尖在自身坐标系 [-1,1] 内生成，X 是笔画前进方向，Y 横跨笔幅。
   只生成灰度覆盖率，颜色、流量与压感由绘画引擎合成。 */
function createPsBrushTips(){
  const defaults={
    shape:"round",hard:100,size:18,opacity:100,flow:100,smooth:0,spacing:12,angle:0,roundness:100,
    pressureSize:false,pressureOp:false,pressureFlow:false,minSize:8,minOp:8,minFlow:8,
    scatter:0,sizeJitter:0,angleJitter:0,follow:false
  };
  const presets=[];
  function add(group,id,name,size,settings){
    presets.push({...defaults,id,name,group,size,...settings});
  }
  function sample(group,id,name,size,settings){
    add(group,id,name,size,{shape:"sample",tip:id,...settings});
  }
  add("常规画笔","soft-round","柔边圆",48,{hard:0,spacing:18});
  add("常规画笔","hard-round","硬边圆",18,{spacing:18});
  add("常规画笔","soft-round-pressure-size","柔边圆 压力大小",48,{hard:0,pressureSize:true,spacing:18});
  add("常规画笔","hard-round-pressure","硬边圆 压力大小",24,{pressureSize:true,spacing:18});
  add("常规画笔","soft-round-pressure","柔边圆 压力不透明度",54,{hard:0,pressureOp:true,spacing:18});
  add("常规画笔","hard-round-pressure-opacity","硬边圆 压力不透明度",24,{pressureOp:true,spacing:18});
  add("常规画笔","studio-pen","工作室画笔",18,{hard:75,pressureSize:true,smooth:12});
  add("常规画笔","soft-square","柔边方",42,{shape:"square",hard:0,spacing:18});
  add("常规画笔","hard-square","硬边方（正方形）",24,{shape:"square",spacing:18});
  add("常规画笔","hard-square-pressure","硬边方 压力不透明度",30,{shape:"square",pressureOp:true,spacing:18});

  sample("干介质画笔","graphite","HB 铅笔",8,{opacity:90,flow:52,smooth:8,spacing:14,pressureSize:true,minSize:36,pressureFlow:true,minFlow:18,scatter:2,sizeJitter:7,angleJitter:42});
  sample("干介质画笔","side-lead","铅笔侧锋",34,{opacity:68,flow:30,spacing:10,angle:-32,roundness:44,pressureSize:true,minSize:55,pressureOp:true,minOp:22,scatter:3,angleJitter:6});
  sample("干介质画笔","charcoal","柳炭条",48,{opacity:87,flow:72,spacing:20,angle:-18,roundness:60,pressureSize:true,minSize:45,pressureOp:true,minOp:26,scatter:5,sizeJitter:12,angleJitter:9});
  sample("干介质画笔","chalk","粉笔",26,{opacity:96,flow:84,spacing:23,pressureSize:true,minSize:48,pressureFlow:true,minFlow:28,scatter:4,sizeJitter:9,angleJitter:38});
  sample("干介质画笔","hatch","排线笔",52,{opacity:90,smooth:24,spacing:12,pressureSize:true,minSize:65,follow:true});
  sample("干介质画笔","dry-brush","粗糙干刷",74,{flow:80,spacing:18,pressureSize:true,minSize:50,pressureFlow:true,minFlow:18,scatter:1,sizeJitter:4,angleJitter:3,follow:true});

  add("湿介质画笔","fineliner","针管笔",3,{smooth:30,spacing:8});
  sample("湿介质画笔","dip-pen","漫画蘸水笔",22,{smooth:28,spacing:8,angle:-28,pressureSize:true,minSize:5});
  add("湿介质画笔","broad-nib","书法扁笔",35,{shape:"square",roundness:19,angle:-38,smooth:19,spacing:6,pressureSize:true,minSize:44});
  sample("湿介质画笔","ink-brush","毛笔",46,{smooth:19,spacing:8,pressureSize:true,minSize:5,pressureFlow:true,minFlow:50,follow:true});
  sample("湿介质画笔","dry-ink","枯墨飞白",54,{flow:92,smooth:9,spacing:10,pressureSize:true,minSize:15,pressureFlow:true,minFlow:34,follow:true});
  add("湿介质画笔","airbrush","柔雾喷笔",118,{hard:0,opacity:86,flow:12,spacing:9,pressureFlow:true,minFlow:6});
  sample("湿介质画笔","gouache","水粉平涂",58,{flow:92,smooth:15,spacing:9,pressureSize:true,minSize:48,follow:true});
  add("湿介质画笔","glaze","透明罩染",88,{hard:36,opacity:26,flow:37,smooth:13,spacing:10,pressureOp:true,minOp:20});
  sample("湿介质画笔","wash","水彩晕染",96,{opacity:74,flow:36,spacing:13,pressureSize:true,minSize:58,pressureOp:true,minOp:23,scatter:2,sizeJitter:6,angleJitter:13,follow:true});
  sample("湿介质画笔","oil","油画鬃毛",62,{flow:82,spacing:10,pressureSize:true,minSize:40,pressureFlow:true,minFlow:27,follow:true});

  sample("特殊效果画笔","sponge","海绵",82,{opacity:84,flow:74,spacing:37,pressureFlow:true,minFlow:28,scatter:13,sizeJitter:18,angleJitter:180});
  sample("特殊效果画笔","spray","细点喷雾",116,{flow:86,spacing:26,pressureFlow:true,minFlow:24,scatter:13,sizeJitter:9,angleJitter:180});
  sample("特殊效果画笔","splatter","墨迹飞溅",96,{flow:97,spacing:105,pressureSize:true,minSize:54,scatter:35,sizeJitter:47,angleJitter:180});
  sample("特殊效果画笔","foliage","散叶",68,{spacing:76,pressureSize:true,minSize:60,scatter:46,sizeJitter:38,angleJitter:85,follow:true});
  sample("特殊效果画笔","sparkle","星芒",52,{spacing:128,scatter:36,sizeJitter:43,angleJitter:16});
  sample("特殊效果画笔","blossom","樱花",48,{spacing:121,pressureSize:true,minSize:58,scatter:56,sizeJitter:37,angleJitter:180});

  const n=160,mid=n/2,tau=Math.PI*2,tips={};
  const sat=x=>Math.min(1,Math.max(0,x));
  const edge=(d,width=.015)=>sat(.5+d/width);
  function randomStream(seed){
    let state=seed;
    return ()=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)/4294967296};
  }
  // 各笔尖拥有独立随机序列。面板只读名称时不分配位图，首次取用后复用同一张蒙版。
  function register(id,seed,draw){
    Object.defineProperty(tips,id,{enumerable:true,configurable:true,get(){
      const alpha=new Uint8Array(n*n),rand=randomStream(seed);
      const tip={width:n,height:n,alpha};
      draw(alpha,rand);
      Object.defineProperty(tips,id,{value:tip,enumerable:true});
      return tip;
    }});
  }
  function field(rand,cells){
    const stride=cells+1,grid=Float32Array.from({length:stride*stride},()=>rand()*2-1);
    return (u,v)=>{
      const x=u*cells,y=v*cells,i=x|0,j=y|0,s=x-i,t=y-j,k=j*stride+i;
      return (1-t)*(grid[k]*(1-s)+grid[k+1]*s)+t*(grid[k+stride]*(1-s)+grid[k+stride+1]*s);
    };
  }
  function pixels(alpha,paint){
    for(let j=0,k=0;j<n;j++)for(let i=0;i<n;i++,k++){
      const x=(i+.5-mid)/mid,y=(j+.5-mid)/mid;
      alpha[k]=Math.round(255*sat(paint(x,y,k)));
    }
  }
  // 叠加椭圆笔触，负强度在颜料中留出孔隙。仅计算椭圆所占的局部矩形。
  function dab(alpha,x,y,rx,ry,angle,strength=1,soft=.03){
    const c=Math.cos(angle),s=Math.sin(angle),cx=(1+x)*mid,cy=(1+y)*mid;
    rx*=mid;ry*=mid;
    const w=Math.abs(rx*c)+Math.abs(ry*s)+1,h=Math.abs(rx*s)+Math.abs(ry*c)+1;
    const x0=Math.max(0,Math.floor(cx-w)),x1=Math.min(n,Math.ceil(cx+w));
    const y0=Math.max(0,Math.floor(cy-h)),y1=Math.min(n,Math.ceil(cy+h));
    const softness=Math.max(soft,1/Math.min(rx,ry));
    for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
      const dx=i+.5-cx,dy=j+.5-cy,u=(dx*c+dy*s)/rx,v=(dy*c-dx*s)/ry;
      const a=sat((1-Math.sqrt(u*u+v*v))/softness+.5)*strength,k=j*n+i;
      if(a>0)alpha[k]=Math.max(alpha[k],Math.round(255*a));
      else if(a<0)alpha[k]=Math.round(alpha[k]*(1+a));
    }
  }
  // 三组独立的粗细颗粒，分别描述纸纹起伏、颜料结块和纸齿。
  function paper(id,seed,paint){
    register(id,seed,(alpha,rand)=>{
      const coarse=field(rand,9),grain=field(rand,32),tooth=field(rand,83);
      pixels(alpha,(x,y,k)=>{
        const u=x*.5+.5,v=y*.5+.5;
        return paint(x,y,coarse(u,v),grain(u,v),tooth(u,v),rand()*2-1,k);
      });
    });
  }
  paper("graphite",0x284e56,(x,y,a,b,c,d)=>{
    const r=Math.sqrt(x*x+y*y);
    return edge(.83-r+.07*a+.05*b+.03*c,.2)*sat(.9-.53*r+.2*a+.28*b+.39*c+.35*d);
  });
  paper("side-lead",0x637212,(x,y,a,b,c,d)=>{
    const r=Math.sqrt(x*x+(y+.09*x)**2);
    const ridge=.09*Math.sin(47*y+2*x)+.08*Math.sin(91*y-x);
    return edge(.79-r+.085*a+.05*b,.2)*sat(.46+.26*y+ridge+.21*a+.29*c+.36*d);
  });
  paper("charcoal",0x35bc91,(x,y,a,b,c,d)=>{
    const r=Math.max(Math.abs(x)*1.12,Math.abs(y))+.09*Math.min(Math.abs(x),Math.abs(y));
    return edge(.75-r+.09*a+.09*b+.05*c,.04)*sat(.52+.92*a+.54*b+.56*c+.31*d);
  });
  paper("chalk",0x4978ac,(x,y,a,b,c,d)=>{
    const r=Math.sqrt(x*x+y*y);
    return edge(.78-r+.1*a+.09*c,.09)*sat(.64+.18*a+.36*b+.95*c+.54*d);
  });
  register("hatch",0x791354,alpha=>{
    for(let i=0;i<5;i++)dab(alpha,(i-2)*.095,(i-2)*.37,.52,.032,0);
  });
  register("dip-pen",0x872746,alpha=>{
    pixels(alpha,(x,y)=>{
      const u=x+.16*y,v=y-.22*x;
      const radius=Math.sqrt((u*.86)**2+v*v);
      return edge(.69-radius-.22*Math.abs(u)+.14*u,.022);
    });
  });
  register("ink-brush",0x35ab23,(alpha,rand)=>{
    dab(alpha,.18,.01,.54,.69,-.08,1,.1);
    for(let i=0;i<34;i++){
      const y=rand()*1.48-.74;
      dab(alpha,rand()*.24-.13,y,.7-.14*Math.abs(y)+rand()*.09,.012+rand()*.07,y*.12-.04,.66+.34*rand());
    }
  });
  register("dry-ink",0xfc3218,(alpha,rand)=>{
    dab(alpha,.17,.02,.48,.79,.04,1,.08);
    for(let i=0;i<56;i++){
      const y=(rand()-.5)*1.67;
      dab(alpha,rand()*.21-.14,y,.45+.34*rand(),.015+.05*rand(),.04*y,.71+.29*rand());
    }
    for(const y of [-.52,-.32,-.26,.15,.44,.53])dab(alpha,0,y,1.3,.008+.035*rand(),.018,-.97);
  });
  paper("gouache",0x8af357,(x,y,a,b,c)=>{
    const edgeX=.64-.13*y*y+.08*a+.035*b+.03*c+.024*Math.sin(63*y+.3*x);
    return edge(edgeX-Math.abs(x),.085)*edge(.84-Math.abs(y)+.044*b,.06)*sat(.94+.08*a+.12*b+.09*c);
  });
  paper("wash",0xd21643,(x,y,a,b,c,d)=>{
    const r=Math.sqrt(x*x+y*y),dist=.77-r+.11*a+.048*b+.018*c;
    // 横向的沉积较深，纵向淡出，连续叠印时避免出现一串等距的圆环。
    const rim=.49*Math.exp(-((dist-.05)**2)/.006)*(.12+.88*sat(1.8*y*y));
    return edge(dist,.14)*sat(.18+rim+.12*a+.09*b+.065*c+.037*d);
  });
  register("oil",0x293762,(alpha,rand)=>{
    for(let i=0;i<45;i++){
      const y=(i-22)*.037;
      dab(alpha,rand()*.22-.08,y,.35+.3*rand(),.024+.034*rand(),.02*y,.39+.6*rand(),.22);
    }
    for(let i=0;i<29;i++)dab(alpha,0,rand()*1.63-.81,.97,.008+.013*rand(),0,-.7*rand());
  });
  register("dry-brush",0x781295,(alpha,rand)=>{
    for(let i=0;i<19;i++){
      const y=(i-9)*.091;
      for(let j=0;j<3;j++){
        const x=rand()*.84-.42;
        dab(alpha,x,y+.12*(rand()-.5),.12+.38*rand(),.012+.018*rand(),(rand()-.5)*.2,.5+.5*rand());
      }
    }
    const rough=field(rand,45);
    for(let i=0;i<alpha.length;i++)if(alpha[i]){
      const a=rough(i%n/n,Math.floor(i/n)/n);
      alpha[i]=Math.round(alpha[i]*sat(.58+.72*a+rand()*.54));
    }
  });
  register("sponge",0x437982,(alpha,rand)=>{
    const clump=field(rand,10),pore=field(rand,39);
    pixels(alpha,(x,y)=>{
      const u=x*.5+.5,v=y*.5+.5,a=clump(u,v),b=pore(u,v),r=Math.sqrt(x*x+y*y);
      return edge(.7-r+.17*a+.08*b,.075)*sat(.58+.74*a+.61*b);
    });
    for(let i=0;i<120;i++){
      const r=.79*Math.sqrt(rand()),a=rand()*tau,s=.014+.074*rand()**2;
      dab(alpha,r*Math.cos(a),r*Math.sin(a),s,s*(.48+rand()*.64),rand()*tau,-1,.33);
    }
  });
  register("spray",0x71f30a,(alpha,rand)=>{
    for(let i=0;i<540;i++){
      const theta=rand()*tau,r=.91*rand()**.69,s=.008+.029*rand()**3;
      dab(alpha,r*Math.cos(theta),r*Math.sin(theta),s,s,0,.48+.52*rand(),.2);
    }
  });
  register("splatter",0x82b912,(alpha,rand)=>{
    const fringe=field(rand,28);
    pixels(alpha,(x,y)=>edge(.22-Math.sqrt((x+.09)**2+(y-.05)**2)+.08*fringe(x*.5+.5,y*.5+.5),.016));
    for(let i=0;i<67;i++){
      const a=rand()*tau,r=.12+.73*rand()**1.4,s=.012+.097*rand()**3*(1.14-.65*r);
      dab(alpha,r*Math.cos(a),r*Math.sin(a),s*(1+rand()*.75),s,a,.78+.22*rand());
    }
  });
  register("foliage",0x2943bc,alpha=>{
    function leaf(x,y,rx,ry,bend){
      const u=x/rx,v=y-bend*(1-u*u);
      const outline=ry*(1-u*u)-Math.abs(v);
      const vein=.75*edge(.013-Math.abs(v),.018)*sat((.77-u)*3);
      return edge(outline,.018)*(1-vein);
    }
    pixels(alpha,(x,y)=>{
      const a=x-.24,b=y+.11,c=x+.37,d=y+.16,e=x-.09,f=y-.43;
      return Math.max(leaf(.8*a-.6*b,.6*a+.8*b,.71,.24,-.07),
        leaf(-.25*c-.968*d,.968*c-.25*d,.55,.195,.04),
        leaf(.96*e+.28*f,-.28*e+.96*f,.44,.155,.03));
    });
    dab(alpha,-.44,.43,.32,.022,-.6);
  });
  register("sparkle",0xc715a3,alpha=>{
    const glint=(x,y)=>edge(1-Math.sqrt(Math.abs(x))-Math.sqrt(Math.abs(y)),.056);
    pixels(alpha,(x,y)=>Math.max(glint((x+.14)/.76,(y-.07)/.89),
      glint((x-.55)/.24,(y+.49)/.32),glint((x-.64)/.15,(y-.48)/.2)));
    dab(alpha,-.64,-.44,.057,.057,0);dab(alpha,.49,.27,.032,.032,0);
  });
  register("blossom",0x47a122,alpha=>{
    pixels(alpha,(x,y)=>{
      const r=Math.sqrt(x*x+y*y),a=Math.atan2(y,x)+Math.PI/2;
      const petal=(1+Math.cos(a*5))*.5;
      const rim=.28+.63*Math.sqrt(petal)-.105*petal**28;
      return edge(rim-r,.025)*edge(r-.088,.023);
    });
    for(let i=0;i<5;i++){
      const a=tau*i/5-Math.PI/2;
      dab(alpha,.22*Math.cos(a),.22*Math.sin(a),.047,.047,0,-1);
    }
  });
  return {presets,tips};
}
