const StudyUI=(()=>{
  "use strict";
  const $=id=>document.getElementById(id);
  function el(tag,cls="",s){
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(s!=null)node.textContent=s;
    return node;
  }
  function button(label,fn,cls=""){
    const b=el("button",cls,label);b.type="button";b.addEventListener("click",fn);
    return b;
  }
  function options(select,pairs,current){
    select.replaceChildren(...pairs.map(([v,s])=>{const o=el("option","",s);o.value=v;return o;}));
    if(pairs.some(([v])=>v===current))select.value=current;
  }
  function list(node,steps){
    node.replaceChildren(...steps.map(([title,content])=>{
      const item=el("li");item.append(el("b","",title),el("div","",content));return item;
    }));
  }
  function stats(node,pairs){
    node.replaceChildren(...pairs.map(([label,content])=>{
      const box=el("div","metric"),text=el("strong","",content);
      if(content.length>16)text.className="small-value";
      box.append(el("span","",label),text);return box;
    }));
  }
  function active(root,attribute,value){
    root.querySelectorAll("["+attribute+"]").forEach(b=>b.setAttribute("aria-pressed",String(b.getAttribute(attribute)===String(value))));
  }
  const reduce=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;
  function flash(target){
    if(!target.animate||reduce())return;
    target.animate([{opacity:.5,transform:"translateY(5px) scale(.994)"},{opacity:1,transform:"none"}],
      {duration:290,easing:"cubic-bezier(.16,.85,.25,1)"});
  }
  function status(node,msg,error=false){node.textContent=msg;node.classList.toggle("is-error",error);}
  function reveal(node){
    if(innerWidth>850)return;
    requestAnimationFrame(()=>{
      const box=node.getBoundingClientRect();
      if(box.top<0||box.top+Math.min(210,box.height)>innerHeight)
        node.scrollIntoView({block:"start",behavior:reduce()?"instant":"smooth"});
    });
  }
  function palette(){
    const theme=document.documentElement.dataset.skin,dark=["glass","neon","mono"].includes(theme);
    return dark?{ink:"#e9f5ff",muted:"#b0c7e7",grid:"#7297c2",paper:"#10284c",blue:"#6bd0ff",sky:"#76baff",gold:"#ffba5b",violet:"#d3a2ff",red:"#ff99a6"}:
      {ink:"#142c55",muted:"#48648d",grid:"#719edd",paper:"#f9fcff",blue:"#1659da",sky:"#36a5f5",gold:"#cb5314",violet:"#844ad4",red:"#c93451"};
  }
  function redrawOnChange(node,fn){
    new ResizeObserver(fn).observe(node);
    new MutationObserver(fn).observe(document.documentElement,{attributes:true,attributeFilter:["data-skin"]});
  }
  function nice(step){
    const power=10**Math.floor(Math.log10(step)),n=step/power;
    return (n<=1?1:n<=2?2:n<=5?5:10)*power;
  }
  // 大规模计算放在独立线程中，公式只作为数据通过消息传入。
  function task(scriptId,entry,local,timeout=6500){
    let worker=null,timer=0,url="",token=0;
    function cancel(){
      token++;clearTimeout(timer);if(worker)worker.terminate();worker=null;
      if(url)URL.revokeObjectURL(url);url="";
    }
    function run(data,done,light=false){
      cancel();
      const current=token;
      function finish(value,error){
        if(current!==token)return;
        cancel();done(value,error);
      }
      function fallback(){
        if(current!==token)return;
        let value;
        try{value=local(data);}catch(e){finish(null,e.message);return;}
        finish(value);
      }
      if(light||typeof Worker==="undefined"){fallback();return;}
      try{
        const src=$(scriptId).textContent+"\nself.onmessage=e=>{try{postMessage({value:"+entry+"(e.data)})}catch(error){postMessage({error:error.message})}};";
        url=URL.createObjectURL(new Blob([src],{type:"text/javascript"}));
        worker=new Worker(url);
        worker.onmessage=e=>finish(e.data.value,e.data.error);
        worker.onerror=e=>{e.preventDefault();fallback();};
        worker.postMessage(data);
        timer=setTimeout(()=>finish(null,"本次计算用时过长。请降低次数、缩小项号或简化公式。"),timeout);
      }catch(_){fallback();}
    }
    return {run,cancel};
  }
  return {task,$,el,button,options,list,stats,active,reduce,flash,status,reveal,palette,redrawOnChange,nice};
})();
