// 部分驱动用 mouse 或空类型上报笔尖，也可能只在合并采样中携带压力。
// 只在画布、试笔区跟踪一次接触。普通鼠标按下的标准值 0.5 和手指压力都不能作为识别依据。
const psPenInput=(()=>{
  const active=new Map(),identified=new WeakSet(),rubbers=new WeakSet(),samples=new WeakMap();
  const native=e=>e.pointerType==="pen"||e.pointerType==="stylus"||e.pointerType==="3"||e.pointerType===3||e.touchType==="stylus";
  const is=e=>native(e)||identified.has(e);
  const touch=e=>!is(e)&&(e.pointerType==="touch"||e.pointerType==="2"||e.pointerType===2||!!e.sourceCapabilities?.firesTouchEvents);
  const eraser=e=>e.button===5||!!(e.buttons&32)||rubbers.has(e);
  const pressed=e=>!!(e.buttons&1||e.buttons&32);
  function evidence(e){
    if(native(e))return true;
    if(touch(e))return false;
    return !!(e.tiltX||e.tiltY||e.twist||e.tangentialPressure||eraser(e)||e.pressure>0&&e.pressure<=1&&e.pressure!==.5);
  }
  function packets(e){
    if(typeof e.getCoalescedEvents!=="function")return [];
    let list=samples.get(e);
    if(!list){
      try{list=e.getCoalescedEvents()||[]}catch{list=[]}
      samples.set(e,list);
    }
    return list;
  }
  function recognize(e,source){
    identified.add(e);
    if(source?.buttons&32)rubbers.add(e);
  }
  function observe(e){
    const id=e.pointerId;
    if(e.type==="pointerdown")active.delete(id);
    const end=e.type==="pointerup"||e.type==="pointercancel"||e.type==="lostpointercapture";
    // An emulated mouse's coalesced packets may omit the touch source.
    // Keep its origin until lift, while allowing an explicit stylus report.
    const known=active.get(id),finger=known===false||touch(e);
    if(known||native(e)||!end&&!finger&&(evidence(e)||e.buttons&&packets(e).some(evidence))){
      identified.add(e);
      if(!end&&(e.type==="pointerdown"||e.buttons))active.set(id,true);
    }else if(finger&&e.type==="pointerdown")active.set(id,false);
    if(end)active.delete(id);
  }
  function bind(node){
    for(const type of ["pointerdown","pointermove","pointerup","pointercancel","lostpointercapture"]){
      node.addEventListener(type,observe,{capture:true,passive:true});
    }
    for(const type of ["blur","pagehide"])window.addEventListener(type,()=>active.clear());
  }
  function force(e){
    const last=packets(e).at(-1);
    return Number.isFinite(last?.pressure)?last.pressure:e.pressure??0;
  }
  return {bind,packets,force,is,touch,eraser,pressed,recognize};
})();
