// Build from the original release files. No GitHub requests or QR service at runtime.
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {createRequire} from "node:module";
import {route} from "./registry.mjs";

const root=new URL("../",import.meta.url);
const repo="https://github.com/Porgont/VeilLink";
const tag="v0.2.1";
const base="veillink/downloads/"+tag;

function linkCode(path){
  const makeQR=createRequire(import.meta.url)("../assets/vendor/qrcode.js");
  const qr=makeQR(0,"M");
  const host=readFileSync(new URL("CNAME",root),"utf8").trim();
  qr.addData("https://"+host+"/"+path,"Byte");
  qr.make();
  const n=qr.getModuleCount(),size=n+8;
  // Keep a four-module white margin, including in dark mode.
  let d="";
  for(let y=0;y<n;y++){
    for(let x=0;x<n;){
      if(!qr.isDark(y,x)){x++;continue;}
      const start=x;
      while(x<n&&qr.isDark(y,x))x++;
      d+="M"+(start+4)+" "+(y+4)+"h"+(x-start)+"v1H"+(start+4)+"Z";
    }
  }
  return '<svg viewBox="0 0 '+size+' '+size+'" width="'+(size*3)+'" height="'+(size*3)+'" shape-rendering="crispEdges" aria-hidden="true"><path fill="#fff" d="M0 0h'+size+'v'+size+'H0Z"/><path fill="#102448" d="'+d+'"/></svg>';
}

export function veilPage(form){
  const sums=readFileSync(new URL(base+"/SHA256SUMS.txt",root),"utf8").trim().split(/\r?\n/);
  const values={REPO:repo,TAG:tag,BASE:base,QR:linkCode(route("veillink")+"#android"),IOS_QR:linkCode("veillink/web/")};
  for(const line of sums){
    const match=/^([a-f\d]{64})\s+(VeilLink-([\d.]+)-(Windows-x64\.zip|Android\.apk))$/.exec(line);
    if(!match)throw Error("Invalid VeilLink checksum entry");
    const [,sha,file,version,platform]=match;
    const key=platform.startsWith("Windows")?"WIN":"APK";
    const bytes=readFileSync(new URL(base+"/"+file,root));
    if(createHash("sha256").update(bytes).digest("hex")!==sha)throw Error("VeilLink checksum mismatch: "+file);
    values[key+"_FILE"]=file;
    values[key+"_VERSION"]="v"+version;
    values[key+"_SIZE"]=bytes.length<1048576?Math.round(bytes.length/1024)+" KiB":(bytes.length/1048576).toFixed(1)+" MiB";
  }
  return form.replace(/__([A-Z_]+)__/g,(placeholder,key)=>values[key]??placeholder);
}
