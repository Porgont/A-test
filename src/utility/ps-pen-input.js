// 部分驱动用 mouse 或空类型上报笔尖，也可能只在合并采样中携带压力。
// 只在画布、试笔区跟踪一次接触。普通鼠标按下的标准值 0.5 和手指压力都不能作为识别依据。
const psPenInput=(()=>{
  const active=new Set(),identified=new WeakSet(),samples=new WeakMap();
  const native=e=>e.pointerType==="pen"||e.pointerType==="stylus"||e.pointerType==="3"||e.pointerType===3||e.touchType==="stylus";
  function evidence(e){
    if(native(e))return true;
    if(e.pointerType==="touch"||e.sourceCapabilities?.firesTouchEvents)return false;
    return !!(e.tiltX||e.tiltY||e.twist||e.tangentialPressure||e.buttons&32||e.pressure>0&&e.pressure<=1&&e.pressure!==.5);
  }
  function packets(e){
    if(!e.getCoalescedEvents)return [];
    let list=samples.get(e);
    if(!list){list=e.getCoalescedEvents()||[];samples.set(e,list)}
    return list;
  }
  function observe(e){
    const id=e.pointerId;
    if(e.type==="pointerdown")active.delete(id);
    const end=e.type==="pointerup"||e.type==="pointercancel"||e.type==="lostpointercapture";
    if(active.has(id)||native(e)||!end&&e.pointerType!=="touch"&&(evidence(e)||e.buttons&&packets(e).some(evidence))){
      identified.add(e);
      if(!end&&(e.type==="pointerdown"||e.buttons))active.add(id);
    }
    if(end)active.delete(id);
  }
  function bind(node){
    for(const type of ["pointerdown","pointermove","pointerup","pointercancel","lostpointercapture"]){
      node.addEventListener(type,observe,{capture:true,passive:true});
    }
    window.addEventListener("blur",()=>active.clear());
  }
  function force(e){
    const last=packets(e).at(-1);
    return Number.isFinite(last?.pressure)?last.pressure:e.pressure??0;
  }
  return {bind,packets,force,is:e=>native(e)||identified.has(e),recognize:e=>identified.add(e)};
})();
