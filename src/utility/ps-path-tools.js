// Editable cubic paths. Committed paths are immutable and shared by document
// history. A pointer owns a separate draft until release, so cancellation and
// two-finger navigation never leave a stray anchor or a half-edited handle.
function createPsPathTools(api){
  const {$,zoom,toast,redraw,commit,build}=api;
  const groups={pen:["pen","freePen","curvePen","addAnchor","deleteAnchor","convertPoint"],path:["pathSelect","directSelect"]};
  const currentTool={pen:"pen",path:"pathSelect"};
  const tools=new Set([...groups.pen,...groups.path]);
  const owns=t=>tools.has(t);
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  const point=({x,y})=>({x,y,ix:x,iy:y,ox:x,oy:y});
  const handle=(p,k)=>({x:p[k+"x"],y:p[k+"y"]});
  const setHandle=(p,k,q)=>{p[k+"x"]=q.x;p[k+"y"]=q.y};
  const shift=(p,dx,dy)=>{for(const k of ["","i","o"]){p[k+"x"]+=dx;p[k+"y"]+=dy}};
  const copy=p=>p&&({...p,points:p.points.map(q=>({...q}))});
  const empty=()=>({work:null,saved:[],index:-1,continuing:false});
  let state=empty(),draft=null,hover=null,selected=new Set(),whole=false;
  const active=()=>state.index<0?state.work:state.saved[state.index];
  const current=()=>draft?.path||active();
  const reset=()=>{selected=new Set();whole=false;draft=hover=null};
  function restore(snapshot){
    state=snapshot||empty();reset();
  }
  function reframe(m){
    const project=path=>{
      const next=copy(path);
      if(next)for(const p of next.points)for(const k of ["","i","o"]){
        const {x,y}=m.transformPoint(handle(p,k));
        setHandle(p,k,{x,y});
      }
      return next;
    };
    restore({...state,work:project(state.work),saved:state.saved.map(project)});
  }
  function read(source){
    let remaining=100000;
    const clean=p=>{
      if(!Array.isArray(p?.points)||!p.points.length||p.points.length>remaining)return null;
      const points=[];
      for(const a of p.points){
        if(!a||!["x","y","ix","iy","ox","oy"].every(k=>Number.isFinite(a[k])&&Math.abs(a[k])<=1e7))return null;
        const {x,y,ix,iy,ox,oy}=a;
        points.push({x,y,ix,iy,ox,oy,...(a.auto?{auto:true}:{})});
      }
      remaining-=points.length;
      return {points,closed:!!p.closed&&points.length>2,...(typeof p.name==="string"?{name:p.name.slice(0,160)}:{})};
    };
    const work=clean(source?.work),saved=[];
    let index=-1;
    if(Array.isArray(source?.saved))source.saved.slice(0,2000).forEach((p,i)=>{
      const s=clean(p);if(!s)return;
      if(i===source.index)index=saved.length;
      saved.push(s);
    });
    return {work,saved,index,continuing:false};
  }
  function write(path,label,index=state.index,continuing=false){
    draft=hover=null;
    if(!path?.points.length)path=null;
    const saved=state.saved.slice();
    if(index<0)state={...state,work:path,index:-1,continuing};
    else if(path){saved[index]=path;state={...state,saved,index,continuing}}
    else{saved.splice(index,1);state={...state,saved,index:-1,continuing:false}}
    if(!path)reset();
    commit(label);redraw();
  }
  function select(index){
    state={...state,index,continuing:false};api.focus(state);reset();
    whole=true;
    if(!owns(api.tool()))api.activate("pathSelect");
    redraw();panel();
  }
  function save(){
    const p=active();
    if(!p){toast("当前没有可保存的路径");return}
    let n=state.saved.length+1;
    while(state.saved.some(s=>s.name==="路径 "+n))n++;
    // A saved copy stays independent when the next working path is drawn.
    const named={...p,name:"路径 "+n};
    state={...state,work:state.index<0?null:state.work,saved:[...state.saved,named],index:state.saved.length,continuing:false};
    reset();whole=true;commit("保存路径");redraw();toast("已保存路径到「路径」面板");
  }
  function remove(){
    if(!active()){toast("当前没有路径");return}
    write(null,"删除路径");
  }
  function close(){
    const p=copy(active());
    if(!p||p.points.length<3){toast("至少需要 3 个锚点才能闭合");return}
    if(!p.closed){p.closed=true;smooth(p);write(p,"闭合路径")}
  }
  function erase(ids){
    const p=copy(active());if(!p||!ids.size)return;
    p.points=p.points.filter((_,i)=>!ids.has(i));
    if(p.points.length<3)p.closed=false;
    reset();smooth(p);write(p,"删除锚点",state.index,state.continuing&&!p.closed&&!!p.points.length);
  }
  function end(){
    state={...state,continuing:false};api.focus(state);reset();redraw();panel();
  }
  function panel(){
    const list=$("ps-path-list"),status=$("ps-path-status"),p=active(),n=p?.points.length||0;
    if(status)status.textContent=n?(state.index<0?"当前工作路径":p.name)+" · "+n+" 个锚点"+(p.closed?"（已闭合）":"")+
      (selected.size?" · 已选 "+selected.size+" 个锚点":""):"暂无路径。用钢笔添加锚点，拖动拉出手柄，点击起点闭合。";
    if(!list)return;
    list.replaceChildren();
    const row=(path,i)=>{
      const b=document.createElement("button"),name=document.createElement("span"),count=document.createElement("small");
      b.type="button";b.className="ps-hist-item ps-path-item"+(i===state.index?" is-cur":"");
      b.dataset.pathIndex=i;b.setAttribute("aria-pressed",String(i===state.index));
      name.textContent=i<0?"工作路径":path.name||("路径 "+(i+1));
      count.textContent=path.points.length+" 锚点";b.append(name,count);
      b.onclick=()=>select(i);list.append(b);
    };
    if(state.work)row(state.work,-1);
    state.saved.forEach(row);
    if(!list.children.length){const s=document.createElement("small");s.textContent="暂无保存的路径";list.append(s)}
  }

  // Cubic interpolation and exact de Casteljau subdivision. Hit testing uses
  // a short polyline only to bracket the nearest point on the actual curve.
  function cubic(a,b,t){
    const u=1-t,j=3*t*u;
    return {x:u*u*u*a.x+j*(u*a.ox+t*b.ix)+t*t*t*b.x,y:u*u*u*a.y+j*(u*a.oy+t*b.iy)+t*t*t*b.y};
  }
  // Approximate arc length for the existing type-on-path action, including the closing curve.
  function flatten(p){
    const a=p.points,out=[a[0]];
    for(let i=0;i<a.length-(p.closed?0:1);i++){
      const u=a[i],v=a[(i+1)%a.length];
      const length=dist(u,handle(u,"o"))+dist(handle(u,"o"),handle(v,"i"))+dist(handle(v,"i"),v);
      const steps=(u.x===u.ox&&u.y===u.oy&&v.x===v.ix&&v.y===v.iy)?1:clamp(Math.ceil(Math.sqrt(length)*1.5),6,128);
      for(let j=1;j<=steps;j++)out.push(cubic(u,v,j/steps));
    }
    return out;
  }
  function segment(p,q,r){
    const pts=p.points;let best=null,limit=r;
    for(let i=0;i<pts.length-(p.closed?0:1);i++){
      const a=pts[i],b=pts[(i+1)%pts.length];
      if(q.x<Math.min(a.x,a.ox,b.ix,b.x)-r||q.x>Math.max(a.x,a.ox,b.ix,b.x)+r||
         q.y<Math.min(a.y,a.oy,b.iy,b.y)-r||q.y>Math.max(a.y,a.oy,b.iy,b.y)+r)continue;
      const len=dist(a,handle(a,"o"))+dist(handle(a,"o"),handle(b,"i"))+dist(handle(b,"i"),b);
      const n=clamp(Math.ceil(Math.sqrt(len*zoom())*1.5),12,192);
      let prev=a;
      for(let j=1;j<=n;j++){
        const next=cubic(a,b,j/n),dx=next.x-prev.x,dy=next.y-prev.y;
        const f=clamp(((q.x-prev.x)*dx+(q.y-prev.y)*dy)/(dx*dx+dy*dy||1),0,1);
        if(dist(mix(prev,next,f),q)<limit+1/zoom()){
          let lo=(j-1)/n,hi=j/n;
          for(let k=0;k<17;k++){
            const l=lo+(hi-lo)/3,h=hi-(hi-lo)/3;
            if(dist(cubic(a,b,l),q)<dist(cubic(a,b,h),q))hi=h;else lo=l;
          }
          const t=(lo+hi)/2,d=dist(cubic(a,b,t),q);
          if(d<limit){best={i,t};limit=d}
        }
        prev=next;
      }
    }
    return best;
  }
  function split(p,{i,t}){
    const pts=p.points,a=pts[i],b=pts[(i+1)%pts.length];
    const m=mix(a,handle(a,"o"),t),s=mix(handle(a,"o"),handle(b,"i"),t),n=mix(handle(b,"i"),b,t);
    const left=mix(m,s,t),right=mix(s,n,t),mid=point(mix(left,right,t));
    setHandle(a,"o",m);setHandle(b,"i",n);
    setHandle(mid,"i",left);setHandle(mid,"o",right);
    delete a.auto;delete b.auto;
    pts.splice(i+1,0,mid);
    return i+1;
  }
  function smooth(path){
    const a=path.points,n=a.length;
    a.forEach((p,i)=>{
      if(!p.auto)return;
      const prev=a[i-1]||(path.closed?a.at(-1):p),next=a[i+1]||(path.closed?a[0]:p);
      const len=dist(prev,next)||1,dx=(next.x-prev.x)/len,dy=(next.y-prev.y)/len;
      const d1=dist(prev,p)/3,d2=dist(p,next)/3;
      p.ix=p.x-dx*d1;p.iy=p.y-dy*d1;p.ox=p.x+dx*d2;p.oy=p.y+dy*d2;
    });
  }
  function simplify(samples,tolerance){
    // Ramer–Douglas–Peucker in canvas coordinates, iterative for long strokes.
    const last=samples.length-1,keep=new Set([0,last]),todo=[[0,last]];
    while(todo.length){
      const [i,j]=todo.pop(),a=samples[i],b=samples[j],x=b.x-a.x,y=b.y-a.y;
      let far=tolerance,k=-1;
      for(let m=i+1;m<j;m++){
        const q=samples[m],u=clamp(((q.x-a.x)*x+(q.y-a.y)*y)/(x*x+y*y||1),0,1),d=dist(q,mix(a,b,u));
        if(d>far){k=m;far=d}
      }
      if(k>0){keep.add(k);todo.push([i,k],[k,j])}
    }
    const out=samples.filter((_,i)=>keep.has(i)).map(q=>({...point(q),auto:true}));
    return out;
  }
  const hitCtx=document.createElement("canvas").getContext("2d");
  function hitPoint(p,q,r,handles){
    if(!p)return null;
    let hit=null,limit=r;
    p.points.forEach((a,i)=>{
      const d=dist(a,q);
      if(d<=limit){limit=d;hit={i}}
    });
    if(handles)p.points.forEach((a,i)=>{
      for(const k of ["i","o"]){
        const h=handle(a,k),d=dist(q,h);
        if(d<limit&&dist(a,h)*zoom()>2){limit=d;hit={i,k}}
      }
    });
    return hit;
  }
  function start(t,q,e){
    hover=null;
    const p=active(),z=zoom(),r=(e.pointerType==="touch"?14:8)/z;
    const mode=e.ctrlKey||e.metaKey?"directSelect":e.altKey&&t==="pen"?"convertPoint":t;
    const hit=hitPoint(p,q,r,["directSelect","convertPoint","pen","curvePen"].includes(mode));
    const edge=!hit&&p&&mode!=="freePen"?segment(p,q,r):null;
    const d={mode,start:q,path:copy(p),index:state.index,oldSelected:selected,oldWhole:whole,
      continuing:state.continuing,kind:"",idx:hit?.i,key:hit?.k,drag:false};
    const choose=i=>{selected=new Set([i]);d.idx=i;whole=false};
    if(mode==="freePen"){
      d.kind="free";d.samples=[q];d.index=-1;d.path={points:[point(q)],closed:false};d.label="自由钢笔工具";d.continuing=false;choose(0);
    }else if(mode==="pathSelect"){
      selected=new Set();
      whole=!!(hit||edge||p?.closed&&hitCtx.isPointInPath(build(p.points,true),q.x,q.y));
      if(whole){d.kind="whole";d.label="移动路径"}
      else{redraw();panel();return null}
    }else if(hit?.k){
      choose(hit.i);d.kind="handle";d.label="移动方向点";
    }else if(mode==="directSelect"){
      if(hit){
        if(e.shiftKey){
          selected=new Set(selected);if(selected.has(hit.i))selected.delete(hit.i);else selected.add(hit.i);
        }else if(!selected.has(hit.i))choose(hit.i);
        whole=false;
        if(!selected.has(hit.i)){redraw();panel();return null}
        d.kind="nodes";d.label="移动锚点";
      }else if(edge){
        selected=new Set([edge.i,(edge.i+1)%p.points.length]);whole=false;d.kind="nodes";d.label="移动路径段";
      }else{
        selected=e.shiftKey?new Set(selected):new Set();whole=false;
        if(!p){redraw();panel();return null}
        d.kind="marquee";d.end=q;
      }
    }else if(mode==="convertPoint"){
      if(!hit){toast("请点按或拖动锚点");return null}
      choose(hit.i);d.kind="convert";d.label="转换点工具";
    }else if(mode==="deleteAnchor"){
      if(!hit){toast("请点击要删除的锚点");return null}
      choose(hit.i);d.kind="delete";d.label="删除锚点";
    }else if(mode==="addAnchor"||edge){
      if(!edge){toast("请点击路径段以添加锚点");return null}
      choose(split(d.path,edge));d.kind="insert";d.label="添加锚点";
    }else if(hit&&hit.i===0&&p.points.length>=3&&!p.closed&&state.continuing){
      choose(0);d.kind="close";d.path.closed=true;d.continuing=false;d.label="闭合路径";smooth(d.path);
    }else if(hit){
      choose(hit.i);d.kind="nodes";d.label="移动锚点";
      if(!p.closed&&hit.i===p.points.length-1)d.continuing=true;
    }else{
      if(!p||!state.continuing||p.closed){d.path={points:[],closed:false};d.index=-1}
      const a=d.path.points.at(-1),b=point(q);
      if(a&&e.shiftKey){
        const angle=Math.round(Math.atan2(q.y-a.y,q.x-a.x)*4/Math.PI)*Math.PI/4,r=dist(a,q);
        Object.assign(b,point({x:a.x+r*Math.cos(angle),y:a.y+r*Math.sin(angle)}));
      }
      if(mode==="curvePen")b.auto=true;
      d.path.points.push(b);choose(d.path.points.length-1);
      d.kind="add";d.continuing=true;d.label="添加锚点";smooth(d.path);
    }
    draft=d;redraw();
    return {type:"path-drag",pointerId:e.pointerId,pointerType:e.pointerType};
  }
  function update(q,e){
    const d=draft;if(!d)return;
    const z=zoom(),p=d.path,pts=p.points;
    if(!d.drag&&dist(d.start,q)*z<(e.pointerType==="touch"?5:2.5))return;
    d.drag=true;
    let dx=q.x-d.start.x,dy=q.y-d.start.y;
    if(d.kind==="free"){
      if(dist(q,d.samples.at(-1))*z<1.5||d.samples.length>=16384)return;
      d.samples.push(q);pts.push(point(q));
    }else if(d.kind==="nodes"||d.kind==="whole"||d.kind==="insert"){
      if(e.shiftKey){if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0}
      if(d.kind==="insert"){
        const a=pts[d.idx];shift(a,q.x-a.x,q.y-a.y);
      }else{
        const src=active();
        pts.forEach((a,i)=>{
          if(d.kind!=="whole"&&!selected.has(i))return;
          Object.assign(a,src.points[i]);shift(a,dx,dy);
        });
        if(d.kind!=="whole")smooth(p);
      }
    }else if(d.kind==="marquee"){
      d.end=q;selected=e.shiftKey?new Set(d.oldSelected):new Set();
      pts.forEach((a,i)=>{if((a.x-q.x)*(a.x-d.start.x)<=0&&(a.y-q.y)*(a.y-d.start.y)<=0)selected.add(i)});
    }else if(d.kind!=="delete"){
      const a=pts[d.idx],key=d.key||"o",other=key==="i"?"o":"i",src=active()?.points[d.idx];
      let h=q;
      if(e.shiftKey){
        const theta=Math.round(Math.atan2(q.y-a.y,q.x-a.x)*4/Math.PI)*Math.PI/4,r=dist(q,a);
        h={x:a.x+r*Math.cos(theta),y:a.y+r*Math.sin(theta)};
      }
      delete a.auto;setHandle(a,key,h);
      if(d.kind!=="handle"){
        setHandle(a,other,mix(a,h,-1));
      }else if(d.mode!=="convertPoint"&&!e.altKey&&src){
        // Preserve the opposite length only if the two handles were collinear.
        const b=handle(src,other),c=handle(src,key);
        const cosine=((b.x-src.x)*(c.x-src.x)+(b.y-src.y)*(c.y-src.y))/(dist(b,src)*dist(c,src)||1);
        if(cosine<-.999&&dist(a,h)>.001)setHandle(a,other,mix(a,h,-dist(src,b)/dist(a,h)));
      }
    }
    redraw();
  }
  function cancel(){
    if(!draft)return;
    selected=draft.oldSelected;whole=draft.oldWhole;draft=hover=null;redraw();
  }
  function finish(e,q){
    if(e.type==="pointercancel"){cancel();return}
    if(!draft)return;
    if(q&&Number.isFinite(q.x)&&Number.isFinite(q.y))update(q,e);
    const d=draft,p=d.path;draft=null;
    if(d.kind==="marquee"||!d.drag&&(d.kind==="nodes"||d.kind==="whole"||d.kind==="handle")){
      state={...state,continuing:d.continuing};api.focus(state);redraw();panel();return;
    }
    if(d.kind==="delete"){erase(new Set([d.idx]));return}
    if(d.kind==="convert"&&!d.drag)Object.assign(p.points[d.idx],point(p.points[d.idx]),{auto:false});
    if(d.kind==="free"){
      if(d.samples.length<2){selected=d.oldSelected;whole=d.oldWhole;redraw();return}
      p.points=simplify(d.samples,2.1/zoom());
      if(p.points.length>3&&dist(p.points[0],p.points.at(-1))*zoom()<10){p.points.pop();p.closed=true}
      smooth(p);selected=new Set();
    }
    write(p,d.label,d.index,d.continuing);
  }
  function doubleClick(q){
    if(api.tool()==="curvePen"){
      const p=copy(active()),hit=hitPoint(p,q,10/zoom(),false);
      if(!hit)return;
      const a=p.points[hit.i];if(a.auto)Object.assign(a,point(a),{auto:false});else a.auto=true;
      smooth(p);write(p,"转换点工具",state.index,state.continuing);return;
    }
    if(api.tool()==="pen")end();
  }
  function key(k,shiftKey){
    if(k==="enter"||k==="escape"){end();return true}
    if(k==="delete"||k==="backspace"){
      if(whole)remove();else if(selected.size)erase(selected);
      else if(state.continuing&&active())erase(new Set([active().points.length-1]));
      return true;
    }
    if(!["arrowleft","arrowright","arrowup","arrowdown"].includes(k))return false;
    const p=copy(active());if(!p||!whole&&!selected.size)return true;
    const n=shiftKey?10:1,dx=k==="arrowleft"?-n:k==="arrowright"?n:0,dy=k==="arrowup"?-n:k==="arrowdown"?n:0;
    p.points.forEach((a,i)=>{if(whole||selected.has(i))shift(a,dx,dy)});
    if(!whole)smooth(p);write(p,whole?"移动路径":"移动锚点",state.index,state.continuing);return true;
  }
  function draw(c){
    const p=current(),t=api.tool();if(!owns(t)||!p)return;
    const z=zoom(),pts=p.points,h=3.45/z;
    c.save();
    const curve=build(pts,p.closed,hover&&!draft&&state.continuing&&["pen","curvePen"].includes(t)?hover:null);
    c.lineWidth=2.8/z;c.strokeStyle="rgba(255,255,255,.72)";c.stroke(curve);
    c.lineWidth=1.45/z;c.strokeStyle="#1674ee";c.stroke(curve);
    if(draft?.kind!=="free"){
      if(t!=="pathSelect")for(const a of pts){
        for(const k of ["i","o"]){
          const b=handle(a,k);if(dist(a,b)*z<2.5)continue;
          c.lineWidth=1/z;c.strokeStyle="#1776ea";
          c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();
          c.beginPath();c.arc(b.x,b.y,h*.94,0,2*Math.PI);c.fillStyle="#187eff";c.fill();c.strokeStyle="white";c.stroke();
        }
      }
      pts.forEach((a,i)=>{
        const on=whole||selected.has(i);
        c.fillStyle=on?"#1576ee":"#fff";c.strokeStyle=on?"#fff":"#1576ee";c.lineWidth=1.45/z;
        c.fillRect(a.x-h,a.y-h,h*2,h*2);c.strokeRect(a.x-h,a.y-h,h*2,h*2);
      });
    }
    if(draft?.kind==="marquee"){
      const {start:s,end:e}=draft;
      c.setLineDash([4/z,3/z]);c.strokeStyle="#1674ee";c.lineWidth=1/z;
      c.fillStyle="rgba(26,126,255,.1)";c.fillRect(s.x,s.y,e.x-s.x,e.y-s.y);c.strokeRect(s.x,s.y,e.x-s.x,e.y-s.y);
    }
    c.restore();
  }
  function preview(t,q){
    if(!active())return;
    if(state.continuing&&(t==="pen"||t==="curvePen")){hover=q;redraw()}
  }
  function sync(t){
    hover=null;
    for(const [family,names] of Object.entries(groups)){
      const g=document.querySelector('.ps-tool-group[data-tool-group="'+family+'"]');if(!g)continue;
      if(names.includes(t))currentTool[family]=t;
      const mode=currentTool[family],main=g.querySelector("[data-group-main]");
      const src=g.querySelector('[data-subtool="'+mode+'"]');
      if(!main||!src)continue;
      const title=src.querySelector("span").textContent;
      main.querySelector(".ps-tool-ico").replaceChildren(src.querySelector("svg").cloneNode(true));
      main.querySelector(".ps-tool-name").textContent=title.replace(/工具$/,"");
      main.querySelector("kbd").textContent=src.querySelector("kbd")?.textContent||"";
      main.dataset.tool=mode;main.title=title;main.setAttribute("aria-label",title);
      main.setAttribute("aria-pressed",String(t===mode));
      for(const b of g.querySelectorAll("[data-subtool]"))b.setAttribute("aria-pressed",String(b===src));
    }
  }
  function shortcut(k,next){
    const f=k==="a"?"path":"pen",modes=f==="pen"?groups.pen.slice(0,3):groups.path;
    const mode=currentTool[f];
    if(!next)return modes.includes(mode)?mode:modes[0];
    return modes[(modes.indexOf(mode)+1)%modes.length];
  }
  const hints={
    pen:"点击添加锚点，拖出手柄，点击起点闭合，Enter 结束",
    freePen:"拖动绘制路径，松开后自动拟合曲线，回到起点闭合",
    curvePen:"点击生成平滑曲线，双击锚点切换角点与平滑点",
    addAnchor:"点击路径段插入锚点，保留原来的曲线",
    deleteAnchor:"点击锚点将其删除",
    convertPoint:"点击收起手柄，拖动锚点拉出手柄，拖动方向点拆分手柄",
    pathSelect:"点击路径后拖动整条路径，方向键微调，按住 Shift 每次移动 10 像素",
    directSelect:"拖动锚点、路径段或方向点，框选或按住 Shift 多选，Alt 单独调整手柄"
  };
  return {owns,tools,sync,shortcut,read,flatten,restore,reframe,snapshot:()=>state,current,draw,preview,panel,save,remove,close,eraseLast(){
    if(active())erase(new Set([active().points.length-1]));
  },start,update,finish,doubleClick,cancel,key,hint:t=>hints[t],unfinished:()=>state.continuing};
}
