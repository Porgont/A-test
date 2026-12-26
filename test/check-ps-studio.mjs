// Deterministic recipe and strip-render regression checks. No photograph needed.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const sources=["ps-lens-data","ps-camera-core","ps-studio-engine"].map(name=>
  readFileSync(new URL("../src/utility/"+name+".js",import.meta.url),"utf8"));
const {recipe,copy,processPhoto,curve,lenses}=new Function(sources.join("\n")+
  "\nreturn {recipe:psStudioRecipe,copy:psStudioCopy,processPhoto:psStudioProcess,curve:psStudioCurve,lenses:PS_LENS_DATA}")();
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
console.log(count+" passed, 0 failed");
