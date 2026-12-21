// Read-only MAIN-world listener injected only into the live room tab selected by the user.
// Never reads cookies, makes network requests, resolves UIDs, or forwards anonymous senders.
(()=>{
  if(globalThis.__puguaFaceFeed)return;
  globalThis.__puguaFaceFeed=true;
  const origParse=JSON.parse;
  const faceRe=/^(?:https?:)?\/\/i[012]\.hdslb\.com\/bfs\/face\/(?!noface\.)/i;
  const badId=/^(?:0+|-1|undefined|null|nan)$/i;
  let active=false;
  document.addEventListener('__pugua_face_ctrl',e=>{active=e.detail===true});
  const cleanId=v=>{
    const s=typeof v==='string'?v.trim():'';
    return s&&s.length<=96&&!badId.test(s)&&!/[\s|]/.test(s)?s:'';
  };
  const cleanFace=v=>{
    const s=typeof v==='string'?v.trim().split(/[?#]/,1)[0]:'';
    return s&&s.length<=350&&faceRe.test(s)?s:'';
  };
  function emitDanmu(res){
    const info=res.info;
    if(!Array.isArray(info)||!info[0])return;
    const meta=info[0],person=Array.isArray(info[2])?info[2]:[];
    const user=meta[15]?.user;
    const base=user?.base||{};
    if([base.is_mystery,user?.is_mystery,user?.anon?.is_anon].some(v=>v===true||v===1||v==='1'))return;
    let extra={};
    if(meta[15]?.extra&&typeof meta[15].extra==='object')extra=meta[15].extra;
    else if(typeof meta[15]?.extra==='string'&&meta[15].extra.length<=65536){
      try{extra=origParse(meta[15].extra)||{}}catch{}
    }
    const id=cleanId(extra.id_str)||cleanId(meta[15]?.id_str);
    if(!id)return;
    const out={id};
    const face=cleanFace(base.face)||cleanFace(base.uface)||cleanFace(user?.face)||cleanFace(user?.uface);
    if(face)out.face=face;
    const medal=user?.medal;
    const worn=medal?.is_lighted!==undefined||medal?.name;
    if(worn&&typeof medal?.name==='string'&&medal.name.trim()){
      out.medal=medal.name.trim().slice(0,16);
      const lvl=Number(medal.level);
      if(Number.isInteger(lvl)&&lvl>=1&&lvl<=999)out.level=lvl;
    }
    const title=typeof user?.title?.name==='string'?user.title.name.trim().slice(0,12):'';
    if(title&&!/^(?:\[表情\]\s*)+$/.test(title))out.title=title;
    const guard=Number(user?.guard?.level||user?.guard?.guard_level||info[7]);
    if(guard>=1&&guard<=3)out.guard=guard;
    if(person[2]===1||person[2]==='1'||person[2]===true)out.admin=true;
    const color=Number(meta[3]);
    if(Number.isInteger(color)&&color>=0&&color<=0xffffff)out.color=color;
    if(Object.keys(out).length<2)return;
    document.dispatchEvent(new CustomEvent('__pugua_face_data',{detail:JSON.stringify(out)}));
  }
  JSON.parse=function(text,reviver){
    const res=origParse.call(this,text,reviver);
    if(active&&res&&typeof res==='object'&&typeof res.cmd==='string'&&res.cmd.startsWith('DANMU_MSG')){
      try{emitDanmu(res)}catch{}
    }
    return res;
  };
})();
