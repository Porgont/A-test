import {clamp,rect,widgetValue,fitWidget,layerDepth,layerKind,copyComponent,isLocked,isHidden,layerStack,cleanPose} from './core.mjs';

export function rotatePoint(x,y,angle){
  const rad=angle*Math.PI/180,cos=Math.cos(rad),sin=Math.sin(rad);
  return {x:x*cos-y*sin,y:x*sin+y*cos};
}
export function wrapAngle(value){
  return Math.round(((((value+180)%360)+360)%360-180)*10)/10;
}
export function poseAt(c,id){
  return {turn:c.layerState[id]?.turn||0,pivot:c.layerState[id]?.pivot??4};
}
export function anchorOf(box,{turn,pivot}){
  const offset=rotatePoint((pivot%3-1)*box.w/2,(Math.floor(pivot/3)-1)*box.h/2,turn);
  return {x:box.x+box.w/2+offset.x,y:box.y+box.h/2+offset.y};
}
export function rotatedBox(box,turn){
  if(!turn)return box;
  const w=rotatePoint(box.w,0,turn),h=rotatePoint(0,box.h,turn);
  const width=Math.abs(w.x)+Math.abs(h.x),height=Math.abs(w.y)+Math.abs(h.y);
  return {x:box.x+(box.w-width)/2,y:box.y+(box.h-height)/2,w:width,h:height};
}
// Rotate and scale in the layer's own coordinate system, keeping the selected
// reference point still until the existing canvas bounds require a clamp.
export function pivotBox(c,id,g,box,pose,turn,scale=1){
  const anchor=anchorOf(box,pose);
  const size=fitWidget(id,{x:0,y:0,w:box.w*scale,h:box.h*scale},g,'',c);
  const next=anchorOf({...size,x:0,y:0},{...pose,turn});
  return fitWidget(id,{...size,x:anchor.x-next.x,y:anchor.y-next.y},g,'',c);
}
export function resizeTurned(c,id,g,box,turn,edge,dx,dy){
  const shift=rotatePoint(dx,dy,-turn);
  const vx=edge.includes('w')?-1:edge.includes('e')?1:0;
  const vy=edge.includes('n')?-1:edge.includes('s')?1:0;
  const wanted={x:0,y:0,w:box.w+shift.x*vx,h:box.h+shift.y*vy};
  const size=fitWidget(id,wanted,g,vy&&!vx?'s':vx&&!vy?'e':'',c);
  const delta=rotatePoint(vx*(size.w-box.w)/2,vy*(size.h-box.h)/2,turn);
  return fitWidget(id,{...size,x:box.x+(box.w-size.w)/2+delta.x,y:box.y+(box.h-size.h)/2+delta.y},g,'',c);
}
export function transformPatch(c,id,g,box,pose){
  if(isLocked(c,id)||isHidden(c,id))throw Error('请先显示并解锁图层。');
  const flags={...c.layerState[id]};
  delete flags.turn;delete flags.pivot;
  Object.assign(flags,cleanPose(pose,layerKind(c,id)));
  const layerState={...c.layerState,[id]:flags};
  const widgets={...c.widgets,[id]:widgetValue(fitWidget(id,box,g,'',c),g,layerDepth(c,id))};
  return {layerState,widgets};
}
// Copy on drop. Nothing is inserted into the live configuration during a
// gesture. A cancelled drag and an over-capacity group are both no-ops.
export function copyAt(c,boxes,g){
  const source=layerStack(c).filter(id=>boxes[id]&&!isLocked(c,id)&&!isHidden(c,id));
  if(!source.length)throw Error('请先显示并解锁图层。');
  const view={...c},patch={},ids={};
  for(const id of [...source].reverse()){
    const result=copyComponent(view,id,boxes[id]);
    Object.assign(view,result.patch);Object.assign(patch,result.patch);
    ids[id]=result.id;
    view.widgets[result.id]=widgetValue(fitWidget(result.id,boxes[id],g,'',view),g,layerDepth(view,result.id));
  }
  // Bind copied chat cards to their copied alert layer, regardless of order.
  // Copying only the chat cards intentionally keeps the existing source.
  for(const id of Object.values(ids)){
    const layer=view.layers[id];
    if(layer.kind==='cards'&&ids[layer.options.cardSource])layer.options.cardSource=ids[layer.options.cardSource];
  }
  // Preserve fully selected groups without joining their new siblings.
  const groups=[...c.groups];
  for(const group of c.groups){
    if(!group.items.every(id=>ids[id]))continue;
    let n=1;while(groups.some(v=>v.id==='set-'+n))n++;
    groups.push({id:'set-'+n,name:group.name.slice(0,23)+' 副本',items:group.items.map(id=>ids[id])});
  }
  if(groups.length!==c.groups.length)patch.groups=groups;
  return {ids:source.map(id=>ids[id]),patch};
}
