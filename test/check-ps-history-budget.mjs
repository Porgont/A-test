// Exercise the actual history estimator at its boundary with tiny typed arrays.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const src=await readFile(new URL("../src/utility/ps-tool.js",import.meta.url),"utf8");
const a=src.indexOf("function historyDropCount("),b=src.indexOf("function pushHistory(",a);
assert.ok(a>=0&&b>a);
const drop=new Function("MAX_HIST",src.slice(a,b)+"\nreturn historyDropCount")(10);
const canvas={width:16384,height:12287}; // 768 MiB less 64 KiB, no actual pixel allocation.
const high={data:new Uint16Array(16384),preview:new Uint8ClampedArray(16384)};
const bytes=new Uint8Array(8192),mask16={data:new Uint16Array(4096)};
const source={data:high.data.subarray(100),bytes};
const frame=()=>({docMode:{source},layers:[{canvas,_psdRaw:{high,mask16}}]});
const frames=Array.from({length:9},frame);
assert.equal(drop(frames),0,"shared surfaces, metadata and buffer views count once");
const one={width:1,height:1};
frames[2].layers[0].smart={filters:[{scope:{mask:one}}]};
assert.equal(drop(frames),3,"one additional filter mask exceeds the shared byte budget");
frames[2]=frame();
frames[4].layers[0]._psdRaw.mask16={data:new Uint16Array(1)};
assert.equal(drop(frames),5,"a private 16-bit mask consumes additional bytes");
frames[4]=frame();
assert.equal(drop([...frames,frame(),frame(),frame()]),1,"respect the configured step limit plus the base");
const large=frames.map(()=>({layers:[{canvas:{...canvas}}]}));
assert.equal(drop(large),large.length-3,"preserve the existing three-frame minimum for large documents");
console.log("PASS history accounting for surfaces, 16-bit data, views, filter masks and step limits");
