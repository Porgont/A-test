// Deterministic recipe and strip-render regression checks. No photograph needed.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const sources=["ps-lens-data","ps-camera-core","ps-studio-engine","ps-studio-presets"].map(name=>
  readFileSync(new URL("../src/utility/"+name+".js",import.meta.url),"utf8"));
const {recipe,copy,processPhoto,curve,lenses,importPreset}=new Function(sources.join("\n")+
  "\nreturn {recipe:psStudioRecipe,copy:psStudioCopy,processPhoto:psStudioProcess,curve:psStudioCurve,lenses:PS_LENS_DATA,importPreset:psStudioPresetImport}")();
let count=0;
function check(label,fn){fn();console.log("PASS",label);count++}
const w=91,h=63,src=new Uint8ClampedArray(w*h*4);
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const p=4*(x+y*w);
  src[p]=x*2;src[p+1]=(y*3+x)%256;src[p+2]=(x^y)*1.8;src[p+3]=y<4?0:y<9?100:255;
  if(!src[p+3])src.fill(0,p,p+3);
}
const base=recipe(),tuned=recipe({exposure:.5,contrast:30,texture:29,clarity:-30,temperature:24,
  hsl:[[50,22,-45]],grading:[[350,25,-10]],rotate:1,crop:[0,.1,.65,.84],mirror:true,
  curves:[[[0,0],[120,135],[255,255]]],sharpen:38,distortion:8,vignette:10,colorNoise:12});
