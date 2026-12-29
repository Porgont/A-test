/* The photographic workspace is mounted only on first use. No library access
 * or image downloads are necessary for normal retouching or drawing. */
function psStudioShell(){
  const dlg=document.createElement("dialog"),b=psStudioButton,i=psStudioIcon;
  dlg.id="ps-studio";dlg.setAttribute("aria-label","摄影模式");
  const options=Object.entries(PS_STUDIO_LABELS).map(([key,label])=>`<label><input type="checkbox" value="${key}" ${key==="frame"||key==="optics"?"":"checked"}>${label}</label>`).join("");
  dlg.innerHTML=`
    <input hidden type="file" multiple data-files accept="image/*,.arw,.sr2,.srf,.dng,.cr2,.cr3,.crw,.nef,.nrw,.raf,.rw2,.orf,.pef,.srw,.iiq,.3fr,.fff,.rwl,.dcr,.erf,.mos,.mrw,.kdc,.x3f">
    <input hidden type="file" multiple data-directory webkitdirectory>
    <input hidden type="file" data-import-preset accept=".json,.xmp,.xml,application/json,application/xml,text/xml">
    <div class="st-bar">
      <div class="st-line st-brand">
        <button type="button" class="st-mode" data-action="mode" aria-expanded="false" aria-haspopup="menu">${i("aperture")}<span>摄影模式</span>${i("down")}</button>
        <span class="st-sep"></span>${b("add","plus","导入照片","导入照片 (Ctrl+O)","st-add") +b("folder","folder","","导入文件夹","st-desktop")}
      </div>
      <div class="st-line st-center">
        ${b("left","panel","","照片库和预设")}<div class="st-switch">${b("grid","grid","","网格视图 (G)")+b("detail","photo","","单张视图 (D)")}</div>
        <strong data-file-name translate="no"></strong><span data-type translate="no"></span>
      </div>
      <div class="st-line st-end">
        ${b("undo","undo","","撤销 (Ctrl+Z)")+b("redo","redo","","重做 (Ctrl+Shift+Z)")}
        <span class="st-sep"></span>${b("retouch","layers","转到普通模式","在普通模式中精修副本","st-retouch")+b("export","export","导出","导出照片 (Ctrl+Shift+E)","st-primary")+b("more","more","","更多操作")}
      </div>
    </div>
    <div class="st-body">
      <aside class="st-left">
        <div class="st-side-top st-line"><strong>照片库</strong>${b("left","close","","收起照片库","st-mobile-close")}</div>
        <div class="st-lib-scroll">
          <label class="st-search">${i("search")}<input type="search" data-search autocomplete="off" aria-label="搜索照片" placeholder="搜索文件名或镜头"></label>
          <div data-filters></div>
          <div class="st-shelf"><span>文件夹</span>${b("folder","plus","","导入文件夹")}</div>
          <div data-folders></div>
          <div class="st-shelf"><span>调色预设</span><div class="st-line">
            ${b("presetImport","import","","导入预设")+b("presetSave","plus","","保存当前调色预设")}
          </div></div>
          <div class="st-presets" data-looks></div>
        </div>
        <button type="button" class="st-storage" data-action="settings"><span></span><span data-storage>保存在此浏览器</span>${i("right")}</button>
      </aside>
      <div class="st-stage">
        <div class="st-viewport" data-viewport>
          <div class="st-picture" hidden>
            <canvas data-image></canvas><canvas data-before hidden></canvas>
            <div data-split hidden><span>${i("left")+i("right")}</span></div>
            <div data-crop-box hidden>${["nw","n","ne","e","se","s","sw","w"].map(a=>`<i data-edge="${a}"></i>`).join("")}</div>
          </div>
          <span class="st-tag st-tag-left" hidden>原片</span><span class="st-tag st-tag-right" hidden>调整后</span>
          <div class="st-crop-tools st-line" hidden><select aria-label="裁剪比例" data-crop-ratio><option value="">自由裁剪</option>${["原始","1:1","3:2","4:3","16:9"].map((a,j)=>`<option value="${j}">${a}</option>`).join("")}</select>${b("abortCrop","close","","取消裁剪")+b("crop","check","完成","完成裁剪","st-primary")}</div>
        </div>
        <div class="st-grid" data-grid hidden></div>
        <div class="st-empty" hidden>
          <div class="st-welcome" data-empty="start">${i("aperture")}<h2>开始选片与调色</h2>
            <p>拖入照片或文件夹，支持 JPG、PNG 与相机 RAW。</p>
            <div class="st-line">${b("add","import","导入照片","导入照片","st-primary")+b("folder","folder","导入文件夹")}</div>
            ${b("example","spark","试用四张示例图","试用四张示例图","st-text-link")}
            <small>原片副本与调整记录仅保存在此浏览器，可在左下角管理。</small>
          </div>
          <div data-empty="filtered" hidden>${i("filter")}<p>没有符合条件的照片</p>${b("resetFilter",null,"清除筛选")}</div>
          <div data-empty="error" hidden>${i("photo")}<p data-error></p>${b("retry","reset","重新读取")}</div>
        </div>
        <div class="st-wait" hidden><i></i><span data-progress></span></div>
        <div class="st-under">
          <div class="st-line st-nav">${b("left","library","","照片库和预设","st-mini")+b("toggleView","grid","","切换网格与单张","st-mini")+b("prev","left","","上一张 (←)")}<span data-position translate="no"></span>${b("next","right","","下一张 (→)")}</div>
          <div class="st-line st-rating">${b("pick","flag","","留用 (P)")+b("reject","reject","","淘汰 (X)")}<span class="st-sep"></span>${[1,2,3,4,5].map(j=>b("rate"+j,"star","",j+" ★")).join("")}</div>
          <div class="st-line st-view">${b("original","original","","查看原片 (\\)")+b("compare","compare","","前后对比 (Y)")+b("crop","crop","","裁剪 (R)")+b("zoom",null,"适合","切换适合与两倍放大","st-zoom")+b("focus","expand","","专注预览 (F)")+b("right","edit","","调整面板")}</div>
        </div>
      </div>
      <aside class="st-right">
        <div class="st-hist"><canvas width="540" height="148" data-histogram aria-label="RGB 直方图"></canvas><div class="st-exif" data-meta translate="no"></div></div>
        <div class="st-line st-develop-header"><strong>调整</strong>${b("auto","spark","自动","自动调整光线")+b("reset","reset","重置","重置当前照片")+b("right","close","","收起调整面板","st-mobile-close")}</div>
        <div class="st-groups"></div>
      </aside>
      <div class="st-shield" hidden></div>
    </div>
    <div class="st-foot">
      <div class="st-line st-filmtools">
        <div class="st-line st-select-tools">${b("film","film","","显示或隐藏胶片栏")+b("selectAll",null,"全选","全选可见照片 (Ctrl+A)") +b("selectNone",null,"单选","仅保留当前照片")}
          <span data-count></span>
          <select data-min-stars aria-label="评级筛选"><option value="0">全部星级</option>${[1,2,3,4,5].map(j=>`<option value="${j}">≥ ${j} ★</option>`).join("")}</select>
          <select data-sort aria-label="排序方式"><option value="added">导入顺序</option><option value="name">文件名</option><option value="rating">星级优先</option><option value="date">最近修改</option></select>
          ${b("remove","trash","","从图库移除")}
        </div>
        <div class="st-line st-bulk">${b("copy","copy","复制设置","复制设置 (Ctrl+C)")+b("paste","paste","粘贴设置","粘贴设置 (Ctrl+V)")}
          <div class="st-sync st-line">${b("sync","sync","同步","把当前调整同步到其余选中照片")+b("syncPrefs","down","","选择要同步的参数")}</div>
        </div>
      </div>
      <div class="st-film" data-film></div>
    </div>
    <div class="st-floating" hidden></div>
    <div class="st-message" role="status" hidden></div>
    <div class="st-transfer st-line" hidden><i></i><span data-status></span>${b("cancelJob","close","","取消任务")}</div>
    <div class="st-drag" hidden>松开以导入照片</div>
    <dialog class="st-sheet">
      <div class="st-line st-sheet-head"><strong data-sheet-title></strong>${b("sheetClose","close","","关闭")}</div>
      <div class="st-sheet-body">
        <div data-page="syncPrefs"><p>复制、粘贴和同步时包含下列调整。默认保留每张照片的镜头和构图。</p><div class="st-select-groups">${options}</div></div>
        <div data-page="presetSave"><label>预设名称<input type="text" data-preset-name autocomplete="off" maxlength="52"></label><p>保存色调和细节调整，保留每张照片的镜头和构图。</p></div>
        <div data-page="presetManage"><label>预设名称<input type="text" data-rename-preset autocomplete="off" maxlength="52"></label><div class="st-line">${b("presetExport","export","导出预设")+b("presetRemove","trash","删除预设")}</div></div>
        <div data-page="export">
          <p data-export-count></p>
          <label>文件格式<select data-format><option value="jpg">JPEG</option><option value="png">PNG</option><option value="webp">WebP</option></select></label>
          <label>品质 (%)<input data-quality type="number" min="1" max="100" value="100"></label>
          <label>长边限制<select data-size><option value="0">原始尺寸</option><option value="4096">4096 px</option><option value="2560">2560 px</option><option value="1920">1920 px</option><option value="1080">1080 px</option></select></label>
          <label>文件名后缀<input type="text" data-suffix value="-edit" maxlength="44" translate="no"></label>
          <label class="st-check"><input type="checkbox" data-small-raw>RAW 使用半尺寸显影</label>
          <p>输出为 sRGB 8 位，JPEG 的透明区域填充白色。多张照片将打包为 ZIP。</p>
        </div>
        <div data-page="settings">
          <label class="st-check"><input type="checkbox" data-remember checked>新导入的照片保存在此浏览器</label>
          <p>开启后会在本机保存原片副本、评分和调色参数。关闭后新导入的照片只留在当前页面。清理浏览器数据会清空图库，请保留原文件。</p>
          <p data-space></p>
          ${b("example","spark","试用四张示例图")+b("settingsRemove","trash","管理选中照片")}
        </div>
        <div data-page="remove"><p data-remove-count></p><p>只会删除此图库里的副本和调整记录，磁盘上的原文件不受影响。移除后无法撤销。</p></div>
        <div data-page="help"><div class="st-shortcuts">${[
          ["G / D","网格 / 单张"],["← / →","切换照片"],["P / U / X","留用 / 取消标记 / 淘汰"],["0 – 5","设置星级"],["Y / \\","前后对比 / 查看原片"],["F / R","专注预览 / 裁剪"],["Ctrl + A","全选可见照片"],["Ctrl + C / V","复制 / 粘贴调整"],["Ctrl + Shift + S","同步调整"],["Ctrl + Z / Ctrl + Shift + Z","撤销 / 重做"],["Ctrl + Shift + E","导出照片"]
        ].map(([k,v])=>`<kbd translate="no">${k}</kbd><span>${v}</span>`).join("")}</div>
          <p>按 Ctrl 点选多张，按 Shift 连选。触屏可点缩略图左上角的勾选框。同步时以蓝框照片为准。双击滑条恢复默认值。</p>
          <p>原片保持不变。转到普通模式 会按当前参数创建精修副本，图层修改保留在新文档中。</p>
        </div>
        <div data-page="errors"><p>下列文件未完成处理，其余文件不受影响。</p><ul data-failures></ul></div>
      </div>
      <div class="st-line st-sheet-buttons">${b("sheetClose",null,"取消")+b("applySheet",null,"确定","确定","st-primary")}</div>
    </dialog>`;
  document.body.append(dlg);return dlg;
}


