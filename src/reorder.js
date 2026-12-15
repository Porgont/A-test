/* 仅对独立入口、示例和方程行开放排序，导航、输入、画布保留各自手势。 */
(function(){
  "use strict";
  if(typeof window==="undefined"||!window.document||!document.querySelector||!window.matchMedia||!window.PointerEvent)return;
  const groups=[],moves=new WeakMap();
  const motion=()=>!matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $=s=>document.querySelector(s);
  const create=(tag,cls,text)=>{
    const n=document.createElement(tag);n.className=cls;if(text)n.textContent=text;return n;
  };
  const live=create("div","sort-message");
  live.setAttribute("role","status");live.setAttribute("aria-atomic","true");
  let timer,gesture=null,ignoreUntil=0;
  function announce(msg){
    clearTimeout(timer);live.textContent=msg;live.classList.add("shown");
    timer=setTimeout(()=>live.classList.remove("shown"),1500);
  }
  const storageKey=g=>"conium.order.v1."+g.key;
  const key=n=>n.dataset.sortId||n.getAttribute("href");
  const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
  function buzz(){
    if(motion()&&navigator.vibrate&&navigator.userActivation?.hasBeenActive){
      try{navigator.vibrate(9);}catch(_){}
    }
  }
  function label(node){
    return node.querySelector(".ptitle,strong,input")?.value||node.querySelector(".ptitle,strong")?.textContent||node.textContent.trim().slice(0,22);
  }
  function place(g,ordered,animate=true){
    const old=g.items();
    if(same(old,ordered))return false;
    const before=new Map();
    if(animate&&motion()){
      for(const n of old){
        before.set(n,n.getBoundingClientRect());moves.get(n)?.cancel();
      }
    }
    let at=0;
    for(let i=0;i<g.roots.length;i++){
      const root=g.roots[i],length=g.roots.length===1?ordered.length:g.lengths[i];
      // 只挪错位的节点，搜索子入口始终排在普通工具之后。
      const detail=root.querySelector(":scope > [data-detail]");
      let ref=detail;
      for(const n of ordered.slice(at,at+length).reverse()){
        if(n.nextElementSibling!==ref||n.parentElement!==root)root.insertBefore(n,ref);
        ref=n;
      }
      at+=length;
    }
    for(const [n,rect] of before){
      if(n===gesture?.node||!n.animate||!rect.width)continue;
      const next=n.getBoundingClientRect(),x=rect.left-next.left,y=rect.top-next.top;
      if(!next.width||Math.abs(x)+Math.abs(y)<1)continue;
      const fx=n.animate([
        {transformOrigin:"0 0",transform:"translate("+x+"px,"+y+"px) scale("+rect.width/next.width+","+rect.height/next.height+")"},
        {transformOrigin:"0 0",transform:"none"}
      ],{duration:290,easing:"cubic-bezier(.18,.78,.22,1)"});
      moves.set(n,fx);
    }
    return true;
  }
  function persist(g){
    const nodes=g.items(),changed=!same(nodes,g.original);
    if(g.reset)g.reset.hidden=!changed;
    if(g.key)try{
      if(changed)localStorage.setItem(storageKey(g),JSON.stringify(nodes.map(key)));
      else localStorage.removeItem(storageKey(g));
    }catch(_){announce("已调整本页顺序，当前浏览器无法保存。");}
    g.roots[0].dispatchEvent(new CustomEvent("sortchange",{bubbles:true}));
  }
  function restore(g){
    if(!g.key)return;
    let saved;
    try{saved=JSON.parse(localStorage.getItem(storageKey(g)));}catch(_){return;}
    if(!Array.isArray(saved))return;
    const nodes=new Map(g.original.map(n=>[key(n),n]));
    const arranged=[];
    for(const id of saved)if(nodes.has(id)){arranged.push(nodes.get(id));nodes.delete(id);}
    place(g,arranged.concat([...nodes.values()]),false);
    if(g.reset)g.reset.hidden=same(g.items(),g.original);
  }
  function setup(roots,selector,name,kind){
    if(!roots.length||roots.some(n=>!n))return;
    const items=()=>roots.flatMap(root=>[...root.children].filter(n=>n.matches(selector)));
    const original=items(),g={roots,selector,key:name,kind,items,original,lengths:roots.map(r=>r.childElementCount)};
    groups.push(g);
    roots.forEach(root=>root.dataset.sort=kind);
    for(const n of original)if(n.tagName==="A"||n.tagName==="BUTTON"){
      n.draggable=false;
      n.setAttribute("aria-keyshortcuts","Alt+ArrowLeft Alt+ArrowRight Alt+ArrowUp Alt+ArrowDown");
    }
    if(name){
      const reset=create("button","sort-reset","恢复默认顺序");reset.type="button";reset.hidden=true;
      reset.addEventListener("click",()=>{
        if(gesture)stop(false);
        place(g,g.original);persist(g);announce("已恢复默认顺序");
      });
      g.reset=reset;
      if(kind==="directory"){
        const heading=roots[0].parentElement.querySelector("h2");
        reset.textContent="还原";reset.setAttribute("aria-label","还原"+heading.textContent+"的顺序");heading.append(reset);
      }else if(kind==="examples"){
        const head=roots[0].parentElement.querySelector(".study-head");
        reset.textContent="还原顺序";head.append(reset);
      }else{
        const hint=create("div","sort-note");
        hint.append(create("span","",kind==="modules"?"长按可调整选项顺序":"长按卡片调整顺序"),reset);
        if(kind==="modules")roots[0].closest('main').after(hint);
        else roots[0].closest("main").after(hint);
      }
      restore(g);
    }
  }
  setup([$("main.picks")],".pick","calculator","cards");
  setup([$(".main-tools"),$(".more-tools")],".portal-item","toolbox","portal");
  setup([$("#equationRows")],".eq-row","","rows");
  setup([$("#equationExamples")],"button","equation-examples","examples");
  setup([$("#seriesExamples")],"button","sequence-examples","examples");
  const menu=$(".module-menu");
  if(menu)setup([menu],"a","modules-"+menu.querySelector("a").hash,"modules");
  document.querySelectorAll("#toolDirectory .group-items").forEach((root,i)=>{
    setup([root],"a:not([data-detail])","category-"+i,"directory");
  });
  if(!groups.length)return;
  document.body.append(live);
  function resolve(target){
    const root=target.closest?.("[data-sort]");
    if(!root||target.closest(".sort-reset,.searching"))return null;
    const g=groups.find(x=>x.roots.includes(root));
    if(!g||g.kind==="rows"&&!target.closest("[data-grip]"))return null;
    const node=target.closest(g.selector);
    if(!node||node.parentElement!==root||g.items().length<2)return null;
    return {g,node};
  }
  function mirror(s){
    const {node,g,rect}=s,outer=create("div","sort-mirror");
    outer.setAttribute("aria-hidden","true");outer.inert=true;
    const large=["cards","portal"].includes(g.kind);
    const ratio=Math.min(large?.83:1,(innerWidth-20)/rect.width,(innerHeight*.44)/rect.height);
    const w=rect.width*ratio,h=rect.height*ratio;
    const ox=(s.startX-rect.left)*ratio,oy=(s.startY-rect.top)*ratio;
    s.width=w;s.height=h;s.ox=ox;s.oy=oy;
    Object.assign(outer.style,{width:w+"px",height:h+"px"});
    if(large){
      const shell=create("div","site "+(g.kind==="cards"?"home-page":"portal portal-page"));
      shell.style.width=rect.width+"px";shell.style.height=rect.height+"px";shell.style.transform="scale("+ratio+")";
      const parent=create("div",node.parentElement.className);
      const copy=node.cloneNode(true);
      copy.classList.remove("sort-primed");
      copy.querySelectorAll("[id]").forEach(el=>el.removeAttribute("id"));
      for(let i=0;i<Math.min(2,[...node.parentElement.children].indexOf(node));i++){
        const spacer=create("i","");spacer.hidden=true;parent.append(spacer);
      }
      parent.append(copy);shell.append(parent);outer.append(shell);
    }else{
      const preview=create("div","sort-chip",label(node));
      if(g.kind==="rows")preview.classList.add("math-row");
      outer.append(preview);
    }
    document.body.append(outer);return outer;
  }
  function translate(s){
    const x=s.x-s.ox,y=s.y-s.oy;
    s.ghost.style.transform="translate3d("+x+"px,"+y+"px,0)"+(motion()?" rotate(-1.25deg)":"");
  }
  function orderAt(s,target){
    const items=s.g.items(),oldPos=items.indexOf(s.node);
    if(oldPos===target||target<0||target>=items.length)return false;
    items.splice(oldPos,1);items.splice(target,0,s.node);
    return place(s.g,items);
  }
  function updateTarget(s){
    if(!s.active||!s.moved)return;
    const {g,node,x,y}=s;
    // 目标以布局位置为准，回弹动画中间帧不会把卡片挤回原位。
    const items=g.items(),rects=items.map(n=>{
      const rect=n.getBoundingClientRect();
      const fx=moves.get(n);
      if(!fx||fx.playState!=="running")return rect;
      const parent=n.offsetParent?.getBoundingClientRect();
      if(!parent)return rect;
      const left=n.offsetLeft+parent.left+n.offsetParent.clientLeft-n.offsetParent.scrollLeft;
      const top=n.offsetTop+parent.top+n.offsetParent.clientTop-n.offsetParent.scrollTop;
      return {left,top,width:n.offsetWidth,height:n.offsetHeight};
    });
    const inside=(r,padX=0,padY=0)=>x>=r.left+padX&&x<=r.left+r.width-padX&&y>=r.top+padY&&y<=r.top+r.height-padY;
    if(inside(rects[items.indexOf(node)],-4,-4))return;
    const index=rects.findIndex(r=>inside(r,Math.min(9,r.width*.11),Math.min(6,r.height*.1)));
    if(index<0)return;
    if(orderAt(s,index)){
      const caption=label(node)+"，第 "+(index+1)+" 位";
      live.textContent=caption;
    }
  }
  function autoscroll(){
    const s=gesture;if(!s?.active)return;
    if(s.moved){
      const panel=s.g.kind==="directory"?$("#catalogPanel"):null;
      const clip=panel?.getBoundingClientRect();
      const top=clip?.top??Math.min(innerHeight*.33,Math.max(0,$(".masthead")?.getBoundingClientRect()?.bottom||0));
      const bottom=clip?.bottom??innerHeight;
      const margin=Math.min(58,(bottom-top)*.18);
      const speed=s.y<top+margin?Math.max(-18,Math.floor((s.y-top-margin)*.28)):
        s.y>bottom-margin?Math.min(18,Math.ceil((s.y-bottom+margin)*.28)):0;
      if(speed){
        const scroller=panel||document.scrollingElement,old=scroller.scrollTop;
        scroller.scrollTop+=speed;
        if(old!==scroller.scrollTop)s.dirty=true;
      }
      if(s.dirty){s.dirty=false;updateTarget(s);}
    }
    s.frame=requestAnimationFrame(autoscroll);
  }
  function lift(){
    const s=gesture;
    if(!s||s.active||!s.node.isConnected)return;
    s.node.classList.remove("sort-primed");
    s.active=true;s.before=s.g.items();s.rect=s.node.getBoundingClientRect();
    s.ghost=mirror(s);translate(s);
    document.documentElement.classList.add("is-sorting");
    s.node.classList.add("sort-gap");s.g.roots.forEach(r=>r.classList.add("sorting"));
    if(motion())s.ghost.firstElementChild.animate?.([{opacity:.55,scale:".94"},{opacity:1,scale:"1.03"},{scale:"1"}],{duration:280,easing:"ease-out"});
    buzz();live.textContent="正在移动"+label(s.node);
    autoscroll();
  }
  function start(e,p,touch){
    ignoreUntil=0;
    if(gesture||e.ctrlKey||e.altKey||e.shiftKey||e.metaKey)return;
    const hit=resolve(e.target);
    if(!hit)return;
    const s=gesture={...hit,touch,id:touch?p.identifier:p.pointerId,startX:p.clientX,startY:p.clientY,x:p.clientX,y:p.clientY};
    const grip=e.target.closest("[data-grip]");
    s.prime=setTimeout(()=>s.node.classList.add("sort-primed"),95);
    s.delay=setTimeout(lift,grip?220:360);
  }
  function move(e,p){
    const s=gesture;if(!s)return;
    s.x=p.clientX;s.y=p.clientY;
    const d=Math.hypot(s.x-s.startX,s.y-s.startY);
    if(!s.active){
      if(d>(s.touch?9:6))stop(false);
      return;
    }
    if(e.cancelable)e.preventDefault();
    if(d>4)s.moved=true;
    translate(s);s.dirty=true;
  }
  function stop(commit){
    const s=gesture;if(!s)return;
    clearTimeout(s.prime);clearTimeout(s.delay);cancelAnimationFrame(s.frame);s.node.classList.remove("sort-primed");
    if(!s.active){gesture=null;return;}
    if(commit)updateTarget(s);
    else place(s.g,s.before);
    const changed=!same(s.before,s.g.items());
    s.node.classList.remove("sort-gap");
    s.g.roots.forEach(r=>r.classList.remove("sorting"));
    document.documentElement.classList.remove("is-sorting");
    gesture=null;ignoreUntil=performance.now()+650;
    if(changed){
      persist(s.g);buzz();announce("已移到第 "+(s.g.items().indexOf(s.node)+1)+" 位");
    }else live.textContent=commit?"顺序未改变":"已取消移动";
    const rect=s.node.getBoundingClientRect(),ghost=s.ghost;
    if(!motion()||!ghost.animate){ghost.remove();return;}
    const target="translate3d("+rect.left+"px,"+rect.top+"px,0) scale("+rect.width/s.width+","+rect.height/s.height+")";
    const fx=ghost.animate([{transform:ghost.style.transform,opacity:1},{transform:target,opacity:.15}],
      {duration:195,easing:"cubic-bezier(.18,.8,.26,1)",fill:"both"});
    fx.onfinish=fx.oncancel=()=>ghost.remove();
    s.node.animate?.([{scale:".975"},{scale:"1.015",offset:.6},{scale:"1"}],{duration:290,easing:"ease-out"});
  }
  function keydown(e){
    if(gesture&&e.key==="Escape"){
      e.preventDefault();e.stopImmediatePropagation();stop(false);return;
    }
    if(gesture||!e.altKey||e.ctrlKey||e.metaKey||!/^Arrow(Left|Right|Up|Down)$/.test(e.key))return;
    const s=resolve(e.target);if(!s)return;
    e.preventDefault();e.stopPropagation();
    const items=s.g.items(),index=items.indexOf(s.node),dir=/Up|Left/.test(e.key)?-1:1;
    let to=index+dir;
    if(/Up|Down/.test(e.key)){
      const origin=s.node.getBoundingClientRect();
      let best=Infinity;
      items.forEach((n,i)=>{
        const rect=n.getBoundingClientRect(),dy=(rect.top-origin.top)*dir;
        if(dy<10)return;
        const d=dy+Math.abs(rect.left+rect.width/2-origin.left-origin.width/2);
        if(d<best){best=d;to=i;}
      });
    }
    if(orderAt(s,to)){
      persist(s.g);e.target.focus({preventScroll:true});e.target.scrollIntoView({block:"nearest"});
      announce("已移到第 "+(to+1)+" 位");
    }
  }
  // 触屏先让浏览器处理普通纵向滚动，只有长按生效后才接管移动。
  window.addEventListener("pointerdown",e=>{if(e.pointerType!=="touch"&&e.button===0)start(e,e,false);},true);
  window.addEventListener("pointermove",e=>{if(gesture&&!gesture.touch&&gesture.id===e.pointerId)move(e,e);},{capture:true,passive:false});
  for(const event of ["pointerup","pointercancel"])window.addEventListener(event,e=>{
    if(gesture&&!gesture.touch&&gesture.id===e.pointerId)stop(event==="pointerup");
  },true);
  window.addEventListener("touchstart",e=>{
    if(e.touches.length>1){stop(false);return;}
    start(e,e.changedTouches[0],true);
  },{capture:true,passive:true});
  window.addEventListener("touchmove",e=>{
    if(!gesture?.touch)return;
    const p=[...e.touches].find(t=>t.identifier===gesture.id);
    if(p)move(e,p);
  },{capture:true,passive:false});
  for(const event of ["touchend","touchcancel"])window.addEventListener(event,e=>{
    if(!gesture?.touch)return;
    if(gesture.active&&e.cancelable)e.preventDefault();
    stop(event==="touchend");
  },{capture:true,passive:false});
  for(const event of ["dragstart","contextmenu"])window.addEventListener(event,e=>{
    if(gesture?.active||gesture?.touch&&resolve(e.target))e.preventDefault();
  },true);
  window.addEventListener("click",e=>{
    if(gesture?.active||performance.now()<ignoreUntil&&e.detail>0){e.preventDefault();e.stopImmediatePropagation();}
  },true);
  window.addEventListener("keydown",keydown,true);
  for(const event of ["blur","pagehide","resize"])window.addEventListener(event,()=>stop(false));
  window.addEventListener("pageshow",e=>{if(e.persisted)groups.forEach(restore);});
})();
