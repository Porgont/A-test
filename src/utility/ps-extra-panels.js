// Optional document panels. All history frames share immutable metadata; a
// single panel change replaces only the edited list. Playback is a preview.
function createPsExtraPanels(api){
  "use strict";
  const panes=new Map();
  const empty={notes:[],measurements:[],comps:[],timeline:[],loop:true};
  const data=()=>api.state().data||empty;
  const el=(tag,cls="",text="")=>{
    const n=document.createElement(tag);if(cls)n.className=cls;
    if(text!=="")n.textContent=text;
    return n;
  };
  const field=(node,label)=>{
    node.title=label;node.setAttribute("aria-label",label);return node;
  };
  const select=(host,label,opts)=>{
    const s=field(el("select"),label);
    for(const [val,text] of opts)s.add(new Option(text,val));
    host.append(s);return s;
  };
  const bar=(root,cls="")=>{const row=el("div","ps-xp-bar "+cls);root.append(row);return row};
  function button(root,id,label,run,title=label){
    const b=field(el("button","",label),title);b.type="button";b.dataset.xp=id;b.onclick=run;root.append(b);return b;
  }
  const docReady=()=>!!api.state().id&&!api.busy();
  const visible=n=>n.isConnected&&!n.closest("[hidden]")&&!!n.getClientRects().length;
  const clamp=(v,low,high)=>Math.min(high,Math.max(low,v));
  const round=(v,n=1)=>String(Number(v.toFixed(n)));
  const list=x=>Array.isArray(x)?x:[];
  const str=(v,n)=>typeof v==="string"?v.slice(0,n):"";
  const unit=v=>Number.isFinite(v)?clamp(v,0,1):.5;
  const delay=v=>Number.isFinite(v)?clamp(Math.round(v),20,60000):200;
  const fmtPoint=v=>Math.round(v);
  // Layer IDs are reassigned by the project importer and by duplicate document.
  function read(raw,ids){
    if(!raw||typeof raw!=="object")return null;
    const rows=items=>list(items).filter(r=>r&&ids.has(r.id)).map(r=>{
      const a={id:ids.get(r.id),visible:r.visible!==false};
      if(Number.isFinite(r.opacity))a.opacity=clamp(r.opacity,0,100);
      if(api.blends.has(r.blend))a.blend=r.blend;
      return a;
    });
    const notes=list(raw.notes).filter(r=>r&&typeof r.text==="string").map(r=>({
      text:str(r.text,12000),author:str(r.author,80),x:unit(r.x),y:unit(r.y)
    }));
    const fields=["x","y","w","h","area","red","green","blue"];
    const measurements=list(raw.measurements)
      .filter(r=>r&&fields.every(k=>Number.isFinite(r[k])&&r[k]>=0))
      .map(r=>Object.fromEntries(fields.map(k=>[k,r[k]])));
    const comps=list(raw.comps).filter(r=>r&&r.layers).map(r=>({
      name:str(r.name,100),layers:rows(r.layers)
    }));
    const timeline=list(raw.timeline).filter(r=>r&&(ids.has(r.layer)||Array.isArray(r.layers))).map(r=>({
      ...(ids.has(r.layer)?{layer:ids.get(r.layer)}:{layers:rows(r.layers)}),ms:delay(r.ms)
    }));
    return {notes,measurements,comps,timeline,loop:raw.loop!==false};
  }
  function change(key,value,label){
    if(!docReady())return false;
    api.commit({...data(),[key]:value},label);
    return true;
  }
  function download(blob,ext){
    const a=el("a");a.href=URL.createObjectURL(blob);
    a.download=api.state().name.replace(/\.[^./]+$/,"")+"."+ext;a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  }
  function mount(k,host){
    if(panes.has(k))return;
    const root=el("div","ps-xp");root.dataset.extraPanel=k;host.append(root);
    const emptyDoc=el("div","ps-xp-blank","请先新建或打开文档");root.append(emptyDoc);
    const body=el("div","ps-xp-body");root.append(body);
    const build={histogram,measurements,comps,notes,timeline}[k];
    if(!build)return;
    const panel={root,body,emptyDoc,...build(body)};
    panes.set(k,panel);
    // Hidden tabs can disappear without a frame refresh. Never leave a note
    // locator or playback surface covering an unrelated document.
    if(typeof ResizeObserver!=="undefined")new ResizeObserver(()=>{
      if(visible(root))refresh(k);else panel.hide?.();
    }).observe(root);
  }
  function refresh(k){
    const e=panes.get(k);if(!e)return;
    if(!visible(e.root)){e.hide?.();return}
    const s=api.state();
    if(e.id!==s.id){e.hide?.();e.id=s.id;e.emptyDoc.hidden=!!s.id;e.body.hidden=!s.id}
    if(s.id)e.sync(s,s.data||empty);
  }

  // Small documents are always exact. Larger ones get an inexpensive
  // overview, with a cancellable full-size pass only on explicit request.
  const idle=()=>new Promise(resolve=>{
    if(window.requestIdleCallback)requestIdleCallback(resolve,{timeout:140});else setTimeout(resolve,0);
  });
  async function sample(s,area,exact,alive){
    const {x,y,w,h,mask}=area;
    const scale=exact?1:Math.min(1,Math.sqrt(384000/(w*h)));
    const width=Math.max(1,Math.round(w*scale)),height=Math.max(1,Math.round(h*scale));
    // Read from a detached, bounded scratch canvas. Repeated getImageData
    // calls on the document's display can force it onto a software path.
    const tile=el("canvas","ps-xp-sampling");
    tile.width=width;tile.height=Math.min(height,Math.max(1,Math.floor(384000/width)));
    const sampler=tile.getContext("2d",{willReadFrequently:true});
    sampler.imageSmoothingEnabled=false;sampler.globalCompositeOperation="copy";
    function read(source,top,n){
      if(!source)return null;
      sampler.drawImage(source,x,y+top*h/height,w,n*h/height,0,0,width,n);
      return sampler.getImageData(0,0,width,n).data;
    }
    const bins=Array.from({length:4},()=>new Float64Array(256));
    const sums=[0,0,0];
    let size=0,weight=0;
    for(let top=0;top<height;){
      if(!alive())return null;
      const n=Math.min(height-top,tile.height);
      const pixels=read(s.canvas,top,n),alpha=read(mask,top,n);
      for(let i=0;i<pixels.length;i+=4){
        const selected=alpha?alpha[i+3]/255:1;
        size+=selected;
        const f=selected*pixels[i+3]/255;
        if(!f)continue;
        const r=pixels[i],g=pixels[i+1],b=pixels[i+2];
        weight+=f;sums[0]+=r*f;sums[1]+=g*f;sums[2]+=b*f;
        bins[0][Math.round(.2126*r+.7152*g+.0722*b)]+=f;
        bins[1][r]+=f;bins[2][g]+=f;bins[3][b]+=f;
      }
      top+=n;
      if(top<height)await idle();
    }
    tile.width=1;
    return {x,y,w,h,size,bins,weight,sums:sums.map(v=>weight?v/weight:0),sampled:scale<1};
  }
  function histogram(root){
    const controls=bar(root),channel=select(controls,"直方图通道",[
      ["rgb","RGB"],["0","亮度"],["1","红"],["2","绿"],["3","蓝"]
    ]);
    const scope=select(controls,"统计范围",[["auto","选区优先"],["all","整个画布"]]);
    const full=button(controls,"exact","↻",()=>schedule(api.state(),true),"精确统计全部像素");
    const chart=el("canvas","ps-xp-chart");chart.width=512;chart.height=210;
    field(chart,"拖动查看色阶范围，双击复位");root.append(chart);
    const summary=el("div","ps-xp-summary"),label=el("small","ps-xp-caption");root.append(summary,label);
    const stats={};
    for(const [id,text] of Object.entries({mean:"平均值",sd:"标准偏差",median:"中间值",count:"像素",range:"色阶",amount:"数量"})){
      const n=el("span");n.append(el("small","",text));stats[id]=el("output","","—");stats[id].dataset.stat=id;
      n.append(stats[id]);summary.append(n);
    }
    let timer=0,seq=0,last=null,info,from=0,to=255;
    const tint=["#bcc1ce","#f57679","#56cd8d","#77aaf9"];
    function paint(){
      const ctx=chart.getContext("2d");
      ctx.clearRect(0,0,512,210);
      if(!info)return;
      const channels=channel.value==="rgb"?[1,2,3]:[+channel.value];
      let peak=1;
      for(const c of channels)peak=Math.max(peak,...info.bins[c]);
      for(const c of channels){
        ctx.fillStyle=tint[c];ctx.globalAlpha=channels.length===1?.96:.58;
        for(let i=0;i<256;i++){
          const h=Math.ceil(204*info.bins[c][i]/peak);
          if(h)ctx.fillRect(i*2,210-h,2,h);
        }
      }
      ctx.globalAlpha=1;
      const left=Math.min(from,to),right=Math.max(from,to);
      if(left||right!==255){
        ctx.fillStyle="#7daeff3f";ctx.fillRect(left*2,0,2*(right-left+1),210);
        ctx.fillStyle="#b1ceff";ctx.fillRect(left*2,0,2,210);ctx.fillRect(right*2,0,2,210);
      }
      const bins=info.bins[Number(channel.value)||0];
      let sum=0,sq=0,n=0,cum=0,median=0;
      for(let i=left;i<=right;i++){n+=bins[i];sum+=bins[i]*i;sq+=bins[i]*i*i}
      for(let i=left;i<=right;i++){cum+=bins[i];if(cum>=n/2){median=i;break}}
      const mean=n?sum/n:0;
      stats.mean.value=n?round(mean,2):"—";stats.sd.value=n?round(Math.sqrt(Math.max(0,sq/n-mean*mean)),2):"—";
      stats.median.value=n?median:"—";stats.count.value=round(info.weight);
      stats.range.value=left===right?left:left+"–"+right;stats.amount.value=round(n);
      label.textContent=[info.sampled?"取样预览":"精确统计",info.selected?"选区":"整个画布",channel.value==="rgb"?"亮度统计":""].filter(Boolean).join(" · ");
    }
    function schedule(s,exact=false){
      clearTimeout(timer);const token=++seq;
      if(last?.id!==s.id){info=null;paint();for(const n of Object.values(stats))n.value="—"}
      last=s;
      label.textContent="正在统计…";full.disabled=exact;
      timer=setTimeout(async()=>{
        await idle();
        const alive=()=>seq===token&&visible(root)&&api.state().id===s.id;
        if(!alive())return;
        if(api.busy()){last=null;full.disabled=false;return}
        const area=api.area(scope.value==="auto");
        const result=await sample(s,area,exact,()=>alive()&&!api.busy()&&api.state().revision===s.revision);
        if(!alive())return;
        full.disabled=false;
        if(!result){last=null;return}
        info=result;info.selected=!!area.mask;paint();
      },exact?0:135);
    }
    const level=e=>{const r=chart.getBoundingClientRect();return clamp(Math.floor((e.clientX-r.left)*256/r.width),0,255)};
    chart.onpointerdown=e=>{chart.setPointerCapture(e.pointerId);from=to=level(e);paint()};
    chart.onpointermove=e=>{if(chart.hasPointerCapture(e.pointerId)){to=level(e);paint()}};
    chart.ondblclick=()=>{from=0;to=255;paint()};
    scope.onchange=()=>schedule(api.state());channel.onchange=paint;
    return {
      sync(s){if(last?.id!==s.id||last.revision!==s.revision||last.step!==s.step)schedule(s)},
      hide(){clearTimeout(timer);seq++;last=null;info=null}
    };
  }

  function measurements(root){
    const controls=bar(root),scope=select(controls,"测量范围",[["auto","选区优先"],["all","整个画布"]]);
    const add=button(controls,"record","记录测量",record);
    const tableWrap=el("div","ps-xp-scroll"),table=el("table","ps-xp-records"),head=table.createTHead().insertRow();
    const fields=["x","y","w","h","area","red","green","blue"];
    for(const title of ["#","X","Y","宽","高","面积","R","G","B"])head.append(el("th","",title));
    const rows=table.createTBody();tableWrap.append(table);root.append(tableWrap);
    const status=el("small","ps-xp-caption");root.append(status);
    const footer=bar(root);
    const del=button(footer,"delete","删除记录",()=>{
      if(index<0)return;
      change("measurements",data().measurements.filter((_,i)=>i!==index),"删除测量记录");
    });
    const csv=button(footer,"csv","导出 CSV",()=>{
      const text=["Index,X,Y,Width_px,Height_px,Area_px2,Red,Green,Blue",...data().measurements.map((r,i)=>[i+1,...fields.map(k=>round(r[k],3))].join(","))].join("\r\n");
      download(new Blob([text],{type:"text/csv;charset=utf-8"}),"csv");
    });
    let index=-1,prev,id,seq=0;
    function show(entries){
      index=Math.min(index,entries.length-1);rows.replaceChildren();
      entries.forEach((r,i)=>{
        const row=rows.insertRow();row.tabIndex=0;row.classList.toggle("is-picked",index===i);
        for(const v of [i+1,...fields.map(k=>round(r[k],2))])row.insertCell().textContent=v;
        row.onclick=()=>{index=i;rows.querySelector(".is-picked")?.classList.remove("is-picked");row.classList.add("is-picked");del.disabled=false};
        row.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();row.click()}};
      });
      del.disabled=index<0;csv.disabled=!entries.length;
      status.textContent=entries.length?"尺寸为像素，面积为平方像素，RGB 为平均值":"可测量画布或当前选区";
      rows.rows[index]?.scrollIntoView({block:"nearest"});
    }
    async function record(){
      if(!docReady())return;
      add.disabled=true;status.textContent="正在统计…";
      const s=api.state(),token=++seq,area=api.area(scope.value==="auto");
      const alive=()=>token===seq&&s.id===api.state().id&&s.revision===api.state().revision&&s.step===api.state().step&&!api.busy();
      const result=await sample(s,area,true,alive);
      if(seq!==token)return;
      add.disabled=false;
      if(!result||!alive()){status.textContent="画面已更改，请重新测量";return}
      const {x,y,w,h,size,sums:[red,green,blue]}=result;
      index=data().measurements.length;
      change("measurements",[...data().measurements,{x,y,w,h,area:size,red,green,blue}],"记录测量");
    }
    return {
      sync(s,d){
        if(id!==s.id){index=-1;id=s.id}
        if(prev!==d.measurements){prev=d.measurements;show(prev)}
      },
      hide(){seq++;add.disabled=false;prev=null}
    };
  }

  function capture(appearance=true){
    return api.layers().map(l=>({id:l.id,visible:!!l.visible,...appearance?{opacity:l.opacity,blend:l.blend}:{}}));
  }
  function selectedLayers(view){
    if(view.layers){
      if(view.ms==null)return view.layers; // Layer comps apply matching layers only.
      // Layers added after a captured frame must not suddenly appear in that
      // frame. Keep their pixels available to all later captures.
      const saved=new Set(view.layers.map(l=>l.id));
      return view.layers.concat(api.layers().filter(l=>!saved.has(l.id)).map(l=>({id:l.id,visible:false})));
    }
    // Frames generated from layers always use the current pixels. A locked
    // background stays in place and the frame's ancestors are made visible.
    const layers=api.layers();
    const ids=new Set([view.layer]),byId=new Map(layers.map(l=>[l.id,l]));
    let ancestor=byId.get(view.layer)?.folderId;
    while(ancestor&&!ids.has(ancestor)){ids.add(ancestor);ancestor=byId.get(ancestor)?.folderId}
    for(let i=layers.findIndex(l=>l.id===view.layer)+1;i>0&&layers[i]?.clipped;i++){
      ids.add(layers[i].id);
    }
    return layers.map(l=>({id:l.id,visible:ids.has(l.id)||!!(l.visible&&(l.background||l.adjustment))}));
  }
  function applyView(item,label){
    if(!item||!docReady())return;
    const ids=new Set(item.layers?item.layers.map(l=>l.id):[item.layer]);
    if(!api.layers().some(l=>ids.has(l.id))){
      api.toast("对应的图层已不存在");return;
    }
    api.apply(selectedLayers(item),label);
  }
  function comps(root){
    const name=field(el("input","ps-xp-name"),"图层复合名称");name.maxLength=100;name.placeholder="图层复合名称";
    const head=bar(root);head.append(name);
    const captureMode=select(head,"记录图层属性",[["all","可见性和外观"],["visible","仅可见性"]]);
    const listNode=el("div","ps-xp-list");root.append(listNode);
    const status=el("small","ps-xp-caption");root.append(status);
    const ops=bar(root),actions=[];
    const add=button(ops,"new","新建复合",()=>save(false));
    actions.push(button(ops,"update","更新",()=>save(true),"更新图层复合"));
    actions.push(button(ops,"delete","删除",()=>{
      change("comps",data().comps.filter((_,i)=>i!==index),"删除图层复合");
      index=-1;name.value="";
    }));
    actions.push(button(ops,"apply","应用",()=>applyView(data().comps[index],"应用图层复合")));
    let index=-1,id,prev;
    function save(edit){
      const entries=[...data().comps],i=edit?index:entries.length;
      const defaultName="图层复合 "+(entries.length+1);
      const next=name.value.trim();
      const label=edit?next||entries[i]?.name:next&&next!==entries[index]?.name?next:defaultName;
      entries[i]={name:label,layers:capture(captureMode.value==="all")};
      if(change("comps",entries,edit?"更新图层复合":"新建图层复合")){index=i;name.value=label}
    }
    function pick(i){
      index=i;
      const item=data().comps[i];name.value=item?.name||"";
      captureMode.value=!item||item.layers.some(r=>r.opacity!=null)?"all":"visible";
      for(const [j,row] of [...listNode.children].entries())row.classList.toggle("is-picked",j===i);
      for(const b of actions)b.disabled=i<0;
    }
    function sync(s,d){
      if(id!==s.id){index=-1;id=s.id;name.value="";prev=null}
      if(prev!==d.comps){
        prev=d.comps;
        listNode.replaceChildren();
        prev.forEach((item,i)=>{
          const line=el("div","ps-xp-comp");
          button(line,"show","◇",()=>{pick(i);applyView(item,"应用图层复合")},"应用图层复合");
          const label=button(line,"choose",item.name,()=>pick(i));
          label.ondblclick=()=>applyView(item,"应用图层复合");
          listNode.append(line);
        });
        pick(index<prev.length?index:-1);
      }
      const layers=new Map(api.layers().map(l=>[l.id,l]));
      for(const [i,row] of [...listNode.children].entries()){
        const saved=d.comps[i].layers;
        const match=saved.length>0&&saved.every(v=>{
          const l=layers.get(v.id);return l&&l.visible===v.visible&&(v.opacity==null||l.opacity===v.opacity&&l.blend===v.blend);
        });
        row.firstChild.textContent=match?"◆":"◇";
        row.firstChild.setAttribute("aria-pressed",String(match));
        row.classList.toggle("is-missing",saved.length!==layers.size||saved.some(l=>!layers.has(l.id)));
      }
      status.textContent=!prev.length?"保存图层的显示状态、不透明度和混合模式":
        listNode.querySelector(".is-missing")?"图层有变动，仅应用匹配的图层":"点按菱形应用图层复合";
      add.disabled=!layers.size;
    }
    return {sync};
  }

  function notes(root){
    const nav=bar(root);
    const prev=button(nav,"prev","‹",()=>open(index<0?stored.length-1:index-1),"上一条注释");
    const count=el("output");nav.append(count);
    const next=button(nav,"next","›",()=>open(index+1),"下一条注释");
    const show=button(nav,"markers","标记",()=>{markers=!markers;draw()},"显示注释标记");
    button(nav,"new","新建",()=>{open(-1);text.focus()},"新建注释");
    const author=field(el("input","ps-xp-name"),"作者");author.placeholder="作者";author.maxLength=80;
    const text=field(el("textarea"),"注释内容");text.maxLength=12000;text.placeholder="输入注释内容";root.append(author,text);
    const place=bar(root);
    const locate=button(place,"locate","在画布定位",pick),position=el("small","ps-xp-caption");place.append(position);
    const ops=bar(root);
    const del=button(ops,"delete","删除注释",()=>{
      if(change("notes",data().notes.filter((_,i)=>i!==index),"删除注释"))index=Math.min(index,data().notes.length-1);
    });
    const save=button(ops,"save","保存注释",()=>{
      if(!text.value.trim())return;
      const notes=[...data().notes],i=index<0?notes.length:index;
      notes[i]={author:author.value.trim(),text:text.value.trim(),x:point.x,y:point.y};
      if(change("notes",notes,index<0?"新建注释":"编辑注释"))index=i;
    });
    let id,index=-1,stored,point={x:.5,y:.5},overlay=null,markers=true;
    const pins=el("div","ps-xp-pins");
    function cancel(){
      overlay?.remove();overlay=null;locate.textContent="在画布定位";
      document.removeEventListener("keydown",cancelKey,true);
    }
    function cancelKey(e){
      if(e.key!=="Escape")return;
      e.stopPropagation();e.preventDefault();cancel();
    }
    function pick(){
      if(overlay){cancel();return}
      if(!docReady())return;
      overlay=el("div","ps-xp-placing");api.checker.append(overlay);
      locate.textContent="取消定位";
      document.addEventListener("keydown",cancelKey,true);
      overlay.onpointerdown=e=>{
        e.stopPropagation();e.preventDefault();
        if(id!==api.state().id){cancel();return}
        const p=api.point(e.clientX,e.clientY),s=api.state();
        point={x:unit(p.x/s.w),y:unit(p.y/s.h)};
        cancel();draw();
      };
    }
    function open(i){
      cancel();
      const note=stored?.[i];index=note?i:-1;
      author.value=note?.author||"";text.value=note?.text||"";
      point=note?{x:note.x,y:note.y}:{x:.5,y:.5};draw();
    }
    function draw(){
      if(!stored||!id)return;
      const s=api.state();
      save.disabled=!text.value.trim();del.disabled=index<0;
      prev.disabled=!stored.length||index===0;
      next.disabled=index+1>=stored.length;
      count.value=(index+1)+" / "+stored.length;
      position.textContent="X "+fmtPoint(point.x*s.w)+" · Y "+fmtPoint(point.y*s.h);
      pins.replaceChildren();show.setAttribute("aria-pressed",String(markers));
      if(!markers||!visible(root)){pins.remove();return}
      function placeNote(pos,i,title){
        const mark=el("span","",i<0?"+":String(i+1));
        mark.style.left="clamp(3px,"+100*pos.x+"%,calc(100% - 23px))";
        mark.style.top="clamp(20px,"+100*pos.y+"%,calc(100% - 5px))";
        mark.classList.toggle("is-picked",i===index);mark.title=title;
        pins.append(mark);
      }
      stored.forEach((n,i)=>placeNote(i===index?point:n,i,n.text));
      if(index<0&&(text.value.trim()||point.x!==.5||point.y!==.5))placeNote(point,-1,"");
      if(pins.children.length&&!pins.isConnected)api.checker.append(pins);
    }
    text.oninput=()=>{
      const disabled=!text.value.trim();
      if(save.disabled!==disabled)draw();
    };
    return {
      sync(s,d){
        const changed=id!==s.id;
        if(changed||stored!==d.notes){
          id=s.id;stored=d.notes;
          open(stored.length?clamp(changed?0:index,0,stored.length-1):-1);
        }else if(!pins.isConnected&&markers&&stored.length)draw();
      },
      hide(){pins.remove();cancel()}
    };
  }

  // Reuse the native PNG encoder. APNG wraps the original compressed image
  // blocks in frame control/data chunks, without converting to a palette.
  async function animation(frames,loop,compose,alive,progress){
    const table=Uint32Array.from({length:256},(_,i)=>{
      for(let j=0;j<8;j++)i=i&1?(i>>>1)^0xedb88320:i>>>1;
      return i;
    });
    const words=(...vals)=>{
      const view=new DataView(new ArrayBuffer(vals.length*4));
      vals.forEach((n,i)=>view.setUint32(4*i,n));return new Uint8Array(view.buffer);
    };
    const parts=[];
    function chunk(type,...data){
      const name=Uint8Array.from(type,ch=>ch.charCodeAt(0));
      let crc=-1;
      for(const block of [name,...data])for(const v of block)crc=table[(crc^v)&255]^(crc>>>8);
      parts.push(words(data.reduce((a,b)=>a+b.length,0)),name,...data,words(~crc));
    }
    let seq=0,head;
    for(const [i,frame] of frames.entries()){
      if(!alive())return null;
      progress(i+1);const img=compose(frame);
      const png=await new Promise(resolve=>img.toBlob(resolve,"image/png"));
      img.width=1;
      if(!alive())return null;
      if(!png)throw Error("PNG");
      const bytes=new Uint8Array(await png.arrayBuffer()),v=new DataView(bytes.buffer);
      let started=false;
      for(let off=8;off+12<=bytes.length;){
        const n=v.getUint32(off),tag=String.fromCharCode(...bytes.subarray(off+4,off+8));
        const block=bytes.subarray(off+8,off+8+n);
        if(tag==="IHDR"){
          if(!i){head=block;parts.push(bytes.subarray(0,8));chunk("IHDR",head);chunk("acTL",words(frames.length,loop?0:1))}
          else if(!head.every((b,k)=>b===block[k]))throw Error("IHDR");
        }else if(tag==="IDAT"){
          if(!started){
            const c=new Uint8Array(26),view=new DataView(c.buffer);
            view.setUint32(0,seq++);c.set(head.subarray(0,8),4);
            view.setUint16(20,frame.ms);view.setUint16(22,1000);chunk("fcTL",c);started=true;
          }
          if(i)chunk("fdAT",words(seq++),block);else chunk("IDAT",block);
        }else if(!i&&!started&&["iCCP","cHRM","sRGB","gAMA","pHYs"].includes(tag))chunk(tag,block);
        off+=12+n;
      }
      if(!started)throw Error("IDAT");
    }
    chunk("IEND");
    return new Blob(parts,{type:"image/png"});
  }
  function timeline(root){
    const controls=bar(root);
    const add=button(controls,"capture","添加帧",()=>insert({layers:capture(),ms:current()?.ms||200}),"将当前图层状态添加为一帧");
    const make=button(controls,"layers","从图层生成帧",()=>{
      const entries=api.layers().filter(l=>!l.isFolder&&!l.background&&!l.adjustment&&!l.clipped).map(l=>({layer:l.id,ms:200}));
      if(!entries.length){api.toast("没有可用的图层");return}
      stop();const frames=data().timeline;
      if(change("timeline",frames.concat(entries),"从图层生成帧"))index=frames.length;
    });
    const strip=el("div","ps-xp-strip");root.append(strip);
    const player=bar(root,"ps-xp-player");
    const back=button(player,"previous","‹",()=>show(index-1),"上一帧");
    const play=button(player,"play","▶",()=>playing?stop():start(),"播放");
    const next=button(player,"next","›",()=>show(index+1),"下一帧");
    const time=field(el("input"),"帧延时（秒）");time.type="number";time.min=".02";time.max="60";time.step=".01";
    player.append(time,el("span","","秒"));
    const loop=select(player,"循环播放",[["loop","循环"],["once","一次"]]);
    const ops=bar(root);
    const apply=button(ops,"apply","应用帧",()=>{stop();applyView(current(),"应用动画帧")});
    const update=button(ops,"replace","更新帧",()=>{
      stop();const a=[...data().timeline];a[index]={layers:capture(),ms:current().ms};change("timeline",a,"更新动画帧");
    });
    const remove=button(ops,"delete","删除帧",()=>{
      stop();change("timeline",data().timeline.filter((_,i)=>i!==index),"删除动画帧");
    });
    const left=button(ops,"left","←",()=>move(-1),"向前移动一帧");
    const right=button(ops,"right","→",()=>move(1),"向后移动一帧");
    const out=button(ops,"export","导出 APNG",save,"导出动画 PNG");
    const status=el("small","ps-xp-caption");root.append(status);
    let id,index=0,previous,revision,timer=0,playing=false,preview=null,writing=0,sequence=0;
    const cache=new Map(),current=()=>data().timeline[index];
    let thumbnailTimer=0,thumbnailSeq=0;
    function thumbnails(){
      clearTimeout(thumbnailTimer);
      const token=++thumbnailSeq;
      // Lazily sample just the strip's visible frames. Longer sequences do
      // not allocate thumbnails for off-screen frames or stall a live stroke.
      thumbnailTimer=setTimeout(async()=>{
        if(!visible(root)||!previous?.length||playing)return;
        const targets=[...strip.children].filter(b=>!b.querySelector("canvas")&&
          b.offsetLeft+b.offsetWidth>strip.scrollLeft&&b.offsetLeft<strip.scrollLeft+strip.clientWidth);
        for(const b of targets){
          await idle();
          if(token!==thumbnailSeq||!visible(root)||!b.isConnected||playing||api.busy()||revision!==api.state().revision)return;
          const frame=previous[+b.dataset.frameIndex];
          if(frame&&api.canSample()){
            const c=api.compose(selectedLayers(frame),88);
            b.prepend(c);
          }
        }
      },220);
    }
    strip.addEventListener("scroll",thumbnails,{passive:true});
    function displayIndex(){
      const a=data().timeline,n=a.length;
      index=clamp(index,0,Math.max(0,n-1));
      strip.querySelector(".is-picked")?.classList.remove("is-picked");
      const b=strip.children[index];b?.classList.add("is-picked");
      if(b&&b.offsetLeft+b.offsetWidth>strip.scrollLeft+strip.clientWidth)strip.scrollLeft=b.offsetLeft+b.offsetWidth-strip.clientWidth;
      else if(b&&b.offsetLeft<strip.scrollLeft)strip.scrollLeft=b.offsetLeft;
      if(document.activeElement!==time)time.value=n?round(a[index].ms/1000,3):"";
      loop.value=data().loop?"loop":"once";
      for(const node of [back,play,next,apply,update,remove,left,right,time,loop,out])node.disabled=!n;
      left.disabled=index===0;right.disabled=index>=n-1;
      play.textContent=playing?"Ⅱ":"▶";play.setAttribute("aria-pressed",String(playing));
      play.title=playing?"暂停":"播放";play.setAttribute("aria-label",play.title);
      if(writing)return;
      if(!n){status.textContent="添加当前画面，或将图层转为动画帧";return}
      const total=round(a.reduce((sum,f)=>sum+f.ms,0)/1000,3);
      status.textContent=(index+1)+" / "+n+" · "+total+" s"+(preview?" · "+(playing?"播放":"预览"):"");
    }
    function hidePreview(){
      preview?.remove();preview=null;
      for(const c of cache.values())c.width=1;
      cache.clear();
      clearTimeout(timer);playing=false;
      document.removeEventListener("pointerdown",outside,true);
      document.removeEventListener("keydown",outside,true);
    }
    function outside(e){
      if(root.contains(e.target)&&e.key!=="Escape")return;
      if(e.key==="Escape"){e.preventDefault();e.stopPropagation()}
      stop();
    }
    function stop(){hidePreview();if(api.state().id===id)displayIndex()}
    function show(i){
      clearTimeout(timer);
      const frames=data().timeline;
      if(!frames.length||id!==api.state().id||!visible(root)||!docReady()||document.hidden){stop();return}
      index=(i+frames.length)%frames.length;
      let c=cache.get(index);
      if(!c){
        c=api.compose(selectedLayers(current()),1440);
        c.className="ps-xp-preview";cache.set(index,c);
      }
      if(c!==preview){
        preview?.remove();preview=c;api.checker.append(preview);
        if(cache.size>6){
          const [first,image]=cache.entries().next().value;cache.delete(first);image.width=1;
        }
      }
      document.addEventListener("pointerdown",outside,true);document.addEventListener("keydown",outside,true);
      displayIndex();
      if(playing)timer=setTimeout(()=>{
        if(!data().loop&&index+1>=frames.length){stop();return}
        show(index+1);
      },current().ms);
    }
    function start(){
      playing=true;
      show(!data().loop&&index===data().timeline.length-1?0:index);
    }
    function insert(frame){
      stop();const a=[...data().timeline],i=a.length?index+1:0;
      a.splice(i,0,frame);
      if(change("timeline",a,"添加动画帧"))index=i;
    }
    function move(offset){
      stop();const a=[...data().timeline],i=index+offset;
      if(i<0||i>=a.length)return;
      [a[index],a[i]]=[a[i],a[index]];
      if(change("timeline",a,"移动动画帧"))index=i;
    }
    time.onchange=()=>{
      if(!current())return;
      if(!time.value){time.value=current().ms/1000;return}
      const ms=delay(time.valueAsNumber*1000);time.value=ms/1000;
      if(ms===current().ms)return;
      stop();const a=[...data().timeline];a[index]={...a[index],ms};
      change("timeline",a,"修改帧延时");
    };
    loop.onchange=()=>{const value=loop.value==="loop";stop();change("loop",value,"修改循环方式")};
    async function save(){
      if(writing){writing=0;out.textContent="导出 APNG";displayIndex();return}
      if(!docReady()||!current())return;
      stop();const s=api.state(),token=writing=++sequence;
      out.textContent="取消导出";
      const alive=()=>token===writing&&docReady()&&s.id===api.state().id&&s.revision===api.state().revision;
      try{
        const blob=await animation(previous,data().loop,f=>api.compose(selectedLayers(f)),alive,
          n=>{status.textContent="APNG "+n+" / "+previous.length});
        if(blob&&alive())download(blob,"png");else if(token===writing)api.toast("画面已更改，已取消导出");
      }catch{api.toast("动画导出失败")}
      finally{if(token===writing){writing=0;out.textContent="导出 APNG";displayIndex()}}
    }
    function sync(s,d){
      const switched=id!==s.id;
      if(switched||revision!==s.revision)hidePreview();
      if(switched){id=s.id;index=0}
      if(previous!==d.timeline||revision!==s.revision){
        revision=s.revision;previous=d.timeline;
        strip.replaceChildren();
        const layers=new Map(api.layers().map(l=>[l.id,l.name]));
        d.timeline.forEach((frame,i)=>{
          const b=button(strip,"frame",String(i+1),()=>{playing=false;show(i)});
          const caption=frame.layer?layers.get(frame.layer)||"缺少图层":round(frame.ms/1000,3)+" s";
          b.dataset.frameIndex=i;b.append(el("small","",caption));b.title=caption;
        });
        displayIndex();thumbnails();
      }
    }
    return {sync,hide(){clearTimeout(thumbnailTimer);thumbnailSeq++;hidePreview();writing=0;out.textContent="导出 APNG";revision=null}};
  }
  return {mount,refresh,read};
}
