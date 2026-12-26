/* Controls for the photo workspace. Keep user names out of HTML templates. */
const PS_STUDIO_ICONS={
  aperture:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M14.8 16.7 7 3.4m4 4.35h10.1M8.5 12 14 2.4m-8.6 17L11 9.6m-8 6.8h12.2M12.8 22 21 8",
  grid:"M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
  photo:"M2 4h20v16H2zM2 17l6-6 4 4 3-3 7 6M17 8a1.15 1.15 0 1 1-2.3 0 1.15 1.15 0 0 1 2.3 0",
  library:"M3 4h3v16H3zM10 4v16M14 5l3-1 4 15-3 1z",down:"m6 9 6 6 6-6",plus:"M12 5v14M5 12h14",
  import:"M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5",export:"M4 15v5h16v-5M12 15V3M7 8l5-5 5 5",
  folder:"M2.5 6c0-1.1.9-2 2-2H10l2 2h7.5c1.1 0 2 .9 2 2v10c0 1.1-.9 2-2 2h-15c-1.1 0-2-.9-2-2z",
  flag:"M5 21V4c5-4 9 4.5 15 0v10c-6 4.5-10-4-15 0",reject:"M5 21V4h14v12H5m5-8 4 4m0-4-4 4",
  clock:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2",
  star:"m12 2 3 6.4 7 .95-5.2 4.95 1.3 7L12 18l-6.1 3.3 1.3-7L2 9.35l7-.95z",
  search:"M17 10A7 7 0 1 1 3 10a7 7 0 0 1 14 0m-2 5 6 6",
  edit:"M3 5h4m4 0h10M3 12h10m4 0h4M3 19h6m4 0h8M9 3a2 2 0 1 0 0 4 2 2 0 1 0 0-4m6 7a2 2 0 1 0 0 4 2 2 0 1 0 0-4m-4 7a2 2 0 1 0 0 4 2 2 0 1 0 0-4",
  layers:"m2 8 10-5 10 5-10 5-10-5m0 4.5 10 5 10-5M2 17l10 5 10-5",
  undo:"m9 4-6 6 6 6M3 10h11a6 6 0 0 1 0 12h-3",
  redo:"m15 4 6 6-6 6m6-6H10a6 6 0 0 0 0 12h3",
  reset:"M4 4v6h6M4.2 10a8 8 0 1 1 1.4 7",close:"M6 6l12 12M6 18 18 6",
  left:"m15 6-6 6 6 6",right:"m9 6 6 6-6 6",
  compare:"M12 2v20M8 5H3v14h5m8 0h5V5h-5M4 12h4m8 0h4",
  panel:"M3 4h18v16H3zM9 4v16",pick:"m4 12 5 5L20 6",
  copy:"M9 9h12v12H9zM15 6V3H3v12h3",paste:"M8 5H5v16h14V5h-3M9 3h6v4H9zM9 12h6m-6 4h5",
  sync:"M3 9h17l-5-5M21 15H4l5 5",filter:"M3 5h18l-7 8v6l-4 2v-8z",
  trash:"M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7",
  sun:"M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 2v2m7-1-2 2m5 7h-2m-1 7-2-2m-5 5v-2M5 19l2-2m-5-5h2M5 5l2 2",
  drop:"M12 2c-3 5-7 8-7 12a7 7 0 1 0 14 0c0-4-4-7-7-12ZM8 14a4 4 0 0 0 4 4",
  curve:"M3 3v18h18M3 18C14 18 10 5 21 5",
  grade:"M17 8a5 5 0 1 1-10 0 5 5 0 0 1 10 0M13 15a5 5 0 1 1-10 0 5 5 0 0 1 10 0m8 0a5 5 0 1 1-10 0 5 5 0 0 1 10 0",
  detail:"M3 20 12 4l9 16zm9-16v16",
  camera:"M3 7h4l2-3h6l2 3h4v13H3zm13 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
  lens:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0m-4 0a5 5 0 1 1-10 0 5 5 0 0 1 10 0",
  crop:"M6 2v16h16M2 6h16v16M10 14 21 3",flip:"M12 2v20M8 6 2 18h6zm8 0 6 12h-6z",
  rotate:"M18 3v5h-5m5 0A8 8 0 1 0 20 16M9 10h6v6H9z",
  expand:"M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5",
  spark:"m10 5 2.2 6.8L19 14l-6.8 2.2L10 23l-2.2-6.8L1 14l6.8-2.2zM19 1v6m-3-3h6",
  check:"M4 12l5 5L20 6",help:"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 2.8c-1 .4-1 1.2-1 2.2m0 3h.01",
  save:"M4 3h13l4 4v14H4zM8 3v6h8V3M8 21v-8h9v8",
  film:"M2 5h20v14H2zM7 5v14M17 5v14M3 9h3M3 15h3m12-6h3m-3 6h3",
  original:"M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7m13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  more:"M5 12h.1m6.9 0h.1m6.9 0h.1"
};
const PS_STUDIO_LABELS={light:"光线",color:"颜色",curve:"色调曲线",mixer:"颜色混合器",grade:"颜色分级",presence:"效果",detail:"细节",optics:"镜头校正",frame:"裁剪与旋转"};
const PS_STUDIO_NAMES={
  exposure:"曝光",contrast:"对比度",highlights:"高光",shadows:"阴影",whites:"白色色阶",blacks:"黑色色阶",
  temperature:"色温",tint:"色调",vibrance:"自然饱和度",saturation:"饱和度",texture:"纹理",clarity:"清晰度",dehaze:"去朦胧",
  balance:"平衡",blending:"混合",vignette:"暗角",midpoint:"中点",sharpen:"锐化",luminance:"明度降噪",detail:"保留细节",colorNoise:"颜色降噪",
  distortion:"扭曲度",redCyan:"红色 / 青色",blueYellow:"蓝色 / 黄色",scale:"缩放 (%)",profileStrength:"配置扭曲度",shadeStrength:"配置暗角",
  aperture:"光圈 (f/)",focal:"焦距 (mm)"
};
function psStudioIcon(key){
  return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="'+(key==="more"?4:1.7)+'" stroke-linejoin="round" stroke-linecap="round"><path d="'+PS_STUDIO_ICONS[key]+'"/></svg>';
}
function psStudioButton(action,icon,word="",hint=word,cls=""){
  return '<button type="button" data-action="'+action+'" class="'+cls+'" title="'+hint+'" aria-label="'+hint+'">'+(icon?psStudioIcon(icon):"")+(word?'<span>'+word+'</span>':"")+'</button>';
}
function psStudioRow(key,label=PS_STUDIO_NAMES[key],limits){
  const [min,max]=limits||PS_STUDIO_LIMITS[key]||[-100,100];
  const step=key==="exposure"?.05:["aperture","focal"].includes(key)?.1:1;
  const attrs=' min="'+min+'" max="'+max+'" step="'+step+'" aria-label="'+label+'"';
  return '<div class="st-param" data-param="'+key+'"><label for="st-val-'+key+'">'+label+'</label>'+
     '<input type="range"'+attrs+'><input id="st-val-'+key+'" type="number" inputmode="decimal"'+attrs+'></div>';
}
function psStudioControls(root,api){
  const $=s=>root.querySelector(s),all=s=>Array.from(root.querySelectorAll(s));
  const {current,change,finish,restoreGroup}=api;
  const btn=psStudioButton,ico=psStudioIcon,row=psStudioRow;
  const hues=["#fa5856","#f99642","#f2d151","#63c484","#53cace","#578cf1","#a37ee8","#ed79bc"];
  const channels=["红色","橙色","黄色","绿色","青色","蓝色","紫色","洋红色"],tone=["阴影","中间调","高光"];
  let band=0,channel=0,grade=1,point=-1,drag=null,display=null;
  const groups=Object.entries(PS_STUDIO_LABELS);
  const icons=["sun","drop","curve","edit","grade","spark","detail","lens","crop"];
  function panel(group){
    if(group==="mixer")return `<div class="st-chips" role="group" aria-label="色段">${hues.map((h,i)=>`<button type="button" data-band="${i}" style="--chip:${h}" title="${channels[i]}" aria-label="${channels[i]}"></button>`).join("")}</div>${["色相","饱和度","明亮度"].map((s,i)=>row("mix"+i,s)).join("")}`;
    if(group==="curve")return `<div class="st-line st-channel">${["RGB","红","绿","蓝"].map((s,i)=>`<button type="button" data-channel="${i}">${s}</button>`).join("")}${btn("pointDelete","trash","","删除控制点")}</div>
      <canvas class="st-curve" tabindex="0" aria-label="单击添加控制点，拖动调整，双击删除" width="480" height="360"></canvas>
      <div class="st-read"><span>输入</span><output data-ix>—</output><span>输出</span><output data-iy>—</output></div>`;
    if(group==="grade")return `<div class="st-wheels">${tone.map((s,i)=>`<div><button type="button" data-wheel="${i}" aria-label="${s}"><i></i></button><button type="button" data-tone="${i}">${s}</button></div>`).join("")}</div>
      ${row("zone0","色相",[0,360])+row("zone1","饱和度",[0,100])+row("zone2","明亮度")+row("blending")+row("balance")}`;
    if(group==="optics")return `<label class="st-check"><input type="checkbox" data-optic="removeCA">移除色差</label><label class="st-check"><input type="checkbox" data-optic="enabled">启用配置文件校正</label>
      <select aria-label="镜头配置文件" data-lens><option value="">选择镜头配置文件</option></select><small data-lens-note></small>
      ${["focal","aperture","profileStrength","shadeStrength","distortion","redCyan","blueYellow","scale"].map(k=>row(k)).join("")}`;
    if(group==="frame")return `<div class="st-line">${btn("crop","crop","调整裁剪框")+btn("rotate","rotate","","顺时针旋转 90°")+btn("mirror","flip","","水平翻转")}</div>
      <div class="st-line" data-ratios>${["原始","1:1","3:2","4:3","16:9"].map((s,i)=>`<button type="button" data-ratio="${i}">${s}</button>`).join("")}</div><small>横竖方向跟随照片。拖动裁剪框可以移动范围。</small>`;
    return PS_STUDIO_GROUPS[group].map(k=>row(k)).join("");
  }
  root.innerHTML=groups.map(([key,label],i)=>`<section class="st-section" data-section="${key}">
     <div class="st-line st-section-head"><button type="button" class="st-group-name" aria-expanded="${i<2}" aria-controls="st-fields-${key}">
        ${ico(icons[i])}<span>${label}</span>${ico("down")}</button>${btn("resetGroup","reset","","重置此组","st-reset-one")}</div>
     <div class="st-fields" id="st-fields-${key}" ${i<2?"":"hidden"}>${panel(key)}</div></section>`).join("");
  const lensSelect=$("[data-lens]");
  for(const lens of PS_LENS_DATA)lensSelect.add(new Option(lens.model,lens.model));
  const rows=all("[data-param]").map(line=>({line,key:line.dataset.param,range:line.children[1],val:line.children[2]}));
  const curve=$(".st-curve"),ctx=curve.getContext("2d");
  const active=(el,yes)=>el.setAttribute("aria-pressed",String(!!yes));
  function curveView(){
    const p=current();if(!p)return;
    const c=p.curves[channel],lut=psStudioCurve(c),w=curve.width,h=curve.height;
    ctx.clearRect(0,0,w,h);
    if(display){
      const m=Math.max(1,...display);
      ctx.beginPath();ctx.moveTo(0,h);
      display.forEach((v,i)=>ctx.lineTo(w*i/255,h-h*Math.sqrt(v/m)*.84));
      ctx.lineTo(w,h);ctx.fillStyle="rgba(149,159,179,.2)";ctx.fill();
    }
    ctx.beginPath();for(let i=1;i<4;i++){ctx.moveTo(i*w/4,0);ctx.lineTo(i*w/4,h);ctx.moveTo(0,i*h/4);ctx.lineTo(w,i*h/4)}
    ctx.moveTo(0,h);ctx.lineTo(w,0);ctx.lineWidth=1.4;ctx.strokeStyle="rgba(144,155,174,.38)";ctx.stroke();
    ctx.beginPath();for(let i=0;i<256;i++)ctx.lineTo(i*w/255,h-lut[i]*h/255);
    ctx.lineWidth=3.5;ctx.strokeStyle=["#d0d8ea",hues[0],hues[3],hues[5]][channel];ctx.stroke();
    c.forEach(([x,y],i)=>{ctx.fillStyle=point===i?"#368fff":"#24272e";ctx.beginPath();ctx.arc(x*w/255,h-y*h/255,8,0,Math.PI*2);ctx.fill();ctx.stroke()});
    $("[data-ix]").value=c[point]?.[0]??"—";$("[data-iy]").value=c[point]?.[1]??"—";
    $('[data-action="pointDelete"]').disabled=point<1||point>=c.length-1;
  }
  function wheelView(p){
    for(const [i,el] of all("[data-wheel]").entries()){
      const [h,s]=p.grading[i],rad=h/180*Math.PI;
      const dot=el.firstElementChild;dot.style.left=(50+Math.cos(rad)*s*.47)+"%";dot.style.top=(50+Math.sin(rad)*s*.47)+"%";
      el.parentElement.classList.toggle("is-active",i===grade);
    }
  }
  function refresh(activeInput){
    const p=current();if(!p)return;
    const lens=PS_LENS_DATA.find(l=>l.model===p.lens),initial=psStudioRecipe({},api.meta());
    for(const [key] of groups){
      const modified=PS_STUDIO_GROUPS[key].some(k=>JSON.stringify(p[k])!==JSON.stringify(initial[k]));
      $('[data-section="'+key+'"]').classList.toggle("is-changed",modified);
    }
    all("[data-band]").forEach((el,i)=>active(el,i===band));
    all("[data-channel]").forEach((el,i)=>active(el,i===channel));
    active($('[data-action="mirror"]'),p.mirror);active($('[data-action="crop"]'),api.cropping());
    root.style.setProperty("--st-band",hues[band]);
    lensSelect.value=p.lens;
    all("[data-optic]").forEach(el=>{el.checked=p[el.dataset.optic];el.disabled=el.dataset.optic==="enabled"&&!lens});
    const note=lens?(lens.shade?"Lensfun · 按焦距和光圈匹配校正数据":"Lensfun · 暗角请手动调整"):"未匹配镜头，可手动调整";
    if($("[data-lens-note]").dataset.note!==note){
      $("[data-lens-note]").dataset.note=note;$("[data-lens-note]").textContent=note;
    }
    for(const {line,key,range,val} of rows){
      if(["profileStrength","shadeStrength","focal","aperture"].includes(key)){
        line.hidden=!p.enabled||(!lens?.shade&&["shadeStrength","aperture"].includes(key));
        if(line.hidden)continue;
        if(key==="focal"){
          const a=lens.distortion[0][0],b=lens.distortion.at(-1)[0];
          if(a===b){line.hidden=true;continue}
          range.min=val.min=a;range.max=val.max=b;
        }
      }
      const value=key.startsWith("mix")?p.hsl[band][+key.at(-1)]:key.startsWith("zone")?p.grading[grade][+key.at(-1)]:p[key];
      if(activeInput!==range)range.value=value;
      if(activeInput!==val)val.value=key==="exposure"?value.toFixed(2):Math.round(value*100)/100;
      const min=+range.min,max=+range.max;
      line.style.setProperty("--pos",((value-min)/(max-min)*100)+"%");
      line.style.setProperty("--base",min<0?"50%":"0%");
      range.disabled=val.disabled=key==="detail"&&!p.luminance||key==="midpoint"&&!p.vignette;
    }
    if(!$("#st-fields-curve").hidden)curveView();
    if(!$("#st-fields-grade").hidden)wheelView(p);
  }
  function setValue(key,v,input){
    change(p=>{
      if(key.startsWith("mix"))p.hsl[band][+key.at(-1)]=v;
      else if(key.startsWith("zone"))p.grading[grade][+key.at(-1)]=v;
      else p[key]=v;
    },input);
  }
  for(const {line,key,range,val} of rows){
    for(const el of [range,val]){
      el.oninput=()=>{
        if(!Number.isFinite(el.valueAsNumber))return;
        const v=Math.max(+el.min,Math.min(+el.max,el.valueAsNumber));
        const step=+el.step;setValue(key,+(Math.round(v/step)*step).toFixed(3),el);
      };
      el.onchange=()=>{finish();refresh()};
      el.onblur=()=>{finish();refresh()};
      el.onkeydown=e=>{if(e.key==="Enter"){el.blur();e.preventDefault()}};
    }
    line.ondblclick=e=>{
      if(e.target!==val){
        const orig=psStudioRecipe({},api.meta());
        setValue(key,key.startsWith("mix")?0:key.startsWith("zone")?orig.grading[grade][+key.at(-1)]:orig[key]);finish();
      }
    };
  }
  for(const el of all("[data-optic]"))el.onchange=()=>{change(p=>p[el.dataset.optic]=el.checked);finish()};
  lensSelect.onchange=()=>{
    const meta=api.meta();
    change(p=>{
      p.lens=lensSelect.value;p.enabled=!!p.lens;
      const base=psStudioRecipe({lens:p.lens},meta);p.focal=base.focal;p.aperture=base.aperture;
    });finish();
  };
  function expand(key,open=true,focus=false){
    const body=$("#st-fields-"+key),parent=body.parentElement;
    body.hidden=!open;parent.querySelector(".st-group-name").setAttribute("aria-expanded",String(open));
    refresh();if(focus)root.scrollTop+=parent.getBoundingClientRect().top-root.getBoundingClientRect().top;
  }
  root.onclick=e=>{
    const b=e.target.closest("button");if(!b)return;
    const k=b.closest("[data-section]")?.dataset.section;
    if(b.matches(".st-group-name"))expand(k,b.getAttribute("aria-expanded")!=="true");
    if(b.dataset.action==="resetGroup"){restoreGroup(k);point=-1}
    if(b.dataset.action==="pointDelete")removePoint();
    if(b.hasAttribute("data-channel")){channel=+b.dataset.channel;point=-1;refresh()}
    if(b.hasAttribute("data-band")){band=+b.dataset.band;refresh()}
    if(b.hasAttribute("data-tone")){grade=+b.dataset.tone;refresh()}
    if(b.hasAttribute("data-ratio"))api.ratio(+b.dataset.ratio);
  };
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  function xy(e){
    const box=curve.getBoundingClientRect();
    return [clamp(Math.round((e.clientX-box.left)/box.width*255),0,255),clamp(Math.round((box.bottom-e.clientY)/box.height*255),0,255)];
  }
  function movePoint(x,y){
    change(p=>{
      const c=p.curves[channel];
      if(!c[point])return;
      c[point]=[point===0?0:point===c.length-1?255:clamp(x,c[point-1][0]+1,c[point+1][0]-1),clamp(y,0,255)];
    });
  }
  function removePoint(){
    if(point>0&&point<current().curves[channel].length-1){
      change(p=>p.curves[channel].splice(point,1));point=-1;finish();curveView();
    }
  }
  curve.onpointerdown=e=>{
    if(e.button!==0||drag||!current())return;
    const c=current().curves[channel],[x,y]=xy(e);
    point=c.findIndex(([a,b])=>Math.hypot(a-x,b-y)<13);
    if(point===-1){
      if(c.length>=18)return;
      point=c.findIndex(([a])=>a>=x);
      if(c[point][0]===x)movePoint(x,y);
      else change(p=>p.curves[channel].splice(point,0,[x,y]));
    }
    drag=e.pointerId;curve.setPointerCapture(drag);curveView();
  };
  curve.onpointermove=e=>{if(drag===e.pointerId)movePoint(...xy(e))};
  curve.onlostpointercapture=()=>{drag=null;finish()};
  curve.ondblclick=removePoint;
  curve.onkeydown=e=>{
    if(e.key==="Backspace"||e.key==="Delete"){e.preventDefault();removePoint();return}
    if(!e.key.startsWith("Arrow"))return;
    e.preventDefault();
    const c=current().curves[channel];if(!c[point]){point=0;curveView();return}
    const [x,y]=c[point],step=e.shiftKey?10:1;
    movePoint(x+(e.key==="ArrowLeft"?-1:e.key==="ArrowRight"?1:0)*step,y+(e.key==="ArrowUp"?1:e.key==="ArrowDown"?-1:0)*step);finish();
  };
  for(const [i,wheel] of all("[data-wheel]").entries()){
    const pick=e=>{
      const box=wheel.getBoundingClientRect(),x=e.clientX-box.left-box.width/2,y=e.clientY-box.top-box.height/2;
      const h=(Math.round(Math.atan2(y,x)*180/Math.PI)+360)%360,s=clamp(Math.round(Math.hypot(x,y)/box.width*212),0,100);
      change(p=>{p.grading[i][0]=h;p.grading[i][1]=s});
    };
    wheel.onpointerdown=e=>{if(e.button!==0)return;grade=i;wheel.setPointerCapture(e.pointerId);pick(e)};
    wheel.onpointermove=e=>{if(wheel.hasPointerCapture(e.pointerId))pick(e)};
    wheel.onlostpointercapture=finish;
    wheel.ondblclick=()=>{change(p=>p.grading[i]=psStudioRecipe().grading[i]);finish()};
    wheel.onclick=()=>{grade=i;refresh()};
  }
  return {refresh,expand,histogram:data=>{display=data;if(!$("#st-fields-curve").hidden)curveView()},resetPoint:()=>point=-1};
}
