// 在线按原路径加载。file: 无法 fetch WASM 或导入相邻的 ES 模块时，按需加载构建好的本地副本。
var ToolAssets = (function(){
  "use strict";
  const embedded = document.getElementById("offline-data");
  const local = !!embedded || location.protocol === "file:";
  const files = embedded ? JSON.parse(embedded.textContent) : Object.create(null);
  const binary = new Map(), urls = new Map(), loading = new Map();
  function needs(path){return local && !files[path] && !binary.has(path);}
  function prepare(path){
    if (!needs(path)) return Promise.resolve();
    if (loading.has(path)) return loading.get(path);
    const task = new Promise((resolve,reject)=>{
      const script = document.createElement("script");
      script.src = "assets/offline/" + path.split("/").pop() + ".js";
      script.onload = ()=>files[path] ? resolve() : reject(new Error("本地模块内容不完整，请重新构建工具箱。"));
      script.onerror = ()=>reject(new Error("找不到本地模块，请使用完整的工具箱目录或中文版离线页。"));
      document.head.appendChild(script);
    });
    loading.set(path,task);
    task.catch(()=>loading.delete(path));
    return task;
  }
  function bytes(path){
    if (binary.has(path)) return binary.get(path);
    if (!files[path]) return undefined;
    const raw = atob(files[path]), data = new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++) data[i]=raw.charCodeAt(i);
    binary.set(path,data);
    delete files[path];
    return data;
  }
  function source(path,type){
    if (urls.has(path)) return urls.get(path);
    const data = bytes(path);
    if (!data) return path;
    const url = URL.createObjectURL(new Blob([data],{type:type || "text/javascript"}));
    urls.set(path,url);
    return url;
  }
  return {local,needs,prepare,source,bytes,register(path,value){files[path]=value;}};
})();
