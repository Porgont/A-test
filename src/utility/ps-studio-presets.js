/* Import photo presets from Photo-mode JSON or Lightroom / Camera Raw XMP.
 * Keeps the mapping in pure data form so previews and tests share one parser. */
const PS_STUDIO_PRESET_FIELDS={
  exposure:"exposure",exposure2012:"exposure",
  contrast:"contrast",contrast2012:"contrast",
  highlights:"highlights",highlights2012:"highlights",
  shadows:"shadows",shadows2012:"shadows",
  whites:"whites",whites2012:"whites",
  blacks:"blacks",blacks2012:"blacks",
  temperature:"temperature",incrementaltemperature:"temperature",
  tint:"tint",incrementaltint:"tint",
  vibrance:"vibrance",saturation:"saturation",texture:"texture",
  clarity:"clarity",clarity2012:"clarity",dehaze:"dehaze",
  vignette:"vignette",vignetteamount:"vignette",
  midpoint:"midpoint",vignettemidpoint:"midpoint",
  sharpen:"sharpen",sharpness:"sharpen",
  luminance:"luminance",luminancesmoothing:"luminance",
  detail:"detail",sharpendetail:"detail",
  colornoise:"colorNoise",colornoisereduction:"colorNoise",
  balance:"balance",splittoningbalance:"balance",colorgradebalance:"balance"
};
const PS_STUDIO_PRESET_HSL=["red","orange","yellow","green","aqua","blue","purple","magenta"];
const PS_STUDIO_PRESET_HSL_KEYS=(()=>{
  const keys={},aliases={aqua:["cyan"],purple:["violet"]};
  PS_STUDIO_PRESET_HSL.forEach((band,i)=>{
    for(const name of [band,...(aliases[band]||[])]){
      keys["hueadjustment"+name]=[i,0];
      keys["saturationadjustment"+name]=[i,1];
      keys["luminanceadjustment"+name]=[i,2];
    }
  });
  return keys;
})();
function psStudioPresetNumber(value){
  if(typeof value==="number")return Number.isFinite(value)?value:null;
  if(typeof value!=="string")return null;
  const m=/^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*%?\s*$/i.exec(value);
  return m&&Number.isFinite(Number(m[1]))?Number(m[1]):null;
}
function psStudioPresetBool(value){
  return value===true||value===1||(typeof value==="string"&&/^(?:true|1|yes)$/i.test(value.trim()));
}
function psStudioPresetName(name,filename,fallback){
  let s=String(name??"").replace(/\s+/g," ").trim();
  if(!s){
    s=String(filename||"").replace(/\\/g,"/").split("/").pop()
      .replace(/\.(?:photo\.)?json$/i,"").replace(/\.(?:xmp|xml)$/i,"")
      .replace(/[_-]+/g," ").trim();
  }
  return (s||fallback||"Preset").slice(0,52);
}
function psStudioPresetCurve(value){
  const pts=[];
  const add=(x,y)=>{x=psStudioPresetNumber(x);y=psStudioPresetNumber(y);if(x!==null&&y!==null)pts.push([Math.round(x),Math.round(y)])};
  if(Array.isArray(value)){
    for(const point of value){
      if(Array.isArray(point)&&point.length>=2)add(point[0],point[1]);
      else if(point&&typeof point==="object"&&"x" in point&&"y" in point)add(point.x,point.y);
    }
  }else if(typeof value==="string"){
    for(const match of value.matchAll(/(-?\d+(?:\.\d+)?)\s*[,:=]\s*(-?\d+(?:\.\d+)?)/g))add(match[1],match[2]);
  }else if(value&&typeof value==="object"&&Array.isArray(value.points)){
    return psStudioPresetCurve(value.points);
  }
  const valid=pts.filter(([x,y])=>x>=0&&x<=255&&y>=0&&y<=255).sort((a,b)=>a[0]-b[0]);
  const unique=[];
  for(const point of valid){
    if(unique.length&&unique.at(-1)[0]===point[0])unique[unique.length-1]=point;
    else unique.push(point);
  }
  if(!unique.length)return null;
  if(unique[0][0]>0)unique.unshift([0,0]);
  if(unique.at(-1)[0]<255)unique.push([255,255]);
  while(unique.length>18)unique.splice(1,1);
  return unique.length>=2?unique:null;
}
function psStudioPresetApply(out,key,value,state){
  const name=String(key??"").toLowerCase().replace(/[^a-z0-9]/g,"");
  if(!name)return false;
  if(name==="treatment"||name==="converttograyscale"){
    if(psStudioPresetBool(value)||/black\s*&\s*white|monochrome|grayscale|黑白|单色/i.test(String(value)))state.gray=true;
    return false;
  }
  if(name==="hsl"||name==="curves"||name==="grading"){
    if(!Array.isArray(value))return false;
    out[name]=value;state.count++;return true;
  }
  const curve=/^tonecurve(?:pv2012)?(red|green|blue)?$/.exec(name);
  if(curve){
    const points=psStudioPresetCurve(value);if(!points)return false;
    const index=curve[1]?{red:1,green:2,blue:3}[curve[1]]:0;
    if(!state.curves)state.curves={};
    state.curves[index]=points;state.count++;return true;
  }
  if(PS_STUDIO_PRESET_HSL_KEYS[name]){
    const [band,channel]=PS_STUDIO_PRESET_HSL_KEYS[name],v=psStudioPresetNumber(value);
    if(v===null)return false;
    if(!state.hsl)state.hsl=Array.from({length:8},()=>[0,0,0]);
    state.hsl[band][channel]=v;state.count++;return true;
  }
  const grade=/^(?:splittoning|colorgrade)(shadow|midtone|highlight)(hue|saturation|sat|luminance|lum)$/.exec(name);
  if(grade){
    const v=psStudioPresetNumber(value);if(v===null)return false;
    const index={shadow:0,midtone:1,highlight:2}[grade[1]];
    const channel={hue:0,saturation:1,sat:1,luminance:2,lum:2}[grade[2]];
    if(!state.grading)state.grading=[[215,0,0],[35,0,0],[48,0,0]];
    state.grading[index][channel]=v;state.count++;return true;
  }
  if(name==="blending"||name==="colorgradeblending"){
    const v=psStudioPresetNumber(value);if(v===null)return false;
    out.blending=v;state.count++;return true;
  }
  const field=PS_STUDIO_PRESET_FIELDS[name];
  if(!field)return false;
  const v=psStudioPresetNumber(value);if(v===null)return false;
  if((name==="temperature"||name==="tint")&&Math.abs(v)>100)return false;
  out[field]=v;state.count++;return true;
}
function psStudioPresetFinish(out,state,name,filename,fallback){
  if(state.gray)out.saturation=-100;
  if(state.grading&&!out.grading)out.grading=state.grading;
  if(state.hsl&&!out.hsl)out.hsl=state.hsl;
  if(state.curves&&!out.curves)out.curves=[0,1,2,3].map(i=>state.curves[i]||[[0,0],[255,255]]);
  if(!state.count&&!state.gray)return null;
  return {name:psStudioPresetName(name,filename,fallback),settings:psStudioRecipe(out)};
}
function psStudioPresetFromXMP(xml,filename,fallback){
  const out={},state={count:0};
  let name="";
  const decode=value=>String(value??"")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1")
    .replace(/&#x([0-9a-f]+);/gi,(_,hex)=>String.fromCodePoint(parseInt(hex,16)))
    .replace(/&#(\d+);/g,(_,dec)=>String.fromCodePoint(Number(dec)))
    .replace(/&(?:amp|lt|gt|quot|apos);/g,token=>({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":"\"","&apos;":"'"}[token]));
  for(const match of xml.matchAll(/([A-Za-z_][\w.-]*):([A-Za-z_][\w.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)){
    const prefix=match[1].toLowerCase(),local=match[2].toLowerCase(),value=decode(match[3]??match[4]);
    if(local==="name"||local==="presetname"||local==="title"){if(!name)name=value;continue}
    psStudioPresetApply(out,local,value,state);
  }
  for(const match of xml.matchAll(/(?:^|\s)([A-Za-z_][\w.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)){
    if(match[1].includes(":"))continue;
    const local=match[1].toLowerCase(),value=decode(match[2]??match[3]);
    if(local==="name"||local==="presetname"||local==="title"){if(!name)name=value;continue}
    if(!(local in out))psStudioPresetApply(out,local,value,state);
  }
  for(const match of xml.matchAll(/<(?:[A-Za-z_][\w.-]*:)?([A-Za-z_][\w.-]*)(?:\s[^<>]*)?>([^<]+)<\/(?:[A-Za-z_][\w.-]*:)?\1\s*>/g)){
    psStudioPresetApply(out,match[1],decode(match[2].trim()),state);
  }
  const nameBlock=xml.match(/<(?:[A-Za-z_][\w.-]*:)?(Name|PresetName|title)\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?\1\s*>/i);
  if(nameBlock){
    const items=[...nameBlock[2].matchAll(/<(?:[A-Za-z_][\w.-]*:)?li\b[^>]*>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?li>/gi)].map(x=>decode(x[1].replace(/<[^>]+>/g," ").trim())).filter(Boolean);
    name=items[0]||decode(nameBlock[2].replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim())||name;
  }
  for(const base of ["ToneCurvePV2012","ToneCurve"]){
    for(const [suffix,index] of [["",0],["Red",1],["Green",2],["Blue",3]]){
      if(base==="ToneCurve"&&state.curves&&state.curves[index])continue;
      const re=new RegExp("<(?:[A-Za-z_][\\w.-]*:)?"+base+suffix+"\\b[^>]*>([\\s\\S]*?)<\\/(?:[A-Za-z_][\\w.-]*:)?"+base+suffix+"\\s*>","i");
      const block=xml.match(re);if(!block)continue;
      const text=decode(block[1].replace(/<[^>]+>/g,"\n"));
      psStudioPresetApply(out,"tonecurvepv2012"+suffix.toLowerCase(),text,state);
    }
  }
  return psStudioPresetFinish(out,state,name,filename,fallback);
}
function psStudioPresetFromJSON(data,filename,fallback){
  const out={},state={count:0};
  let name="";
  function visit(object,depth){
    if(!object||typeof object!=="object"||Array.isArray(object)||depth>4)return;
    for(const [key,value] of Object.entries(object)){
      const normalized=String(key).toLowerCase().replace(/[^a-z0-9]/g,"");
      if(typeof value==="string"){
        if((normalized==="name"||normalized==="presetname"||normalized==="title"||normalized==="label")&&!name&&value.trim()){name=value.trim();continue}
      }
      if(value&&typeof value==="object"&&!Array.isArray(value)){visit(value,depth+1);continue}
      psStudioPresetApply(out,key,value,state);
    }
  }
  let root=data;
  if(root&&typeof root==="object"&&!Array.isArray(root)){
    for(const key of ["presets","items"])if(Array.isArray(root[key])&&root[key].length){root=root[key][0];break}
  }
  if(Array.isArray(root)){
    for(const item of root){
      const parsed=psStudioPresetFromJSON(item,filename,fallback);
      if(parsed)return parsed;
    }
    return null;
  }
  visit(root,0);
  return psStudioPresetFinish(out,state,name,filename,fallback);
}
function psStudioPresetImport(text,filename,fallback){
  const source=String(text??"").replace(/^\uFEFF/,"").trim();
  if(!source)return null;
  if(source[0]==="<")return psStudioPresetFromXMP(source,filename,fallback);
  let data;
  try{data=JSON.parse(source)}catch{return null}
  return psStudioPresetFromJSON(data,filename,fallback);
}