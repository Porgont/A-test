import {readFileSync} from "node:fs";
import assert from "node:assert/strict";

const code=["ps-lens-data","ps-camera-core","ps-studio-engine"].map(name=>
  readFileSync(new URL("../src/utility/"+name+".js",import.meta.url),"utf8")).join("\n");
const {recipe,studio,camera,lens}=new Function(code+
  "\nreturn {recipe:psStudioRecipe,studio:psStudioProcess,camera:psPhotoProcess,lens:PS_LENS_DATA.find(l=>l.shade)}")();
const w=90,h=60,cw=30,src=new Uint8ClampedArray(w*h*4).fill(160);
for(let i=3;i<src.length;i+=4)src[i]=255;
const left={x:0,y:0,w:cw,h},part=src.slice(0,cw*h*4);
const crop=[0,0,1/3,1];
for(const vignette of [-100,60]){
  const full=camera(src,w,h,{vignette}),cropped=camera(part,cw,h,{vignette});
  assert.deepEqual(studio(src,w,h,recipe({vignette})),full);
  // The same left-hand strip expressed in each oriented coordinate system.
  for(let rotate=0;rotate<4;rotate++)for(const mirror of [true,false]){
    const right=(rotate===2)!==mirror;
    const area=rotate%2?[0,rotate===3?2/3:0,1,1/3]:[right?2/3:0,0,1/3,1];
    const p=recipe({crop:area,rotate,mirror,vignette});
    assert.deepEqual(studio(src,w,h,p,left),cropped,"crop center changed with orientation");
    assert.deepEqual(recipe(p,{},true),p);
    const tile={x:1,y:14,w:22,h:7};
    assert.deepEqual(studio(src,w,h,p,tile),camera(part,cw,h,{vignette},tile));
  }
  const legacy=recipe({crop,vignette},{},true);
  assert.deepEqual(studio(src,w,h,legacy),full,"old library appearance changed");
  assert.deepEqual(recipe(legacy),legacy);
}
const optics={enabled:true,lens:lens.model,aperture:lens.shade[0][1],focal:lens.shade[0][0]};
assert.deepEqual(studio(src,w,h,recipe({...optics,crop})),studio(src,w,h,recipe(optics)));
assert.deepEqual(studio(src,w,h,recipe({crop})),src);
console.log("PASS cropped effects across all orientations, strip rendering, legacy recipes and lens shading");