// A single coordinate space is shared by compare, zoom and crop. The canvases
// retain preview pixels across viewport resizes and only the CSS box changes.
function psStudioViewer(root,api){
  const $=s=>root.querySelector(s),view=$("[data-viewport]"),pic=$(".st-picture");
  const image=$("[data-image]"),before=$("[data-before]"),split=$("[data-split]"),box=$("[data-crop-box]");
  const left=$(".st-tag-left"),right=$(".st-tag-right"),tools=$(".st-crop-tools"),ratio=$("[data-crop-ratio]");
  const hist=$("[data-histogram]"),hctx=hist.getContext("2d"),sample=psStudioCanvas(1,1);
  const samples=sample.getContext("2d",{willReadFrequently:true});
  let z=1,dx=0,dy=0,fit=1,fraction=.5,drag=null,mode="",crop=null,pinch=null,locked=0;
  const pts=new Map(),clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
  // The preview may be a rounded, downscaled copy. Keep the editable box
  // in integer pixels of the oriented original until it is saved.
  let cropW=0,cropH=0;
  function histogram(canvas){
    const w0=canvas.width,bands=psPhotoHistogramBands(w0,canvas.height);
    const rows=bands[0][1],h0=rows*bands.length;
    if(sample.width!==w0)sample.width=w0;
    if(sample.height!==h0)sample.height=h0;
    samples.clearRect(0,0,w0,h0);
    for(let i=0;i<bands.length;i++)samples.drawImage(canvas,0,bands[i][0],w0,rows,0,i*rows,w0,rows);
    const d=samples.getImageData(0,0,sample.width,sample.height).data;
    const bins=Array.from({length:4},()=>new Uint32Array(256));
    for(let i=0;i<d.length;i+=4)if(d[i+3]){
      bins[0][d[i]]++;bins[1][d[i+1]]++;bins[2][d[i+2]]++;
      bins[3][Math.round(.2126*d[i]+.7152*d[i+1]+.0722*d[i+2])]++;
    }
    api.histogram(bins[3]);
    const w=hist.width,h=hist.height;
    const max=Math.max(1,...bins.slice(0,3).map(v=>Math.max(...v.slice(2,254))));
    hctx.clearRect(0,0,w,h);hctx.save();
    hctx.strokeStyle="rgba(154,169,190,.19)";hctx.beginPath();
    for(let i=1;i<4;i++){hctx.moveTo(w*i/4,0);hctx.lineTo(w*i/4,h)}
    hctx.stroke();hctx.globalCompositeOperation="screen";
    ["#ff5559","#40db92","#538cff"].forEach((color,k)=>{
      hctx.beginPath();hctx.moveTo(0,h);
      bins[k].forEach((v,i)=>hctx.lineTo(w*i/255,h-Math.min(h*.99,h*.94*Math.pow(v/max,.58))));
      hctx.lineTo(w,h);hctx.closePath();hctx.fillStyle=color;hctx.globalAlpha=.74;hctx.fill();
    });
    hctx.restore();
  }
  function paste(dest,c,p){
    const framed=psStudioFrame(c,p,!!crop);
    dest.width=framed.width;dest.height=framed.height;
    dest.getContext("2d").drawImage(framed,0,0);
    if(framed!==c)psStudioRelease(framed);
  }
  function present(original,edited,p){
    paste(image,edited,p);
    if(mode)paste(before,original,p);
    pic.hidden=false;
    layout();histogram(mode==="original"?before:image);
  }
  function controls(){
    const compare=mode==="compare";
    left.hidden=before.hidden=!mode;right.hidden=split.hidden=!compare;
    before.style.clipPath=compare?"inset(0 "+((1-fraction)*100)+"% 0 0)":"";
    split.style.left=fraction*100+"%";
    tools.hidden=box.hidden=!crop;
    pic.classList.toggle("is-cropping",!!crop);
    if(crop){
      const [x,y,w,h]=crop;
      Object.assign(box.style,{left:x/cropW*100+"%",top:y/cropH*100+"%",width:w/cropW*100+"%",height:h/cropH*100+"%"});
    }
  }
  function layout(){
    if(pic.hidden||!view.clientWidth||!view.clientHeight)return;
    const w=view.clientWidth,h=view.clientHeight,pad=w<550?12:36,gap=crop?50:0;
    fit=Math.max(.001,Math.min((w-pad)/image.width,(h-pad-gap)/image.height));
    const sw=fit*image.width*z,sh=fit*image.height*z;
    const mx=Math.max(0,(sw-w)/2+pad/2),my=Math.max(0,(sh-h+gap)/2+pad/2);
    dx=clamp(dx,-mx,mx);dy=clamp(dy,-my,my);
    Object.assign(pic.style,{width:sw+"px",height:sh+"px",transform:"translate("+((w-sw)/2+dx)+"px,"+((h-sh-gap)/2+dy)+"px)"});
    pic.classList.toggle("can-pan",z>1);
    const label=$('[data-action="zoom"] span');
    const str=z===1?api.t("适合","Fit"):Math.round(z*100)+"%";
    if(label.textContent!==str)label.textContent=str;
    controls();
  }
  function clear(){
    pic.hidden=true;mode="";crop=null;z=1;dx=dy=0;pts.clear();pinch=drag=null;fraction=.5;
    controls();hctx.clearRect(0,0,hist.width,hist.height);api.histogram(null);
    psStudioRelease(before);psStudioRelease(image);
  }
  function setMode(next){
    if(crop)return;
    mode=next===mode?"":next;api.refresh();
  }
  function zoom(value,x=0,y=0){
    if(crop||pic.hidden)return;
    const next=clamp(value,1,12),s=next/z;
    dx=x-(x-dx)*s;dy=y-(y-dy)*s;z=next;layout();
  }
  function showSplit(x){
    const r=pic.getBoundingClientRect();
    fraction=clamp((x-r.left)/r.width,.01,.99);controls();
  }
  function beginCrop({w,h,ox,oy,ow,oh}){
    if(crop||pic.hidden)return;
    mode="";z=1;dx=dy=0;locked=0;ratio.value="";
    cropW=w;cropH=h;crop=[ox,oy,ow,oh];api.refresh();
  }
  function endCrop(){
    if(!crop)return null;
    const [x,y,w,h]=crop;
    crop=null;drag=null;locked=0;controls();
    return [x/cropW,y/cropH,w/cropW,h/cropH];
  }
  function constrain(index){
    if(!crop)return;
    ratio.value=index;
    const a=cropW/cropH;
    if(index===""){locked=0;return}
    const r=[a,1,1.5,4/3,16/9][+index]||a;
    locked=a<1&&r>1?1/r:r;
    const w=clamp(Math.round(cropH*locked),1,cropW),h=clamp(Math.round(cropW/locked),1,cropH);
    crop=[Math.round((cropW-w)/2),Math.round((cropH-h)/2),w,h];controls();
  }
  ratio.onchange=()=>constrain(ratio.value);
  function adjust(e){
    const {rect,start,edge,initial}=drag;
    const u=(e.clientX-start.x)*cropW/rect.width,v=(e.clientY-start.y)*cropH/rect.height;
    const [x,y,w,h]=initial;
    if(!edge)crop=[clamp(Math.round(x+u),0,cropW-w),clamp(Math.round(y+v),0,cropH-h),w,h];
    else{
      const sx=edge.includes("e")?1:edge.includes("w")?-1:0,sy=edge.includes("s")?1:edge.includes("n")?-1:0;
      const ox=x+w*(1-sx)/2,oy=y+h*(1-sy)/2;
      const mw=sx===1?cropW-ox:sx===-1?ox:2*Math.min(ox,cropW-ox);
      const mh=sy===1?cropH-oy:sy===-1?oy:2*Math.min(oy,cropH-oy);
      let cw=w+sx*u,ch=h+sy*v;
      const aspect=locked||(e.shiftKey?w/h:0);
      if(aspect){
        if(!sx||sy&&Math.abs(u)<Math.abs(v*aspect))cw=ch*aspect;
        cw=Math.min(mw,mh*aspect,Math.max(1,aspect,cw));ch=cw/aspect;
      }
      cw=clamp(Math.round(cw),1,mw);ch=clamp(Math.round(ch),1,mh);
      crop=[clamp(Math.round(ox-cw*(1-sx)/2),0,cropW-cw),clamp(Math.round(oy-ch*(1-sy)/2),0,cropH-ch),cw,ch];
    }
    controls();
  }
  function center(e){
    const r=view.getBoundingClientRect();
    return {x:e.clientX-r.left-r.width/2,y:e.clientY-r.top-r.height/2};
  }
  function pair(){
    const [a,b]=[...pts.values()];
    return {d:Math.max(3,Math.hypot(a.x-b.x,a.y-b.y)),x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  }
  view.addEventListener("pointerdown",e=>{
    if(e.button!==0||pic.hidden||e.target.closest(".st-crop-tools"))return;
    if(crop&&!e.target.closest("[data-crop-box]"))return;
    e.preventDefault();view.setPointerCapture(e.pointerId);
    pts.set(e.pointerId,center(e));
    if(pts.size>1){
      if(!crop&&pts.size===2){pinch={...pair(),z,dx,dy};drag=null}
      return;
    }
    const start={x:e.clientX,y:e.clientY};
    drag={id:e.pointerId,start,rect:pic.getBoundingClientRect(),edge:e.target.dataset.edge||"",initial:crop?.slice(),
      type:crop?"crop":mode==="compare"&&(e.target.closest("[data-split]")||z===1)?"compare":"pan",dx,dy};
    if(drag.type==="compare")showSplit(e.clientX);
  });
  view.addEventListener("pointermove",e=>{
    if(!pts.has(e.pointerId))return;
    pts.set(e.pointerId,center(e));
    if(pinch&&pts.size>=2){
      const b=pair();z=clamp(pinch.z*b.d/pinch.d,1,12);
      dx=b.x-(pinch.x-pinch.dx)*z/pinch.z;dy=b.y-(pinch.y-pinch.dy)*z/pinch.z;layout();return;
    }
    if(!drag||e.pointerId!==drag.id)return;
    if(drag.type==="crop")adjust(e);
    else if(drag.type==="compare")showSplit(e.clientX);
    else{dx=drag.dx+e.clientX-drag.start.x;dy=drag.dy+e.clientY-drag.start.y;layout()}
  });
  view.addEventListener("lostpointercapture",e=>{
    if(!pts.delete(e.pointerId))return;
    if(drag?.id===e.pointerId)drag=null;if(pts.size<2)pinch=null;
  });
  view.addEventListener("wheel",e=>{
    if(!crop&&!pic.hidden){
      e.preventDefault();const a=center(e);zoom(z*Math.exp(-e.deltaY*.002),a.x,a.y);
    }
  },{passive:false});
  view.ondblclick=e=>{if(!crop&&mode!=="compare"){const a=center(e);zoom(z>1?1:2,a.x,a.y)}};
  new ResizeObserver(layout).observe(view);
  return {clear,present,setMode,beginCrop,endCrop,constrain,cropping:()=>!!crop,mode:()=>mode,
    layout,zoom:()=>zoom(z>1?1:2),fit:()=>zoom(1),scaled:()=>z>1};
}
