/* Brush engine. The same distance sampler, tip masks and sub-stroke coverage
   are used in thumbnails, the scratch pad and the document. No DOM dependency. */
function createPsInk(tips){
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  const options={
    shape:["round","square","sample"],mode:["source-over","multiply","screen","overlay","darken","lighten","color-dodge","color-burn","hard-light","soft-light","difference","exclusion","hue","saturation","color","luminosity"],
    textureType:["paper","canvas","dots","grain","cross"],textureMode:["multiply","subtract","overlay","darken"],
    dualMode:["multiply","darken","burn","overlay"],curve:["linear","soft","firm"],
    sizeControl:["off","pressure","tilt","fade"],opacityControl:["off","pressure","tilt","fade"],flowControl:["off","pressure","tilt","fade"],
    angleControl:["off","direction","initial","tilt","twist","pressure","fade"],roundControl:["off","pressure","tilt","fade"],
    colorControl:["off","pressure","tilt","twist","fade"],scatterControl:["off","pressure","tilt","fade"],depthControl:["off","pressure","tilt","fade"]
  };
  const ranges={
    size:[1,500,18],hard:[0,100,100],opacity:[1,100,100],flow:[1,100,100],spacing:[1,1000,12],smooth:[0,100,0],
    motionFilter:[0,100,0],motionExpr:[0,100,0],pressureSmooth:[0,100,0],taperStart:[0,100,0],speedSize:[0,100,0],speedFlow:[0,100,0],
    roundness:[1,100,100],angle:[-180,180,0],minSize:[0,100,8],minOp:[0,100,8],minFlow:[0,100,8],minRound:[1,100,10],
    sizeJitter:[0,100,0],angleJitter:[0,180,0],roundJitter:[0,100,0],scatter:[0,1000,0],count:[1,12,1],countJitter:[0,100,0],
    opJitter:[0,100,0],flowJitter:[0,100,0],colorJitter:[0,100,0],hueJitter:[0,100,0],satJitter:[0,100,0],brightJitter:[0,100,0],purity:[-100,100,0],
    tiltX:[-100,100,0],tiltY:[-100,100,0],rotation:[0,360,0],pressure:[0,100,100],
    depth:[0,100,52],depthJitter:[0,100,0],minDepth:[0,100,0],textureScale:[5,500,100],brightness:[-100,100,0],contrast:[-100,100,0],
    dualSize:[1,500,34],dualSpacing:[1,1000,25],dualScatter:[0,1000,0],dualCount:[1,10,1],
    fade:[1,5000,50],noiseAmount:[0,100,32],wetAmount:[0,100,50],buildRate:[1,30,12]
  };
  const flags=["flipX","flipY","randomX","randomY","scatterBoth","perTip","texEach","invert","dualBoth","dualFlip","overrideX","overrideY","overrideRotation","overridePressure","noise","wet","build","protect","captureSize","captureTool","captureColor","spacingOn","catchUp","twistRoll"];
  const groups={
    tip:["shape","tip","size","roundness","hard","angle","spacing","flipX","flipY","spacingOn"],
    dynamics:["sizeJitter","sizeControl","minSize","angleJitter","angleControl","roundJitter","roundControl","minRound","randomX","randomY","curve","fade"],
    scattering:["scatter","scatterBoth","scatterControl","count","countJitter"],
    texture:["textureType","textureScale","invert","brightness","contrast","depth","textureMode","texEach","minDepth","depthJitter","depthControl"],
    dual:["dualTip","dualSize","dualSpacing","dualScatter","dualBoth","dualCount","dualFlip","dualMode"],
    colors:["colorJitter","colorControl","perTip","hueJitter","satJitter","brightJitter","purity"],
    transfer:["opJitter","flowJitter","opacityControl","flowControl","minOp","minFlow"],
    pose:["overrideX","overrideY","overrideRotation","overridePressure","tiltX","tiltY","rotation","pressure"],
    noise:["noiseAmount"],wet:["wetAmount"],build:["buildRate"],smoothing:["smooth","catchUp"],protect:[]
  };
  function normalize(raw={}){
    const p={};
    if(!raw||typeof raw!=="object")raw={};
    for(const key of ["id","name","group","tip","dualTip"]){
      const v=raw[key];p[key]=typeof v==="string"?v.replace(/[\u0000-\u001F\u007F]/g,"").trim().slice(0,128):"";
    }
    p.dualTip=p.dualTip||"round";
    const src={sizeControl:raw.pressureSize?"pressure":"off",opacityControl:raw.pressureOp?"pressure":"off",flowControl:raw.pressureFlow?"pressure":"off",angleControl:raw.follow?"direction":"off",...raw};
    for(const [k,valid] of Object.entries(options))p[k]=valid.includes(src[k])?src[k]:valid[0];
    for(const [k,[lo,hi,fallback]] of Object.entries(ranges))p[k]=Number.isFinite(raw[k])?Math.round(clamp(raw[k],lo,hi)):fallback;
    for(const k of ["smooth","motionFilter","motionExpr"])if(Number.isFinite(raw[k]))p[k]=Math.round(clamp(raw[k],0,100)*10)/10;
    for(const k of flags)p[k]=raw[k]===true||(["captureSize","captureTool","spacingOn","catchUp"].includes(k)&&raw[k]!==false);
    p.color=/^#[\da-f]{6}$/i.test(raw.color)?raw.color:"#000000";
    p.dynamics=raw.dynamics??!!(p.sizeJitter||p.angleJitter||p.roundJitter||p.sizeControl!=="off"||p.angleControl!=="off"||p.roundControl!=="off");
    p.transfer=raw.transfer??!!(p.opJitter||p.flowJitter||p.opacityControl!=="off"||p.flowControl!=="off");
    p.scattering=raw.scattering??!!(p.scatter||p.count>1);
    p.smoothing=raw.smoothing??(p.smooth>0);
    for(const k of Object.keys(groups))if(k!=="tip")p[k]=(p[k]??raw[k])===true;
    return p;
  }
  const rad=Math.PI/180,stepTile=96;
  const rgb=hex=>{const n=parseInt(String(hex).slice(1),16);return [n>>16&255,n>>8&255,n&255]};
  function hueShift(rgb,h,s,v,p){
    const [r,g,b]=rgb.map(n=>n/255),mx=Math.max(r,g,b),mn=Math.min(r,g,b),d=mx-mn;
    const hue=d===0?0:mx===r?(g-b)/d:mx===g?(b-r)/d+2:(r-g)/d+4;
    const sat=clamp((mx?d/mx:0)+s+p),val=clamp(mx+v);
    return [5,3,1].map(n=>{const k=(n+hue+h*6+18)%6;return 255*val*(1-sat*Math.max(0,Math.min(k,4-k,1)))});
  }
  function hash(x,y,seed){
    let h=(Math.imul(x,0x1f123bb5)^Math.imul(y,0x05491333)^seed)|0;
    h=Math.imul(h^(h>>>16),0x7feb352d);
    return ((h^(h>>>15))>>>0)/4294967296;
  }
  const textures=new Map();
  function textureTile(p){
    if(textures.has(p.textureType))return textures.get(p.textureType);
    const a=new Uint8Array(128*128);
    for(let y=0;y<128;y++)for(let x=0;x<128;x++){
      const r=hash(x,y,36497),dx=(x%8)-3.5,dy=(y%8)-3.5;
      const v=p.textureType==="canvas"?.36+.21*Math.cos(x*Math.PI*.5)+.2*Math.cos(y*Math.PI*.5)+r*.22:
        p.textureType==="paper"?.23+.49*r+.28*hash(x>>1,y>>1,471):
        p.textureType==="dots"?(dx*dx+dy*dy<8?.99:.12):
        p.textureType==="cross"?(((x+y)&7)<2||((x-y)&7)<2?.18:.93):r;
      a[(y<<7)|x]=clamp(v)*255;
    }
    textures.set(p.textureType,a);return a;
  }
  function nib(tip){
    if(!tip||!Object.hasOwn(tips,tip))return null;
    const data=tips[tip];return data?.alpha&&data.width>0&&data.height>0?data:null;
  }
  function dims(size,roundness,sample){
    const m=sample?Math.max(sample.width,sample.height):1;
    return [Math.max(1,size*(sample?sample.width/m:1)),Math.max(1,size*(sample?sample.height/m:1)*roundness/100)];
  }
  function pressure(p,pen){
    if(!pen&&!(p.pose&&p.overridePressure))return 1;
    let n=p.pose&&p.overridePressure?p.pressure/100:clamp(pen.pressure??1);
    return p.curve==="soft"?Math.sqrt(n):p.curve==="firm"?n*n:n;
  }
  function cursor(p,pen){
    // Hover is an estimate. Once down, the pointer follows the actual stamp
    // geometry exposed by the stroke, including fade, smoothing and jitter.
    const tiltX=p.pose&&p.overrideX?p.tiltX*.9:pen?.tiltX||0;
    const tiltY=p.pose&&p.overrideY?p.tiltY*.9:pen?.tiltY||0;
    function factor(mode,min){
      if(!p.dynamics)return 1;
      const v=mode==="pressure"?pressure(p,pen):mode==="tilt"?clamp(Math.hypot(tiltX,tiltY)/90):1;
      return min/100+(1-min/100)*v;
    }
    return dims(Math.max(1,p.size*factor(p.sizeControl,p.minSize)),p.roundness*factor(p.roundControl,p.minRound),p.shape==="sample"?nib(p.tip):null);
  }
  // Stamps are built only for tiles touched by a stroke. Opacity caps coverage,
  // flow builds up to that cap. Symmetry mirrors the entire oriented stamp.
  function begin(raw,{width,height,fg="#000000",bg="#ffffff",symmetry="off",seed=(Math.random()*4294967296)|0,mono=false,native=null,gpu=null,trace=null}){
    const p=normalize(raw),tiles=new Map(),pending=new Set(),fgRGB=rgb(fg),bgRGB=rgb(bg);
    let nativeDirty=null;
    const primary=p.shape==="sample"?nib(p.tip):null,secondary=p.dual?nib(p.dualTip):null;
    const footprint={w:0,h:0,angle:0};
    const tex=p.texture?textureTile(p):null,texK=100/p.textureScale,contrast=Math.pow(2,p.contrast/50);
    let next=0,dualNext=0,prev=null,rawPt=null,lastDab=null,firstAngle=null,initialColor=null,serial=0,rng=seed|0,travel=0,lastAngle=0;
    const motion=p.motionFilter/100,motionExpr=p.motionExpr/100,motionActive=motion>0;
    // 零相位动作过滤：对称 Hann 窗 FIR，而不是因果跟随。中心点两侧等权平均，
    // 不会像指数平滑那样把整条曲线往后拖或把曲线压扁。表达量缩短窗口，
    // 把更多手部细节放回来；动作过滤越强，表达量的影响越小。
    let mfBuf=[],mfSettled=0,mfHalf=0,mfKernel=null;
    if(motionActive){
      const base=1+Math.round(5*motion);
      mfHalf=Math.max(1,Math.round(base*(1-.65*motionExpr*(1-.5*motion))));
      const weights=[];let total=0;
      for(let i=-mfHalf;i<=mfHalf;i++){
        const t=(i+mfHalf+1)/(2*mfHalf+2);
        const h=.5-.5*Math.cos(Math.PI*2*t);
        weights.push(h);total+=h;
      }
      mfKernel=weights.map(v=>v/total);
    }
    let lastMove=null,currentSpeed=0,smoothedPressure=null;
    const pressureAmt=p.pressureSmooth/100;
    const random=()=>{rng=(Math.imul(rng,1664525)+1013904223)|0;return (rng>>>0)/4294967296};
    const signed=()=>random()*2-1;
    const hv=symmetry==="both"||symmetry==="vertical",vv=symmetry==="both"||symmetry==="horizontal";
    function tileAt(tx,ty){
      const key=ty*65536+tx;
      let t=tiles.get(key);
      if(!t){
        const x=tx*stepTile,y=ty*stepTile,w=Math.min(stepTile,width-x),h=Math.min(stepTile,height-y);
        t={x,y,w,h,data:new Uint8ClampedArray(w*h*4),second:p.dual?new Uint8ClampedArray(w*h):null,dirty:null};
        tiles.set(key,t);
      }
      return t;
    }
    function textureValue(x,y,alpha,depth){
      let v=tex[((Math.floor(y*texK)&127)<<7)|(Math.floor(x*texK)&127)]/255;
      if(p.invert)v=1-v;
      v=clamp((v-.5)*contrast+.5+p.brightness/100);
      const mod=p.textureMode==="subtract"?Math.max(0,alpha+v-1):p.textureMode==="darken"?Math.min(alpha,v):p.textureMode==="overlay"?(v<.5?alpha*2*v:alpha+alpha*(1-alpha)*(2*v-1)):alpha*v;
      return alpha+(mod-alpha)*depth;
    }
    function stamp(x,y,size,round,angle,flipX,flipY,col,flow,cap,depth,dual,main){
      const sample=dual?secondary:primary,square=(dual?p.dualTip:p.shape)==="square",hard=dual?1:p.hard/100;
      const [w,h]=dims(size,round,sample),c=Math.cos(angle),s=Math.sin(angle),rx=Math.abs(c)*w*.5+Math.abs(s)*h*.5,ry=Math.abs(s)*w*.5+Math.abs(c)*h*.5;
      if(main){footprint.w=w;footprint.h=h;footprint.angle=angle/rad}
      const mxx=(flipX?-2:2)*c/w,mxy=(flipX?-2:2)*s/w,myx=(flipY?2:-2)*s/h,myy=(flipY?-2:2)*c/h;
      const aa=clamp(Math.max(1/w,1/h),.001,1),one=size<=1.01,fadeEdge=Math.max(.00001,1-hard);
      const x0=Math.max(0,Math.floor(one?x:x-rx-.5)),y0=Math.max(0,Math.floor(one?y:y-ry-.5));
      const x1=Math.min(width,one?x0+1:Math.ceil(x+rx+.5)),y1=Math.min(height,one?y0+1:Math.ceil(y+ry+.5));
      if(x1<=x0||y1<=y0||one&&(x<0||y<0)||cap<=0||flow<=0)return;
      const sw=sample?.width||0,sh=sample?.height||0,bits=sample?.alpha,soft=hard<1;
      for(let ty=Math.floor(y0/stepTile);ty*stepTile<y1;ty++)for(let tx=Math.floor(x0/stepTile);tx*stepTile<x1;tx++){
        const t=tileAt(tx,ty),xA=Math.max(t.x,x0),yA=Math.max(t.y,y0),xB=Math.min(t.x+t.w,x1),yB=Math.min(t.y+t.h,y1);
        const data=t.data,second=t.second;
        let changed=false,chX0=1<<30,chY0=1<<30,chX1=-1,chY1=-1;
        for(let j=yA;j<yB;j++){
          const dx0=xA+.5-x,dy=j+.5-y;
          let u=dx0*mxx+dy*mxy,v=dx0*myx+dy*myy,idx=(j-t.y)*t.w+xA-t.x;
          for(let i=xA;i<xB;i++,idx++,u+=mxx,v+=myx){
            const k=idx*4,old=dual?second[idx]:data[k+3];
            if(old>=cap*255&&!(p.colors&&p.perTip))continue;
            let a=1;
            if(!one){
              if(sample){
                if(u<-1||u>1||v<-1||v>1)continue;
                const xx=(u+1)*.5*(sw-1),yy=(v+1)*.5*(sh-1),xi=xx|0,yi=yy|0,f=xx-xi,g=yy-yi;
                const b=yi*sw+xi,b2=yi+1<sh?b+sw:b,off=xi+1<sw?1:0;
                a=((bits[b]*(1-f)+bits[b+off]*f)*(1-g)+(bits[b2]*(1-f)+bits[b2+off]*f)*g)/255;
                if(soft)a*=hard+(1-hard)*clamp(1-(u*u+v*v)*.84);
              }else{
                const d=square?Math.max(Math.abs(u),Math.abs(v)):Math.sqrt(u*u+v*v);
                if(soft){const f=clamp((d-hard)/fadeEdge);a=1-f*f*(3-2*f)}
                else a=clamp((1-d)/(aa*2)+.5);
              }
            }
            if(a<=0)continue;
            if(i<chX0)chX0=i;if(i>chX1)chX1=i;if(j<chY0)chY0=j;if(j>chY1)chY1=j;
            if(dual){second[idx]=old+(255-old)*a;changed=true;continue}
            if(tex&&p.texEach)a=textureValue(u*w*.5,v*h*.5,a,depth);
            if(p.wet)a*=1-p.wetAmount*.004;
            const delta=Math.max(0,cap*255-old)*a*flow;
            if(delta<.5&&!(old&&p.colors&&p.perTip))continue;
            if(old&&p.colors&&p.perTip){
              const blend=Math.max(delta/Math.max(1,old+delta),a*flow*cap);
              data[k]+=(col[0]-data[k])*blend;data[k+1]+=(col[1]-data[k+1])*blend;data[k+2]+=(col[2]-data[k+2])*blend;
            }else{data[k]=col[0];data[k+1]=col[1];data[k+2]=col[2]}
            data[k+3]=old+delta;changed=true;
          }
        }
        if(changed){
          pending.add(t);
          const d=t.dirty;
          if(!d)t.dirty={x0:chX0,y0:chY0,x1:chX1+1,y1:chY1+1};
          else{if(chX0<d.x0)d.x0=chX0;if(chY0<d.y0)d.y0=chY0;if(chX1+1>d.x1)d.x1=chX1+1;if(chY1+1>d.y1)d.y1=chY1+1}
        }
      }
    }
    function spray(pt,dir,dual){
      const pen=pt.pen;
      const pr=pressure(p,pen),tiltX=p.pose&&p.overrideX?p.tiltX*.9:pen?.tiltX||0,tiltY=p.pose&&p.overrideY?p.tiltY*.9:pen?.tiltY||0;
      const tilt=clamp(Math.hypot(tiltX,tiltY)/90),twist=p.pose&&p.overrideRotation?p.rotation:pen?.twist||0;
      const control=(value,min=0)=>{
        let n=value==="pressure"?pr:value==="tilt"?tilt:value==="fade"?clamp(1-serial/p.fade):value==="twist"?twist/360:1;
        return min/100+(1-min/100)*n;
      };
      const dyn=p.dynamics&&!dual;
      let base=dual?p.dualSize:dyn?p.size*control(p.sizeControl,p.minSize):p.size;
      if(!dual){
        if(p.taperStart){
          const taperLen=Math.max(2,p.size*(.5+3.5*p.taperStart/100));
          const t=clamp(travel/taperLen),smooth=t*t*(3-2*t);
          base*=.12+.88*smooth;
        }
        if(p.speedSize)base*=Math.max(.08,1-p.speedSize/100*currentSpeed);
      }
      const scatter=dual?p.dualScatter:p.scattering?p.scatter*control(p.scatterControl):0,both=dual?p.dualBoth:p.scatterBoth;
      const count=dual?p.dualCount:p.scattering?Math.max(1,Math.round(p.count*(1-random()*p.countJitter/100))):1;
      const cap=!dual&&p.transfer?control(p.opacityControl,p.minOp)*(1-random()*p.opJitter/100):1;
      let flow=dual?1:p.flow/100*(p.transfer?control(p.flowControl,p.minFlow)*(1-random()*p.flowJitter/100):1);
      if(!dual&&p.speedFlow)flow*=Math.max(.08,1-p.speedFlow/100*currentSpeed);
      let angle=dual?0:p.angle*rad;
      if(dyn)switch(p.angleControl){
        case "initial":angle+=firstAngle??dir;break;
        case "direction":angle+=dir;break;
        case "tilt":angle+=Math.atan2(tiltY,tiltX);break;
        case "twist":angle+=twist*rad;break;
        case "pressure":case "fade":angle+=Math.PI*2*control(p.angleControl);break;
      }
      // Apple Pencil Pro 等支持笔杆滚转（PointerEvent.twist）的触控笔：
      // 实时把笔杆旋转角度叠加到笔尖朝向，异形/有角度的笔刷会跟着转动。
      if(p.twistRoll&&p.angleControl!=="twist"&&pen&&Number.isFinite(pen.twist)&&pen.twist)angle+=pen.twist*rad;
      for(let n=0;n<count;n++){
        const size=Math.max(1,base*(dyn?1-random()*p.sizeJitter/100:1));
        let x=pt.x,y=pt.y;
        if(scatter){
          const cross=signed()*size*scatter/100,along=both?signed()*size*scatter/100:0;
          x+=along*Math.cos(dir)-cross*Math.sin(dir);y+=along*Math.sin(dir)+cross*Math.cos(dir);
        }
        const turn=angle+(dyn&&p.angleJitter?signed()*p.angleJitter*rad:0);
        const round=dual?100:p.roundness*(dyn?control(p.roundControl,p.minRound)*(1-random()*p.roundJitter/100):1);
        const fx=dual?p.dualFlip:p.flipX!==(dyn&&p.randomX&&random()<.5),fy=dual?false:p.flipY!==(dyn&&p.randomY&&random()<.5);
        let col=fgRGB;
        if(!dual&&p.colors&&!mono){
          if(!initialColor||p.perTip){
            const mix=clamp((p.colorControl==="off"?0:1-control(p.colorControl))+random()*p.colorJitter/100);
            initialColor=hueShift(fgRGB.map((a,i)=>a+(bgRGB[i]-a)*mix),signed()*p.hueJitter/100,signed()*p.satJitter/100,signed()*p.brightJitter/100,p.purity/100);
          }
          col=initialColor;
        }
        const depth=tex&&p.texEach?p.depth/100*control(p.depthControl,p.minDepth)*(1-random()*p.depthJitter/100):1;
        const dab=(cx,cy,a,hFlip,vFlip,main=false)=>{
          if(gpu){
            const gs=dual?secondary:primary;
            const [w,h]=dims(size,round,gs);
            if(main){footprint.w=w;footprint.h=h;footprint.angle=a/rad}
            const c=Math.cos(a),s=Math.sin(a),hw=w*.5,hh=h*.5;
            const rx=Math.abs(c)*hw+Math.abs(s)*hh+2,ry=Math.abs(s)*hw+Math.abs(c)*hh+2;
            const x0=Math.max(0,Math.floor(cx-rx)),y0=Math.max(0,Math.floor(cy-ry)),x1=Math.min(width,Math.ceil(cx+rx)),y1=Math.min(height,Math.ceil(cy+ry));
            if(x1>x0&&y1>y0){
              if(!nativeDirty)nativeDirty={x0,y0,x1,y1};
              else{if(x0<nativeDirty.x0)nativeDirty.x0=x0;if(y0<nativeDirty.y0)nativeDirty.y0=y0;if(x1>nativeDirty.x1)nativeDirty.x1=x1;if(y1>nativeDirty.y1)nativeDirty.y1=y1}
              gpu({x:cx,y:cy,ax:c*hw,ay:s*hw,bx:-s*hh,by:c*hh,flipX:hFlip?-1:1,flipY:vFlip?-1:1,col,gain:flow,cap,depth:tex?(p.texEach?depth:p.depth/100):0,main});
            }
            return;
          }
          if(native){
            const [w,h]=dims(size,round,null);
            if(main){footprint.w=w;footprint.h=h;footprint.angle=a/rad}
            const c=Math.cos(a),s=Math.sin(a),rx=Math.abs(c)*w*.5+Math.abs(s)*h*.5+2,ry=Math.abs(s)*w*.5+Math.abs(c)*h*.5+2;
            const x0=Math.max(0,Math.floor(cx-rx)),y0=Math.max(0,Math.floor(cy-ry)),x1=Math.min(width,Math.ceil(cx+rx)),y1=Math.min(height,Math.ceil(cy+ry));
            if(x1>x0&&y1>y0){
              if(!nativeDirty)nativeDirty={x0,y0,x1,y1};
              else{if(x0<nativeDirty.x0)nativeDirty.x0=x0;if(y0<nativeDirty.y0)nativeDirty.y0=y0;if(x1>nativeDirty.x1)nativeDirty.x1=x1;if(y1>nativeDirty.y1)nativeDirty.y1=y1}
              native(cx,cy,size,round,a,col,main);
            }
            return;
          }
          stamp(cx,cy,size,round,a,hFlip,vFlip,col,flow,cap,depth,dual,main);
        };
        dab(x,y,turn,fx,fy,!dual);
        if(hv&&Math.abs(x-width/2)>.001)dab(width-x,y,-turn,!fx,fy);
        if(vv&&Math.abs(y-height/2)>.001)dab(x,height-y,-turn,fx,!fy);
        if(hv&&vv&&Math.abs(x-width/2)>.001&&Math.abs(y-height/2)>.001)dab(width-x,height-y,turn,!fx,!fy);
      }
      if(!dual){serial++;lastDab=pt}
      const step=Math.max(.55,base*(dual?p.dualSpacing:p.spacingOn?p.spacing:1)/100);
      // Percentage spacing that looks fine on a 20px brush turns into visible
      // separate circles on a 300–500px brush (12% of 500px is a 60px gap).
      // Cap the physical gap for plain opaque round/square brushes so large
      // strokes keep a continuous, smooth edge without touching deliberate
      // dotted/textured presets (large spacing, scattering, texture, wet).
      if(!dual&&p.flow>=98&&!p.scattering&&!p.texture&&!p.noise&&!p.wet&&p.spacing<=30&&(p.shape==="round"||(p.shape==="square"&&p.angleJitter===0)))
        return Math.min(step,Math.max(1.1,base*.05));
      return step;
    }
    // Angles wrap at 360°. A nib turned from 359° to 1° travels through zero.
    const rollDelta=(from,to)=>((to-from+540)%360)-180;
    function interpolatePt(a,b,t){
      const value=k=>(a.pen?.[k]||0)*(1-t)+(b.pen?.[k]||0)*t;
      return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,pen:b.pen?{pressure:value("pressure"),tiltX:value("tiltX"),tiltY:value("tiltY"),twist:((a.pen?.twist||0)+rollDelta(a.pen?.twist||0,b.pen.twist||0)*t+360)%360}:null};
    }
    function line(pt){
      if(!prev){
        prev=pt;next=spray(pt,0,false);
        if(p.dual)dualNext=spray(pt,0,true);
        return;
      }
      const dx=pt.x-prev.x,dy=pt.y-prev.y,dist=Math.hypot(dx,dy);
      if(dist<.001){
        // 只在喷枪等持续堆积模式下原地补充颜料。普通画笔落笔停驻时压力抖动
        // 若反复喷点，会在起点叠出明显更大的圆斑。
        if(p.build&&pt.pen&&Math.abs((pt.pen.pressure||0)-(prev.pen?.pressure||0))>.003)spray(pt,lastAngle,false);
        prev=pt;return;
      }
      lastAngle=Math.atan2(dy,dx);firstAngle??=lastAngle;
      for(;next<=dist+1e-6;){
        next+=spray(interpolatePt(prev,pt,next/dist),lastAngle,false);
      }
      next-=dist;
      if(p.dual){
        for(;dualNext<=dist+1e-6;)dualNext+=spray(interpolatePt(prev,pt,dualNext/dist),lastAngle,true);
        dualNext-=dist;
      }
      travel+=dist;prev=pt;
    }
    function feed(pt,straight=false){
      if(!prev||!p.smoothing||!p.smooth||straight)line(pt);
      else line(interpolatePt(prev,pt,1-.89*p.smooth/100));
    }
    function motionCenter(i){
      const buf=mfBuf,origin=buf[Math.max(0,Math.min(buf.length-1,i))]?.pen?.twist||0;let x=0,y=0,pressure=0,tx=0,ty=0,tw=0,psum=0,lastPen=null;
      for(let k=-mfHalf;k<=mfHalf;k++){
        const j=Math.max(0,Math.min(buf.length-1,i+k)),q=buf[j],w=mfKernel[k+mfHalf];
        x+=q.x*w;y+=q.y*w;
        if(q.pen){pressure+=(q.pen.pressure??1)*w;tx+=(q.pen.tiltX||0)*w;ty+=(q.pen.tiltY||0)*w;tw+=rollDelta(origin,q.pen.twist||0)*w;psum+=w;lastPen=q.pen}
      }
      const held=buf[Math.max(0,Math.min(buf.length-1,i))];
      const pen=psum>0?{...lastPen,pressure:clamp(pressure/psum),tiltX:tx/psum,tiltY:ty/psum,twist:(origin+tw/psum+360)%360}:held.pen;
      return {x,y,pen};
    }
    function point(x,y,pen=null,straight=false){
      if(!Number.isFinite(x)||!Number.isFinite(y))return;
      if(trace)trace.push({x,y,pen,straight});
      const cx=clamp(x,-width*2-2000,width*3+2000),cy=clamp(y,-height*2-2000,height*3+2000);
      if(pen&&pressureAmt){
        const raw=clamp(pen.pressure??1);
        if(smoothedPressure===null||(raw>0&&smoothedPressure<=0))smoothedPressure=raw;
        else smoothedPressure+=(raw-smoothedPressure)*(1-.9*pressureAmt);
        pen={...pen,pressure:clamp(smoothedPressure)};
      }
      if(lastMove){
        const t=Number.isFinite(pen?.t)&&pen.t>0?pen.t:lastMove.t+8;
        const dt=Math.max(1,t-lastMove.t);
        currentSpeed=clamp(Math.hypot(cx-lastMove.x,cy-lastMove.y)/dt/1.5);
        lastMove={x:cx,y:cy,t};
      }else lastMove={x:cx,y:cy,t:Number.isFinite(pen?.t)?pen.t:0};
      rawPt={x:cx,y:cy,pen};
      if(straight){
        // A modifier key may change in the middle of a smoothed stroke.
        // Discard the old look-ahead so it cannot bend back after a straight segment.
        mfBuf.length=0;mfSettled=0;feed(rawPt,true);return;
      }
      if(!motionActive){feed(rawPt,false);return}
      if(!mfBuf.length){mfBuf.push(rawPt);mfSettled=1;feed(rawPt,false);return}
      mfBuf.push(rawPt);
      while(mfBuf.length-1-mfSettled>=mfHalf){
        const pt=motionCenter(mfSettled);mfSettled++;
        feed(pt,false);
      }
      // Only keep the samples needed by the centered motion kernel.
      if(mfSettled>mfHalf+128){mfBuf.splice(0,mfSettled-mfHalf);mfSettled=mfHalf}
    }
    function finish(){
      if(!prev)return;
      if(motionActive&&mfBuf.length){
        while(mfSettled<mfBuf.length){const pt=motionCenter(mfSettled);mfSettled++;feed(pt,false)}
        mfBuf=[];
      }
      if(p.catchUp&&(p.smoothing&&p.smooth||motionActive)&&rawPt!==prev)line(rawPt);
      if(travel>0&&lastDab&&(!p.spacingOn||p.spacing<=30)&&Math.hypot(lastDab.x-prev.x,lastDab.y-prev.y)>.54)spray(prev,lastAngle,false);
    }
    function buildup(){
      if(!p.build||!prev)return;
      if(trace)trace.push(null);
      spray(prev,lastAngle,false);if(p.dual)spray(prev,lastAngle,true);
    }
    function processed(t){
      if(!(tex&&!p.texEach||p.dual||p.noise||p.wet))return t.data;
      const data=t.data.slice();
      for(let j=0,k=3,idx=0;j<t.h;j++)for(let i=0;i<t.w;i++,k+=4,idx++){
        if(!data[k])continue;
        let a=data[k]/255;
        if(p.dual){
          const b=t.second[idx]/255;
          a=p.dualMode==="darken"?Math.min(a,b):p.dualMode==="burn"?Math.max(0,a+b-1):p.dualMode==="overlay"?a*b*(2-a*b):a*b;
        }
        if(p.wet){
          // More pigment at the rim and a lighter wash in the interior.
          const strength=p.wetAmount/100;
          a=clamp(a*(1-.54*strength)+Math.sin(a*Math.PI)*.42*strength);
        }
        if(tex&&!p.texEach)a=textureValue(t.x+i,t.y+j,a,p.depth/100);
        if(p.noise)a*=1-p.noiseAmount/100*hash(t.x+i,t.y+j,seed);
        data[k]=255*clamp(a);
      }
      return data;
    }
    function flush(fn){
      if(native||gpu){
        if(!nativeDirty)return null;
        const d=nativeDirty;nativeDirty=null;
        return {x:d.x0,y:d.y0,w:d.x1-d.x0,h:d.y1-d.y0};
      }
      if(!pending.size)return null;
      let l=width,r=0,top=height,b=0;
      for(const t of pending){
        const d=t.dirty||{x0:t.x,y0:t.y,x1:t.x+t.w,y1:t.y+t.h};
        l=Math.min(l,d.x0);r=Math.max(r,d.x1);top=Math.min(top,d.y0);b=Math.max(b,d.y1);
        fn(t,processed(t));
        t.dirty=null;
      }
      pending.clear();return {x:l,y:top,w:r-l,h:b-top};
    }
    function preview(){
      if(!motionActive||mfSettled>=mfBuf.length)return null;
      const out=[];if(prev)out.push(prev);
      for(let i=Math.max(1,mfSettled);i<mfBuf.length;i++)out.push(mfBuf[i]);
      return out.length>=2?out:null;
    }
    return {point,finish,flush,buildup,preview,tiles,footprint,get end(){return prev},get rawEnd(){return rawPt}};
  }
  return {normalize,groups,ranges,options,nib,dims,begin,cursor};
}
