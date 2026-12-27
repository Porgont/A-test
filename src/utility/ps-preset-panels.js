// Dockable palettes. All commands resolve the current document at invocation;
// saved presets contain values, never layer handles, images or undo records.
function createPsPresetPanels(api){
  const panes=new Map(),storageKey="pugua.ps.preset-panels.v1";
  const bundles={toolPresets:[],styles:[]};
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const color=v=>typeof v==="string"&&/^#[a-f0-9]{6}$/i.test(v);
  const el=(tag,cls="",text="")=>{
    const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n;
  };
  function label(n,text){
    n.title=text;n.setAttribute("aria-label",text);return n;
  }
  function button(text,id="",tip=text){
    const n=label(el("button","",text),tip);n.type="button";
    if(id)n.dataset.presetAction=id;
    return n;
  }
  function field(name,key,type,lo,hi,value){
    const n=label(el("input"),name);n.type=type;n.dataset.presetKey=key;
    if(lo!=null)n.min=lo;if(hi!=null)n.max=hi;
    if(type==="number")n.addEventListener("change",()=>{if(Number.isFinite(n.valueAsNumber))n.value=number(n,lo)});
    if(type==="checkbox")n.checked=!!value;
    else if(value!=null)n.value=value;
    return n;
  }
  function set(n,v){
    if(document.activeElement===n||n.classList.contains("ps-scrubbing"))return;
    if(n.type==="checkbox")n.checked=!!v;
    else if(n.value!==String(v))n.value=v;
  }
  function number(n,fallback){
    const v=n.valueAsNumber;
    return Number.isFinite(v)?clamp(v,+n.min,+n.max):fallback;
  }
  function select(name,key,choices){
    const n=label(el("select"),name);n.dataset.presetKey=key;
    for(const [v,s] of choices)n.add(new Option(s,v));return n;
  }
  function line(...items){
    const n=el("div","ps-pp-row");n.append(...items);return n;
  }
  function pair(name,control){
    const l=el("label","ps-pp-pair");l.append(el("span","",name),control);return l;
  }
  function canvas(w,h){
    const c=el("canvas");c.width=w;c.height=h;c.setAttribute("aria-hidden","true");return c;
  }
  function pressed(b,on){
    if(b.getAttribute("aria-pressed")!==String(on))b.setAttribute("aria-pressed",String(on));
  }
  const toolLabels={
    move:"移动",select:"选框",lasso:"套索",wand:"魔棒",quick:"快速选择",crop:"裁剪",
    brush:"画笔",eraser:"橡皮擦",pencil:"铅笔",mixer:"混合器画笔",replaceColor:"颜色替换",
    clone:"仿制图章",heal:"污点修复",patch:"修补",histbrush:"历史记录画笔",mosaic:"马赛克",
    fill:"油漆桶",gradient:"渐变",shape:"形状",text:"文字",pen:"钢笔",freePen:"自由钢笔",
    curvePen:"弯度钢笔",addAnchor:"添加锚点",deleteAnchor:"删除锚点",convertPoint:"转换点",pathSelect:"路径选择",directSelect:"直接选择",eyedropper:"吸管",hand:"抓手",zoom:"缩放"
  };
  function mount(k,pane){
    if(panes.has(k))return;
    const root=el("div","ps-pp");root.dataset.presetPanel=k;pane.append(root);
    root.addEventListener("keydown",e=>{
      if(e.key==="Enter"&&e.target.type==="number"){e.preventDefault();e.target.blur()}
    });
    const start={brushes:brushPalette,cloneSource:clonePalette,shapes:shapePalette,styles:()=>library(root,k),
      toolPresets:()=>library(root,k),materials:materialPalette}[k];
    if(start)panes.set(k,start(root));
  }
  function refresh(k){panes.get(k)?.(api.read())}
  api.onOptionsChanged(api.invalidate);

  function brushPalette(root){
    const pick=select("绘画工具","tool",[["brush","画笔"],["eraser","橡皮擦"]]);
    const settings=button("画笔设置","settings","画笔设置 (F5)"),library=button("管理画笔","library");
    const search=field("搜索画笔","search","search"),category=select("画笔分类","category",[]);
    search.placeholder="搜索画笔";
    const size=field("大小","size","number",1,500),opacity=field("不透明度","opacity","number",1,100);
    const list=el("div","ps-pp-brush-list");
    root.append(line(pick,settings,library),line(pair("大小",size),pair("不透明度",opacity)),line(search,category),list);
    let groupsKey="",rowsKey="";
    const observer=typeof IntersectionObserver==="function"?new IntersectionObserver(items=>{
      for(const it of items)if(it.isIntersecting){
        const c=it.target;observer.unobserve(c);
        if(c.isConnected)c.paint();
      }
    },{root:list,rootMargin:"60px"}):null;
    function choose(which){
      const opts=which==="eraser"?{eraserType:"brush"}:{};
      if(api.read().tool!==which||which==="eraser"&&api.read().opts.eraserType!=="brush")api.select(which,opts);
    }
    pick.onchange=()=>{choose(pick.value);refresh("brushes")};
    settings.onclick=()=>{choose(pick.value);api.brushes.open("settings")};
    library.onclick=()=>{choose(pick.value);api.brushes.open("library")};
    for(const n of [size,opacity])n.onchange=()=>{
      const key=n.dataset.presetKey;
      const v=number(n,api.brushes.current(pick.value)[key]);
      choose(pick.value);api.brushes.palette.update({[key]:v});n.value=v;api.invalidate();
    };
    search.oninput=category.onchange=()=>refresh("brushes");
    return m=>{
      const which=m.tool==="eraser"?"eraser":"brush",cfg=api.brushes.current(which);
      set(pick,which);set(size,cfg.size);set(opacity,cfg.opacity);
      const all=api.brushes.palette.rows(),groups=[...new Set(all.map(p=>p.group))];
      const next=JSON.stringify(groups);
      if(next!==groupsKey){
        groupsKey=next;const previous=category.value;
        category.replaceChildren(new Option("全部画笔","all"),new Option("最近使用","recent"),new Option("已收藏","favorites"));
        groups.forEach((g,i)=>category.add(new Option(g||"未分组","g"+i)));
        category.value=previous||"all";if(!category.value)category.value="all";
      }
      const q=search.value.toLowerCase().trim(),group=category.value;
      const rows=all.filter(p=>(group==="all"||group==="recent"&&p.recent>=0||group==="favorites"&&p.favorite||
        group[0]==="g"&&p.group===groups[+group.slice(1)])&&(!q||[p.name,p.group].join(" ").toLowerCase().includes(q)));
      if(group==="recent")rows.sort((a,b)=>a.recent-b.recent);
      const ink=document.documentElement.dataset.psTheme==="light"?"#24262c":"#edf1fc";
      const key=JSON.stringify([ink,rows.map(p=>[p.id,p.name,p.group,p.size])]);
      if(rowsKey!==key){
        rowsKey=key;observer?.disconnect();list.replaceChildren();
        for(const p of rows){
          const b=button("","",p.group+" · "+p.name),c=canvas(252,54);
          b.dataset.presetBrush=p.id;
          b.append(el("span","",p.name),el("small","",p.size+" px"),c);list.append(b);
          c.paint=()=>api.brushes.palette.sample(c,p.id,ink);
          if(observer)observer.observe(c);else c.paint();
          b.onclick=()=>{
            choose(pick.value);
            if(!api.brushes.palette.select(p.id))api.toast("画笔预设已移除");
            refresh("brushes");
          };
        }
        if(!rows.length)list.append(el("p","ps-pp-note","没有匹配的画笔"));
        list.scrollTop=0;
      }
      for(const b of list.querySelectorAll("button"))pressed(b,b.dataset.presetBrush===cfg.id);
    };
  }

  // The clone tool samples the composite. Each document has five independent
  // source positions and transforms. A linked offset is established on the
  // first stamp rather than when the source is chosen.
  const sources=new WeakMap();
  const base=()=>({sx:100,sy:100,angle:0,flipX:false,flipY:false,opacity:100,hard:100,aligned:false,fixed:false});
  function groupFor(doc){
    if(!doc)return null;
    let g=sources.get(doc);
    if(!g){g={index:0,slots:Array(5).fill(null)};sources.set(doc,g)}
    return g;
  }
  function source(doc){
    const g=doc&&sources.get(doc);return g?.slots[g.index]||null;
  }
  function sample(pt){
    const g=groupFor(api.document());if(!g)return null;
    const {w,h}=api.read();
    const src=g.slots[g.index]={...base(),...g.slots[g.index],x:clamp(pt.x,0,w-1),y:clamp(pt.y,0,h-1),ox:0,oy:0,fixed:false};
    api.invalidate();return src;
  }
  let tip=null;
  function stamp(ctx,src,x,y,size){
    if(!src||src.sx===100&&src.sy===100&&!src.angle&&!src.flipX&&!src.flipY&&src.opacity===100&&src.hard===100)return false;
    const edge=Math.ceil(size/2)+1,r=size/2;
    if(!tip||tip.width!==edge*2)tip=canvas(edge*2,edge*2);
    const c=tip.getContext("2d");c.clearRect(0,0,edge*2,edge*2);
    c.save();c.translate(edge,edge);c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.clip();
    c.save();c.translate(src.x-src.ox-x,src.y-src.oy-y);c.rotate(src.angle*Math.PI/180);
    c.scale(src.sx/(src.flipX?-100:100),src.sy/(src.flipY?-100:100));c.drawImage(api.canvas,-src.x,-src.y);
    c.restore();
    if(src.hard<100){
      const g=c.createRadialGradient(0,0,r*src.hard/100,0,0,r);
      g.addColorStop(0,"#fff");g.addColorStop(1,"#ffffff00");c.globalCompositeOperation="destination-in";
      c.fillStyle=g;c.fillRect(-edge,-edge,edge*2,edge*2);
    }
    c.restore();
    ctx.save();ctx.globalAlpha*=src.opacity/100;ctx.drawImage(tip,x-edge,y-edge);ctx.restore();return true;
  }
  function clonePalette(root){
    const slots=el("div","ps-pp-slots"),grid=el("div","ps-pp-fields"),notes=el("p","ps-pp-note");
    const choose=button("仿制图章","clone"),center=button("取画布中心","center"),reset=button("重置变换","reset");
    const controls={};
    for(const [k,text,min,max] of [["x","源 X",0,1],["y","源 Y",0,1],["sx","宽度 %",5,800],["sy","高度 %",5,800],
      ["angle","角度 °",-180,180],["size","大小",4,160],["opacity","不透明度",1,100],["hard","硬度",0,100]]){
      const n=controls[k]=field(text,k,"number",min,max);grid.append(pair(text,n));
    }
    const flags=line();
    for(const [k,text] of [["flipX","水平翻转"],["flipY","垂直翻转"],["aligned","对齐"]]){
      const n=controls[k]=field(text,k,"checkbox");flags.append(pair(text,n));
    }
    root.append(line(choose,center,reset),slots,grid,flags,notes);
    const use=()=>{if(api.read().tool!=="clone")api.select("clone")};
    choose.onclick=use;
    center.onclick=()=>{use();const {w,h}=api.read();api.setSource(sample({x:Math.floor(w/2),y:Math.floor(h/2)}));refresh("cloneSource")};
    reset.onclick=()=>{
      const s=source(api.document());if(s)Object.assign(s,base());refresh("cloneSource");
    };
    for(let i=0;i<5;i++){
      const b=button("","slot","仿制源 "+(i+1));b.dataset.sourceSlot=i;
      b.append(canvas(80,52),el("span","",String(i+1)));slots.append(b);
      b.onclick=()=>{
        use();const g=groupFor(api.document());if(!g)return;
        g.index=i;api.setSource(g.slots[i]);refresh("cloneSource");
      };
    }
    for(const [k,n] of Object.entries(controls)){
      n.onchange=()=>{
        const src=source(api.document());
        if(k==="size")api.settings({cloneSize:number(n,30)});
        else if(src){
          src[k]=n.type==="checkbox"?n.checked:number(n,src[k]);
          if(["x","y","aligned"].includes(k))src.fixed=false;
          api.setSource(src);
        }
        refresh("cloneSource");
      };
    }
    return m=>{
      const doc=api.document(),g=groupFor(doc),src=source(doc);
      choose.disabled=center.disabled=!doc;reset.disabled=!src;
      pressed(choose,m.tool==="clone");
      controls.x.max=Math.max(0,m.w-1);controls.y.max=Math.max(0,m.h-1);
      for(const [k,n] of Object.entries(controls)){
        n.disabled=!doc||!src&&k!=="size";
        const v=k==="size"?m.opts.cloneSize:src?.[k];
        set(n,typeof v==="number"?+v.toFixed(2):v??"");
      }
      for(const b of slots.children){
        const i=Number(b.dataset.sourceSlot),s=g?.slots[i];
        pressed(b,i===g?.index);b.disabled=!doc;
        const c=b.firstChild,p=c.getContext("2d");p.clearRect(0,0,80,52);
        if(s)p.drawImage(api.canvas,s.x-40,s.y-26,80,52,0,0,80,52);
      }
      notes.textContent=src?"在画布上涂抹，按住 Alt 单击可重新取样。":"选一个源位，按住 Alt 单击画布取样。";
    };
  }

  function shapePalette(root){
    const grid=el("div","ps-pp-grid"),fields=el("div","ps-pp-fields");
    const mode=select("新建图层类型","shapeMode",[["smart","智能对象"],["vector","形状"]]);
    const fill=field("填充","fill","color"),stroke=field("描边","stroke","color");
    const width=field("宽度","width","number",1,16384),height=field("高度","height","number",1,16384);
    const strokeWidth=field("描边宽度","shapeWidth","number",0,500);
    const create=button("居中创建","create"),precise=button("精确创建…","precise");
    const outline=field("启用描边","shapeStroke","checkbox"),solid=field("启用填充","shapeFill","checkbox");
    const paint=(name,c,flag)=>{
      const group=el("div","ps-pp-pair");group.append(pair(name,flag),c);return group;
    };
    fields.append(pair("宽度",width),pair("高度",height),paint("填充",fill,solid),paint("描边",stroke,outline),
      pair("线宽",strokeWidth),mode);
    root.append(grid,fields,line(create,precise));
    const names=Object.entries(api.shapeNames).filter(([k])=>k!=="custom");
    for(const [k,data] of Object.entries(api.custom))names.push([k,data.name]);
    const options=k=>Object.hasOwn(api.custom,k)?{shapeType:"custom",shapeCustom:k}:{shapeType:k};
    for(const [id,text] of names){
      const b=button("","",text),c=canvas(84,64),{shapeType:type,shapeCustom:custom}=options(id);
      b.dataset.presetShape=id;
      api.drawShape(c.getContext("2d"),{type,custom,x:12,y:9,w:60,h:46,fillOn:true,fill:"#a4b3cb",strokeOn:true,
        stroke:"#a4b3cb",strokeWidth:3,radii:Array(4).fill(id==="roundrect"?10:0),sides:6,points:5,inner:48,
        p0:{x:14,y:47},p1:{x:70,y:17}});
      b.append(c,el("span","",text));grid.append(b);
      b.onclick=()=>{
        api.select("shape",{...options(id),shapeRadius:null});
        refresh("shapes");
      };
      b.ondblclick=()=>create.click();
    }
    let owner=null;
    const selected=()=>{
      const p=api.read().opts;
      return p.shapeType==="custom"?p.shapeCustom:p.shapeType;
    };
    function patch(changed){
      const disabled=["line","arrow"].includes(selected());
      const fillOn=solid.checked&&!disabled,strokeOn=outline.checked||disabled;
      if(!fillOn&&!strokeOn){outline.checked=true;api.toast("请保留填充或描边")}
      const p={shapeMode:mode.value,shapeFill:disabled?api.read().opts.shapeFill:fillOn,shapeStroke:disabled?api.read().opts.shapeStroke:outline.checked,
        shapeWidth:number(strokeWidth,1)};
      if(changed===fill&&color(fill.value)){p.shapeFillColor=fill.value;p.shapeFillPaint=null}
      if(changed===stroke&&color(stroke.value)){p.shapeStrokeColor=stroke.value;p.shapeStrokePaint=null}
      return p;
    }
    for(const n of [mode,fill,stroke,outline,solid,strokeWidth])n.onchange=()=>{api.settings(patch(n));refresh("shapes")};
    function place(request){
      api.settings(patch());
      api.shape(number(width,180),number(height,120),request);
    }
    create.onclick=()=>place(false);precise.onclick=()=>place(true);
    return m=>{
      const p=m.opts,id=selected(),single=["line","arrow"].includes(id);
      for(const b of grid.children)pressed(b,b.dataset.presetShape===id);
      create.disabled=precise.disabled=!m.available;
      const ownerId=api.document()?.id;
      if(owner!==ownerId){
        owner=ownerId;const d=Math.max(1,Math.round(Math.min(320,m.w*.55,m.h*.55)));
        width.value=height.value=d;
      }
      set(mode,p.shapeMode||"smart");set(fill,p.shapeFillColor||m.fg);set(stroke,p.shapeStrokeColor||(single||!p.shapeFill?m.fg:m.bg));
      set(solid,p.shapeFill&&!single);set(outline,p.shapeStroke||single);set(strokeWidth,p.shapeWidth);
      fill.disabled=solid.disabled=outline.disabled=single;
    };
  }

  // Periodic coordinates prevent seams as a tile repeats. The document gets a
  // separate ordinary layer, so opacity, clipping and blending remain editable.
  function texture(id){
    const s=128,c=canvas(s,s),ctx=c.getContext("2d"),image=ctx.createImageData(s,s);
    let seed=77;
    const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296-.5);
    const tau=2*Math.PI/s,tones={
      paper:[224,213,192],linen:[177,158,128],steel:[145,159,178],stone:[166,178,184],
      oak:[173,116,63],leather:[89,58,48]
    };
    const tint=tones[id];
    for(let y=0;y<s;y++){
      const row=rand()*36;
      for(let x=0;x<s;x++){
        const a=x*tau,b=y*tau,grain=rand(),i=(y*s+x)*4;
        let v=0;
        if(id==="linen")v=28*Math.cos(a*32)+21*Math.cos(b*32)+16*Math.sin(16*a)*Math.sin(16*b)+grain*25;
        if(id==="paper")v=grain*34+Math.cos(a*3+Math.cos(b*4))*4+Math.sin(9*b+Math.sin(18*a))*3;
        if(id==="steel")v=row+grain*20+Math.sin(a+Math.sin(b)*.3)*28+Math.cos(a*2)*15;
        if(id==="stone"){
          const u=Math.sin(a*2+Math.cos(3*b)+Math.sin(3*a)+.4*Math.cos(9*a+b*6)+.18*Math.sin(b*18));
          v=grain*26+18*Math.sin(b*2+a)+12*Math.sin(5*b+4*a)-48*Math.exp(-25*u*u);
        }
        if(id==="oak"){
          const bend=Math.sin(a)*.55+Math.sin(a*4+b*3)*.08+Math.sin(a+b*2)*.5;
          v=grain*22+Math.sin(9*b+bend*5)*21+Math.cos(b*27+bend*15)*7+Math.sin(b*3)*10+row*.25;
        }
        if(id==="leather")v=grain*43+11*Math.sin(18*a+Math.cos(21*b))+14*Math.sin(19*b+Math.cos(14*a));
        for(let j=0;j<3;j++)image.data[i+j]=tint[j]+v;
        image.data[i+3]=255;
      }
    }
    ctx.putImageData(image,0,0);return c;
  }
  function materialPalette(root){
    const choices=[["paper","纤维纸"],["linen","亚麻"],["steel","拉丝金属"],["oak","橡木"],["stone","石纹"],["leather","皮革"]];
    const grid=el("div","ps-pp-grid ps-pp-materials"),fields=el("div","ps-pp-fields");
    const mode=select("混合模式","blend",[["source-over","正常"],["multiply","正片叠底"],["overlay","叠加"],["soft-light","柔光"],["screen","滤色"]]);
    const opacity=field("不透明度","opacity","number",1,100,60),scale=field("缩放","scale","number",5,1000,100);
    const angle=field("角度","angle","number",-180,180,0),clip=field("剪贴到当前图层","clip","checkbox");
    fields.append(mode,pair("不透明度",opacity),pair("缩放 %",scale),pair("角度 °",angle));
    const add=button("添加材质图层","apply");add.className="ps-pp-primary";
    root.append(grid,fields,line(pair("剪贴到当前图层",clip),add));
    let chosen=null;
    function choose(row){
      chosen=row;
      for(const b of grid.children)pressed(b,b.dataset.materialId===chosen.id);
    }
    const items=[...choices.map(([id,name])=>({id,name})),...api.patterns().map((p,index)=>({...p,index}))];
    function load(){
      for(const item of items){
        const b=button("","",item.name),thumb=canvas(128,72),c=thumb.getContext("2d");
        b.dataset.materialId=item.id;
        item.tile=item.index==null?texture(item.id):api.pattern(item.index);
        c.fillStyle=c.createPattern(item.tile,"repeat");c.fillRect(0,0,128,72);
        b.append(thumb,el("span","",item.name));grid.append(b);
        b.onclick=()=>choose(item);b.ondblclick=()=>add.click();
      }
      choose(items[0]);
    }
    add.onclick=()=>{
      if(!chosen)return;
      api.material(chosen.tile,{name:chosen.name,blend:mode.value,scale:number(scale,100),angle:number(angle,0),
        opacity:number(opacity,60),clip:!clip.disabled&&clip.checked});
    };
    return m=>{
      if(!chosen)load();
      add.disabled=!m.available;clip.disabled=!m.canClip;
    };
  }

  const shapeKeys="shapeMode shapeType shapeFill shapeStroke shapeFillColor shapeStrokeColor shapeWidth shapeSides shapePoints shapeInner shapeCustom shapeLockRatio shapeRadius shapeCap shapeAlign shapeDash shapeJoin";
  const optionKeys={
    move:"autoSelect showTransform alignTo",select:"selShape selMode feather",lasso:"lassoMode selMode feather",
    wand:"selMode wandContiguous wandAllLayers tolerance feather",quick:"quickSize quickTol selMode",crop:"cropRatio cropPreset cropPpi cropDelete cropFill",
    brush:"",eraser:"eraserType",pencil:"pencilSize pencilOpacity pencilShape pencilMode pencilAutoErase",
    mixer:"mixerSize mixerHard mixerMix mixerWet mixerFlow",replaceColor:"replaceSize replaceHard replaceTol replaceOpacity replaceMode",
    clone:"cloneSize cloneHard",heal:"healSize healHard healSource",histbrush:"histSize",
    mosaic:"mosaicSize mosaicMode mosaicStrength",fill:"tolerance",gradient:"gradType gradPresetIdx gradReverse gradDither",
    shape:shapeKeys,text:"textFont textWeight textItalic textUnderline textStrike textSize textAlign textColor textVerticalLatin textDir textLeading textTracking"
  };
  function options(tool,values){
    const out={};
    for(const k of optionKeys[tool]?.split(" ")||[]){
      if(!k||!Object.hasOwn(values,k))continue;
      const v=values[k];
      if(typeof v==="boolean"||Number.isFinite(v)&&Math.abs(v)<=32768)out[k]=v;
      else if(typeof v==="string"&&v.length<=128&&!/[<>"'&\x00-\x1f]/.test(v))out[k]=v;
    }
    if(tool==="shape"){
      // A plain fill must also clear a previously selected pattern or gradient.
      out.shapeMode=out.shapeMode==="vector"?"vector":"smart";
      out.shapeRadius??=null;
      for(const key of ["shapeFill","shapeStroke"]){
        const paint=values[key+"Paint"];
        let saved=null;
        if(paint?.type==="gradient"&&Array.isArray(paint.stops)){
          saved={type:"gradient",stops:safeEffect(paint).stops,angle:clamp(+paint.angle||0,-360,360)};
        }else if(paint?.type==="pattern"){
          saved={type:"pattern",index:clamp(Math.trunc(+paint.index)||0,0,api.patterns().length-1),scale:clamp(+paint.scale||100,5,1000)};
        }
        out[key+"Paint"]=saved;
        if(!color(out[key+"Color"]))out[key+"Color"]=null;
      }
    }
    return out;
  }
  function toolSnapshot(m,includeColor){
    const data={tool:m.tool,opts:options(m.tool,m.opts)};
    if(["brush","eraser"].includes(m.tool)){
      data.ink=api.brushes.current(m.tool);
      if(!includeColor)data.ink.captureColor=false;
    }
    if(includeColor)data.colors={fg:m.fg,bg:m.bg};
    return data;
  }
  function restoreTool(data){
    if(!Object.hasOwn(toolLabels,data.tool))return;
    const opts=options(data.tool,data.opts||{});
    const colors=color(data.colors?.fg)&&color(data.colors?.bg)?data.colors:null;
    api.select(data.tool,opts,colors);
    if(["brush","eraser"].includes(data.tool)){
      const p=data.ink;
      if(data.brushId)api.brushes.palette.select(data.brushId);
      else if(p&&!api.brushes.palette.restore(data.tool,{...p,captureColor:false}))api.toast("请先导入此预设使用的画笔笔尖");
    }
    api.invalidate();
  }
  const tools=[
    ["柔边画笔",{tool:"brush",brushId:"soft-round"}],["细铅笔",{tool:"pencil",opts:{pencilSize:3,pencilOpacity:100}}],
    ["硬边橡皮",{tool:"eraser",brushId:"hard-round",opts:{eraserType:"brush"}}],
    ["仿制图章",{tool:"clone",opts:{cloneSize:50}}],
    ["五角星",{tool:"shape",opts:{shapeType:"star",shapePoints:5,shapeInner:40,shapeFill:true,shapeStroke:false}}],
    ["圆角矩形",{tool:"shape",opts:{shapeType:"roundrect",shapeRadius:25,shapeFill:true,shapeStroke:false}}]
  ];
  const shadow={on:true,color:"#050b22",opacity:58,angle:120,dist:10,spread:0,size:14};
  const outline={on:true,size:4,color:"#ffffff",pos:"outside",opacity:100};
  const gradient=(a,b)=>({on:true,angle:105,opacity:100,c1:a,c2:b,stops:[{pos:0,color:a,op:100},{pos:100,color:b,op:100}]});
  const styles=[
    ["柔和投影",{dropShadow:shadow}],["白色描边",{stroke:outline}],
    ["贴纸",{stroke:{...outline,size:8},dropShadow:{...shadow,size:5,dist:7}}],
    ["蓝紫渐变",{gradOverlay:gradient("#1276ef","#9541ed")}],
    ["暖金",{gradOverlay:gradient("#ffef94","#c9631c"),innerShadow:{...shadow,color:"#7e320c",dist:2,size:3}}],
    ["霓虹蓝",{colorOverlay:{on:true,color:"#beffff",opacity:100},outerGlow:{on:true,color:"#13d8ff",size:24,opacity:92}}],
    ["绛红",{colorOverlay:{on:true,color:"#d5254b",opacity:100}}],
    ["内阴影",{innerShadow:{...shadow,size:8,dist:6}}]
  ];
  function safeEffect(data){
    const out={};
    for(const k of ["on","color","opacity","size","angle","spread","pos","blendMode","dist","radius","tint","tintOpacity",
      "c1","c2","offsetX","offsetY","scale","reverse","align"]){
      const v=data?.[k];
      if(typeof v==="boolean"||Number.isFinite(v)&&Math.abs(v)<=4096||color(v)||
        typeof v==="string"&&/^[a-z-]{1,24}$/.test(v))out[k]=v;
    }
    if(Array.isArray(data?.stops))out.stops=data.stops.slice(0,128).filter(s=>color(s?.color))
      .map(s=>({color:s.color,pos:clamp(+s.pos||0,0,100),op:clamp(+(s.op??100)||0,0,100)}));
    return out;
  }
  function styleSnapshot(raw){
    const out={fillOpacity:clamp(Number(raw?.fillOpacity??100),0,100),blendClipped:raw?.blendClipped!==false};
    for(const k of ["stroke","innerShadow","innerGlow","colorOverlay","gradOverlay","outerGlow","backdropBlur","dropShadow"]){
      if(raw?.[k])out[k]=safeEffect(raw[k]);
    }
    for(const k of ["strokes","dropShadows"])if(Array.isArray(raw?.[k]))out[k]=raw[k].slice(0,64).map(safeEffect);
    return out;
  }
  try{
    const raw=JSON.parse(localStorage.getItem(storageKey)||"{}");
    for(const k of Object.keys(bundles))if(Array.isArray(raw?.[k])){
      for(const row of raw[k]){
        if(typeof row?.name!=="string"||!row.name||!row.data)continue;
        if(k==="toolPresets"&&!Object.hasOwn(toolLabels,row.data.tool))continue;
        bundles[k].push({name:row.name.slice(0,64),data:k==="styles"?styleSnapshot(row.data):row.data});
      }
    }
  }catch{}
  function stylePreview(b,p){
    const icon=el("span","ps-pp-style-preview","Aa"),shadow=p.dropShadows?.[0]||p.dropShadow;
    const border=p.strokes?.[0]||p.stroke,g=p.gradOverlay,glow=p.outerGlow;
    if(border?.on)icon.style.webkitTextStroke="1px "+border.color;
    if(shadow?.on)icon.style.textShadow="2px 3px 2px "+shadow.color;
    if(glow?.on)icon.style.textShadow="0 0 7px "+glow.color;
    if(p.innerShadow?.on)icon.style.textShadow="0 -2px 1px "+p.innerShadow.color;
    if(p.colorOverlay?.on)icon.style.color=p.colorOverlay.color;
    if(g?.on){
      const start=g.stops?.[0]?.color||g.c1,end=g.stops?.at(-1)?.color||g.c2;
      icon.style.backgroundImage="linear-gradient(135deg,"+start+","+end+")";
      icon.style.backgroundClip="text";icon.style.color="transparent";
    }
    b.append(icon);
  }
  function library(root,k){
    const isTool=k==="toolPresets",stock=isTool?tools:styles,custom=bundles[k];
    const title=isTool?"工具预设":"图层样式",status=el("span","ps-pp-status");
    const head=line(status),extra=field("仅当前工具","currentOnly","checkbox"),capture=field("包含颜色","captureColor","checkbox",null,null,true);
    if(isTool)head.append(pair("仅当前工具",extra));
    else head.append(button("清除样式","clear"));
    const list=el("div","ps-pp-grid "+(isTool?"ps-pp-tools":"ps-pp-styles"));
    const name=field("预设名称","name","text");name.maxLength=60;name.placeholder="预设名称";
    const add=button("新建","save"),update=button("更新","update"),rename=button("重命名","rename"),del=button("删除","remove");
    const actions=line(update,rename,del);
    if(isTool)actions.prepend(pair("包含颜色",capture));
    root.append(head,list,line(name,add),actions);
    let selected=null,signature="";
    const clear=head.querySelector("button");
    if(clear)clear.onclick=()=>{selected=null;api.style(null);refresh(k)};
    extra.onchange=()=>refresh(k);
    function rebuild(m){
      const next=JSON.stringify([isTool&&extra.checked?m.tool:"",custom.map(p=>p.name)]);
      if(signature===next)return;signature=next;list.replaceChildren();
      const data=[...custom,...stock.map(([name,data])=>({name,data}))];
      for(const p of data){
        if(isTool&&extra.checked&&p.data.tool!==m.tool)continue;
        const b=button("","",p.name);b.dataset.palettePreset=p.name;b.preset=p;
        if(isTool){
          const hint=el("small","",toolLabels[p.data.tool]);
          const indicator=el("i");
          if(color(p.data.colors?.fg))indicator.style.background=p.data.colors.fg;else indicator.hidden=true;
          b.append(indicator,el("span","",p.name),hint);
        }else{stylePreview(b,p.data);b.append(el("span","",p.name))}
        b.onclick=()=>{
          selected=p;name.value=custom.includes(selected)?selected.name:"";
          if(isTool)restoreTool(p.data);else if(api.read().canStyle)api.style(p.data);
          refresh(k);
        };
        list.append(b);
      }
      if(!list.childElementCount)list.append(el("p","ps-pp-note","没有匹配的预设"));
    }
    function unique(raw){
      let s=raw||title+" "+(custom.length+1),n=2;
      const exists=x=>stock.some(p=>p[0]===x)||custom.some(p=>p.name===x);
      const base=s;while(exists(s))s=base+" "+n++;
      return s;
    }
    function persist(){
      try{localStorage.setItem(storageKey,JSON.stringify(bundles))}
      catch{api.toast("本次更改仅在当前标签页有效")}
      name.value=selected?.name||"";signature="";refresh(k);
    }
    const snapshot=()=>isTool?toolSnapshot(api.read(),capture.checked):styleSnapshot(api.read().fx);
    add.onclick=()=>{
      selected={name:unique(name.value.trim()===selected?.name?"":name.value.trim()),data:snapshot()};
      custom.unshift(selected);persist();list.scrollTop=0;
    };
    update.onclick=()=>{if(custom.includes(selected)){selected.data=snapshot();persist()}};
    rename.onclick=()=>{
      if(!custom.includes(selected)||!name.value.trim()||name.value.trim()===selected.name)return;
      selected.name=unique(name.value.trim());persist();
    };
    del.onclick=()=>{
      const i=custom.indexOf(selected);if(i===-1)return;
      custom.splice(i,1);selected=null;persist();
    };
    name.onkeydown=e=>{if(!e.isComposing&&e.key==="Enter"){e.preventDefault();(custom.includes(selected)?rename:add).click()}};
    return m=>{
      status.textContent=isTool?toolLabels[m.tool]||m.tool:m.layer||"请选择图层";
      status.title=status.textContent;
      const valid=isTool?Object.hasOwn(toolLabels,m.tool):m.canStyle;
      add.disabled=!valid;del.disabled=rename.disabled=!custom.includes(selected);update.disabled=!valid||del.disabled;
      if(clear)clear.disabled=!valid;
      rebuild(m);
      for(const b of list.querySelectorAll("button")){
        b.disabled=!isTool&&!valid&&!custom.includes(b.preset);
        pressed(b,b.preset===selected||!!selected&&b.preset.name===selected.name);
      }
    };
  }
  return {mount,refresh,source,sample,stamp};
}
