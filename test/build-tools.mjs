// 首页、几何、方程、数列与日常工具的静态页面构建器。不会访问原站目录。
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {join} from "node:path";
import {registry,externalTools,route,utilities,brand,icon} from "./registry.mjs";
import {buildLive} from "./build-live.mjs";
import {veilPage} from "./veillink.mjs";
import {withSurface} from "./inject-surface.mjs";
const root=fileURLToPath(new URL("../",import.meta.url));
const read=file=>readFileSync(join(root,"src",file),"utf8").trimEnd();
const bundles={
  image:["toolbox"],ps:["resources","ps-lens-data","ps-camera-core","ps-camera","ps-studio-engine","ps-studio-presets","ps-studio-library","ps-studio-controls","ps-studio-view","ps-studio","ps-preview","ps-warp","ps-brush-tips","ps-abr","ps-pen-input","ps-ink","ps-brush-store","ps-brush-library","ps-draw-output","ps-draw-tools","ps-draw-assist","ps-draw-gestures","ps-draw-actions","ps-drawing","ps-pixels","ps-psd","ps-color-modes","ps-export-view","ps-panels","ps-path-tools","ps-filter-gallery","ps-heal","ps-detail-models","ps-detail","ps-optics","ps-document-views","ps-shortcuts","ps-type-panels","ps-extra-panels","ps-preset-panels","ps-filter-scope","ps-spatial","ps-spatial-editor","ps-batch","ps-recent","ps-tool","ps-guide"],video:["resources","video-tool","video-pro"],convert:["resources","convert-tool","pdf-tool"],
  pack:["resources","pack-audit"],uuid:["uuid-tool"],qrcode:["qrcode-tool"],manifest:["manifest-tool"]
};
export const libraries={
  video:["mp4box.all.min.js"],convert:["lamejs/lamejs.iife.js","marked/marked.umd.js","turndown/turndown.js"],qrcode:["qrcode.js"]
};
export const lazyAssets={
  ps:["libraw/ps-raw-worker.js","libraw/libraw.wasm","ps-examples/whitewall.jpg","ps-examples/redwall.jpg","ps-examples/canal.jpg","ps-examples/street.jpg"],
  video:["ffmpeg/814.ffmpeg.js","ffmpeg/ffmpeg-core.js","ffmpeg/ffmpeg-core.wasm"],
  pack:["7z-wasm/7zz.umd.js","7z-wasm/7zz.wasm"],
  convert:["pdfjs/pdf.min.mjs","pdfjs/pdf.worker.min.mjs","docx/docx.iife.js"]
};
const menu={
  convert:{audio:"音频提取",pdf:"PDF 转 Word",data:"JSON ⇄ CSV",b64:"Base64",md:"Markdown ⇄ HTML",imgconv:"图片格式",sub:"SRT ⇄ VTT",radix:"进制转换"},
  pack:{pack:"检查资源包",history:"检查记录",downloads:"包体模板",rules:"目录与命名",faq:"常见问题"}
};
function utilityContent(page){
  const form=read("utility/"+page+".html").replaceAll("__DROP_ICON__",icon("upload")).replaceAll("__BLANK_ICON__",icon(page));
  if(page==="veillink")return veilPage(form);
  if(!menu[page]) return form;
  const nav=Object.entries(menu[page]).map(([id,label])=>'<a href="#'+id+'">'+label+'</a>').join("\n");
  return '<nav class="module-menu" aria-label="工具选项">'+nav+'</nav>\n<div class="module-deck">'+form+'</div>';
}
function surface(){
  // 正交投影的双峰网格。按深度绘制每一排，隐藏背后的线段。
  function pt(u,v){
    const z=Math.sin(u*1.3)*Math.cos(v*1.05)*Math.exp(-.083*(u*u+v*v));
    return [(250+42*u-39*v).toFixed(1),(125+13*u+13*v-99*z).toFixed(1)].join(",");
  }
  let paths="";
  for(let j=0;j<32;j++){
    const a=[],b=[];
    for(let i=0;i<=42;i++){const u=6*i/42-3;a.push(pt(u,j*6/32-3));b.push(pt(u,(j+1)*6/32-3));}
    paths+='<path d="M'+a.join(" ")+' L'+b.slice().reverse().join(" ")+'Z" fill="url(#wave)"/>';
    paths+='<path d="'+a.map((p,i)=>"M"+p+"L"+b[i]).join("")+'" fill="none"/>';
  }
  return '<svg class="mesh" viewBox="-10 -10 520 278" aria-hidden="true"><defs><linearGradient id="wave" x1="0%" y1="0%" x2="100%" y2="100%"><stop stop-color="#4b99fc"/><stop offset=".5" stop-color="#215ee0"/><stop offset="1" stop-color="#739bff"/></linearGradient></defs><g stroke="#e4f5ff" stroke-width=".85" stroke-opacity=".7">'+paths+'</g></svg>';
}
function portal(){
  const descriptions={
    calculator:"方程、数列、几何、矩阵与微积分等 11 项",
    live:"网页版已冻结 · 本地版支持直链和 GitHub 下载",
    veillink:"用安卓手机做电脑的摄像头和麦克风",
    image:"批量缩放、压缩、透明背景转白底",
    ps:"网页版 Photoshop · Procreate · Lightroom",
    video:"查看参数、裁切画面、调整码率与转码",
    convert:"音频提取、PDF 转 Word 等 8 项转换",
    qrcode:"文字或链接生成二维码，可下载 PNG",
    uuid:"批量生成 UUID v4，支持一键复制",
    pack:"检查目录和文件名，批量改名打包",
    manifest:"生成资源包或行为包清单",
    ysm:"前往 Asu 的 YSM 模型工具"
  };
  function tile(id){
    const math=id==="calculator";
    return '<a class="pick portal-item tile-'+id+'" href="'+route(id)+'">'+
      '<span class="tile-icon">'+icon(id)+'</span><span class="jump">'+icon("arrow")+'</span>'+
      (math ? surface() : "")+'<span class="tile-copy"><strong>'+(externalTools[id]?.title??registry[id][1])+'</strong><span>'+descriptions[id]+'</span></span></a>';
  }
  return '<div class="main-tools">'+["calculator","live","veillink","ysm","ps","image","video"].map(tile).join("\n")+
    '</div><div class="more-tools">'+["qrcode","convert","uuid","pack","manifest"].map(tile).join("\n")+'</div>';
}
function localWrappers(){
  const dir=join(root,"assets","offline");
  mkdirSync(dir,{recursive:true});
  for(const path of Object.values(lazyAssets).flat()){
    if(/(?:umd|iife)\.js$/.test(path))continue;
    const key="assets/vendor/"+path,content=readFileSync(join(root,key)).toString("base64");
    writeFileSync(join(dir,path.split("/").pop()+".js"),'ToolAssets.register("'+key+'","'+content+'");\n');
  }
}
const studies={
  equation:{engine:["study-math","equation-roots","equation-core"],scripts:["study-ui","study-plot","equation"]},
  sequence:{engine:["study-math","sequence-core"],scripts:["study-ui","sequence"]},
  plane:{engine:["study-math","equation-roots","equation-core","geo-values","plane-curves"],scripts:[
    "geometry-core","plane-core","study-ui","study-plot","plane-curve-view","plane-curve-panel","plane"]}
};
function code(list){
  const text=list.map(name=>read(name+".js")).join("\n");
  if(/<\/script\b/i.test(text))throw Error("脚本边界冲突 "+list);
  return text;
}
export function buildTools(ver){
  const home=read("home.html");
  const themes=home.split("<style>")[1].split(".skins{flex-wrap:")[0];
  const controls=home.split("<script>")[1].split("__SITE_MOTION__")[0];
  if(!themes.includes("__BLUE_THEME__")||!controls.includes("__COLOR_MODE__"))throw Error("主题模板不完整");
  for(const id of ["index",...utilities,"space",...Object.keys(studies)]){
    const portalPage=id==="index",space=id==="space",study=studies[id];
    const values={
      DOC_TITLE:portalPage?brand:registry[id][1]+" · "+brand,
      PAGE_CLASSES:study?"study-page "+id+"-page":portalPage?"portal-page":space?"space-page":"utility-page "+id+"-page",
      MAIN_CLASS:study?"study "+id+"-workspace":portalPage?"portal":space?"space-workspace":id==="veillink"?"veil":menu[id]?"utility tabbed":"utility",
      BASE_THEMES:themes,THEME:controls,VERSION:ver.version,UPDATED:ver.updated,
      CONTENT:study?read(id+".html"):portalPage?portal():space?read("geometry.html"):utilityContent(id),
      FOOTNOTE:(portalPage||id==="ps"||id==="veillink")?"":"<span>"+(study?"计算在本机完成，不上传计算内容。":space?"空间直角坐标系 · 角度以度为单位":"仅在本机处理，不上传文件或输入内容。")+"</span>",
      LIBRARIES:study?.engine?'<script id="'+(id==="sequence"?"series":id==="plane"?"curve":"equation")+'Engine">\n'+code(study.engine)+'\n</script>':(libraries[id]||[]).map(f=>'<script src="assets/vendor/'+f+'"></script>').join("\n"),
      FUNCTIONS:study?code(study.scripts):portalPage||id==="veillink"?"":space?code(["study-math","equation-roots","geo-values","geometry-core","geometry-view","geometry"]):
        [...bundles[id].map(f=>read("utility/"+f+".js")),read("utility/controls.js")].join("\n")
    };
    if(/<\/script\b/i.test(values.FUNCTIONS))throw Error("脚本边界冲突 "+id);
    const raw=read("box-layout.html").replace(/__([A-Z_]+)__/g,(match,name)=>values[name]??match);
    const html=withSurface(raw,id)+"\n";
    if(/__[A-Z_]+__/.test(html))throw Error("工具模板尚未装配 "+id);
    writeFileSync(join(root,route(id)),html);
  }
  localWrappers();
  buildLive();
  console.log("wrote toolbox, calculators and "+utilities.length+" utilities");
}