check("identity and round-trip",()=>{
  assert.deepEqual(processPhoto(src,w,h,base),src);
  assert.deepEqual(recipe(JSON.parse(JSON.stringify(tuned))),tuned);
});
check("invalid recipe fields are replaced with safe values",()=>{
  const p=recipe({lens:"invalid",enabled:true,saturation:999,grading:"",crop:[.5,.5,.6,1],
    exposure:Infinity,sharpen:-3,curves:[[[0,9],[1,1],[1,1],[255,0]]]});
  assert.deepEqual({...p,saturation:0},base);assert.equal(p.saturation,100);
});
check("profile and selective sync preserve the target crop and camera",()=>{
  const profile=lenses[0],pic=recipe({lens:profile.model,enabled:true,aperture:5.6,focal:profile.distortion[0][0]});
  const result=copy(pic,tuned,["light","grade","curve","mixer"],{});
  assert.equal(result.lens,pic.lens);assert.equal(result.aperture,pic.aperture);assert.equal(result.enabled,true);
  assert.equal(result.exposure,tuned.exposure);assert.equal(result.rotate,0);assert.equal(result.crop,null);
  assert.equal(result.temperature,0);
  assert.deepEqual(result.hsl,tuned.hsl);assert.notEqual(result.hsl[0],tuned.hsl[0]);
  assert.notEqual(result.curves[0][0],tuned.curves[0][0]);assert.notEqual(result.grading[0],tuned.grading[0]);
});
check("curve interpolation preserves anchors and monotonic intervals",()=>{
  const c=curve([[0,0],[35,30],[66,45],[127,45],[255,251]]);
  assert.ok(c.every((v,i)=>i===0||v>=c[i-1]));assert.equal(c[35],30);assert.equal(c[88],45);assert.equal(c[255],251);
});
check("isolated color and tone controls change pixels without touching alpha or input",()=>{
  const original=src.slice();
  for(const param of [{exposure:1},{contrast:30},{vibrance:80},{temperature:90},{tint:-60},{texture:91},
    {clarity:-40},{dehaze:41},{hsl:[[60,20,30]]},{grading:[[200,50,17]]},{curves:tuned.curves}]){
    const result=processPhoto(src,w,h,recipe(param));
    assert.ok(result.some((v,i)=>v!==src[i]),JSON.stringify(param));
    assert.ok(result.every((v,i)=>i%4!==3||v===src[i]));
    assert.deepEqual(src,original);
  }
});
check("worker strips match whole-image processing, including lens and detail halos",()=>{
  for(const p of [tuned,recipe({clarity:48,texture:-28}),recipe({...tuned,lens:lenses[0].model,enabled:true})]){
    const expected=processPhoto(src,w,h,p);
    for(let y=0;y<h;y+=11){
      const rect={x:0,y,w,h:Math.min(11,h-y)};
      const data=processPhoto(src,w,h,p,rect);
      assert.deepEqual(data,expected.slice(y*w*4,(y+rect.h)*w*4));
    }
  }
});
check("Lightroom XMP presets map tone, color, curves, HSL, grading and grayscale",()=>{
  const xmp=`<?xpacket begin=""?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:PresetType="Normal"
    crs:Exposure2012="+0.65" crs:Contrast2012="+18" crs:Highlights2012="-35" crs:Shadows2012="+24"
    crs:Whites2012="+8" crs:Blacks2012="-12" crs:IncrementalTemperature="14" crs:IncrementalTint="-6"
    crs:Vibrance="+22" crs:Saturation="-5" crs:Texture="+11" crs:Clarity2012="+16" crs:Dehaze="+9"
    crs:Sharpness="45" crs:LuminanceSmoothing="18" crs:ColorNoiseReduction="22"
    crs:VignetteAmount="-14" crs:VignetteMidpoint="42"
    crs:SplitToningShadowHue="220" crs:SplitToningShadowSaturation="18"
    crs:SplitToningHighlightHue="45" crs:SplitToningHighlightSaturation="12"
    crs:SplitToningBalance="10" crs:ColorGradeBlending="65"
    crs:HueAdjustmentRed="-8" crs:SaturationAdjustmentOrange="12" crs:LuminanceAdjustmentBlue="-15"
    crs:ConvertToGrayscale="False">
    <crs:Name><rdf:Alt><rdf:li xml:lang="x-default">Film Warm &amp; Teal</rdf:li></rdf:Alt></crs:Name>
    <crs:ToneCurvePV2012><rdf:Seq><rdf:li>0, 0</rdf:li><rdf:li>64, 58</rdf:li><rdf:li>192, 204</rdf:li><rdf:li>255, 255</rdf:li></rdf:Seq></crs:ToneCurvePV2012>
  </rdf:Description></rdf:RDF></x:xmpmeta>`;
  const p=importPreset(xmp,"film.xmp","Imported");
  assert.equal(p.name,"Film Warm & Teal");
  assert.equal(p.settings.exposure,.65);assert.equal(p.settings.contrast,18);assert.equal(p.settings.highlights,-35);
  assert.equal(p.settings.shadows,24);assert.equal(p.settings.whites,8);assert.equal(p.settings.blacks,-12);
  assert.equal(p.settings.temperature,14);assert.equal(p.settings.tint,-6);assert.equal(p.settings.vibrance,22);
  assert.equal(p.settings.saturation,-5);assert.equal(p.settings.texture,11);assert.equal(p.settings.clarity,16);
  assert.equal(p.settings.dehaze,9);assert.equal(p.settings.sharpen,45);assert.equal(p.settings.luminance,18);
  assert.equal(p.settings.colorNoise,22);assert.equal(p.settings.vignette,-14);assert.equal(p.settings.midpoint,42);
  assert.equal(p.settings.balance,10);assert.equal(p.settings.blending,65);
  assert.deepEqual(p.settings.curves[0],[[0,0],[64,58],[192,204],[255,255]]);
  assert.deepEqual(p.settings.hsl[0],[-8,0,0]);assert.deepEqual(p.settings.hsl[1],[0,12,0]);assert.deepEqual(p.settings.hsl[5],[0,0,-15]);
  assert.deepEqual(p.settings.grading[0],[220,18,0]);assert.deepEqual(p.settings.grading[1],[35,0,0]);assert.deepEqual(p.settings.grading[2],[45,12,0]);
  const bw=importPreset(`<x:xmpmeta><rdf:Description xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/" crs:Exposure2012="0.2"><crs:Name><rdf:Alt><rdf:li>Mono</rdf:li></rdf:Alt></crs:Name><crs:Treatment>Black &amp; White</crs:Treatment></rdf:Description></x:xmpmeta>`,"mono.xmp","Imported");
  assert.equal(bw.name,"Mono");assert.equal(bw.settings.saturation,-100);assert.equal(bw.settings.exposure,.2);
});
check("JSON presets accept Photo-mode exports, flat or nested Lightroom keys and filename names",()=>{
  const own=importPreset(JSON.stringify({type:"conium.photo.preset",version:1,name:"Warm Only",settings:{temperature:22,shadows:15}}),"warm.json","Imported");
  assert.equal(own.name,"Warm Only");assert.equal(own.settings.temperature,22);assert.equal(own.settings.shadows,15);assert.equal(own.settings.exposure,0);
  const flat=importPreset(JSON.stringify({name:"Flat LR",Exposure2012:"+0.4",Clarity2012:"15",IncrementalTemperature:-12,
    HueAdjustmentGreen:10,ToneCurvePV2012:[[0,0],[128,140],[255,255]],SplitToningShadowHue:200,SplitToningShadowSaturation:20}),"flat.json","Imported");
  assert.equal(flat.settings.exposure,.4);assert.equal(flat.settings.clarity,15);assert.equal(flat.settings.temperature,-12);
  assert.deepEqual(flat.settings.hsl[3],[10,0,0]);assert.deepEqual(flat.settings.grading[0],[200,20,0]);assert.deepEqual(flat.settings.curves[0],[[0,0],[128,140],[255,255]]);
  const nested=importPreset(JSON.stringify({presetName:"Nested",adjustments:{clarity:18,Texture:7}}),"nested.json","Imported");
  assert.equal(nested.name,"Nested");assert.equal(nested.settings.clarity,18);assert.equal(nested.settings.texture,7);
  const list=importPreset(JSON.stringify([{name:"First",settings:{contrast:5}}]),"list.json","Imported");
  assert.equal(list.name,"First");assert.equal(list.settings.contrast,5);
  const namedByFile=importPreset(JSON.stringify({settings:{contrast:12}}),"My Film_v2.photo.json","Imported");
  assert.equal(namedByFile.name,"My Film v2");
  const curveFixed=importPreset(JSON.stringify({ToneCurvePV2012:"0,10\n64,70\n64,60\n255,250"}),"curve.json","Imported");
  assert.deepEqual(curveFixed.settings.curves[0],[[0,10],[64,60],[255,250]]);
  assert.equal(importPreset("not json","x.json","Imported"),null);
  assert.equal(importPreset("<xmpmeta><foo bar=\"1\"/></xmpmeta>","x.xmp","Imported"),null);
  assert.equal(importPreset(JSON.stringify({name:"No settings"}),"x.json","Imported"),null);
});
console.log(count+" passed, 0 failed");
