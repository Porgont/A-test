import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const code=["ps-lens-data","ps-camera-core","ps-studio-engine"].map(name=>
  readFileSync(new URL("../src/utility/"+name+".js",import.meta.url),"utf8")).join("\n");
const {curve,recipe,camera,studio}=new Function(code+
  "\nreturn {curve:psPhotoContrast,recipe:psStudioRecipe,camera:psPhotoProcess,studio:psStudioProcess}")();
const src=new Uint8ClampedArray(256*4);
for(let x=0;x<256;x++)src.set([x,x,x,x%2?255:128],x*4);

// Test before quantization. Adjacent slider ticks can round to the same byte.
for(const haze of [-100,0,100]){
  let previous;
  for(let contrast=-100;contrast<=100;contrast++){
    const ct=1+contrast*.008+haze*.005;
    const row=Array.from({length:256},(_,i)=>curve(i,ct));
    assert.equal(row[0],0);assert.equal(row[255],255);
    assert(row.every((n,i)=>!i||n>row[i-1]),"reversed tone curve");
    if(previous)assert(row.every((n,i)=>i===0||i===255||(i<128?n<previous[i]:n>previous[i])),"inactive contrast interval");
    previous=row;
  }
}
for(const process of [camera,studio]){
  const apply=(contrast,rect)=>process(src,256,1,recipe({contrast}),rect);
  assert.deepEqual(apply(0),src);
  for(const [a,b] of [[57,100],[-94,-100]]){
    const out=apply(b);
    assert.notDeepEqual(out,apply(a));
    assert(out.every((v,i)=>i%4!==3||v===src[i]));
    assert.deepEqual(apply(b,{x:31,y:0,w:179,h:1}),out.slice(31*4,210*4));
  }
}

// Avoid clipping bright pixels before a subsequent whites adjustment.
const bright=contrast=>studio(src,256,1,recipe({exposure:2,whites:-100,contrast}));
const neutral=bright(0);
assert.equal(neutral[180*4],252);
for(const step of [-1,1])assert(bright(step).every((n,i)=>Math.abs(n-neutral[i])<=1));
console.log("PASS Camera Raw and photo contrast, monotone ramps, alpha, crop parity and highlight continuity");
