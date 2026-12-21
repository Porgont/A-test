// Translate UI strings only. User input, files, media, formulas and live output
// keep their original data. The overlay renders its own labels from the scene.
(function(){
  'use strict';
  if(typeof window==='undefined'||!window.MutationObserver||!window.document?.createTreeWalker)return;
  const root=document.documentElement, key='conium.language.v1', strings=globalThis.caEnglish||{}, rules=globalThis.caPhrases||[];
  const stored=new WeakMap(), fields=['aria-label','aria-description','title','placeholder','alt'];
  const skip='script,style,textarea,pre,noscript,code,[contenteditable=true],[translate=no],.live-stage,.lang-toggle,.song-info,.song-result,.file-name,.filepath,.equation-raw';
  const han=/[\u3400-\u9fff]/;
  let en=false,preference;
  try{preference=localStorage.getItem(key)}catch{}
  function translate(raw){
    if(!raw||!han.test(raw)||raw.length>3000)return raw;
    const word=raw.trim().replace(/\s+/g,' ');
    if(strings[word])return raw.replace(raw.trim(),()=>strings[word]);
    if(/^共 \d+ 条$/.test(word))return word.match(/\d+/)[0]+' releases';
    if(word.includes('更新于 '))return raw.replace('更新于','Updated');
    for(const run of rules){
      const result=run(word,translate,strings);
      if(result&&result!==word)return raw.replace(raw.trim(),()=>result);
    }
    return raw;
  }
  function edit(node,prop,value){
    const last=stored.get(node)?.[prop];
    if(!value||en&&last?.result===value)return;
    const result=en?(prop==='text'&&node.parentElement?.dataset.en||translate(value)):last?.result===value?last.value:value;
    if(result===value)return;
    if(en){
      if(!stored.has(node))stored.set(node,{});
      stored.get(node)[prop]={value,result};
    }else delete stored.get(node)[prop];
    if(prop==='text'){
      const option=node.parentElement;
      // Implicit option values must continue to submit the original data.
      if(option?.tagName==='OPTION'&&!option.hasAttribute('value'))option.value=option.value;
      node.data=result;
    }else node.setAttribute(prop,result);
  }
  function visit(n){
    if(n.nodeType===3){
      if((!en||han.test(n.data))&&!n.parentElement?.closest(skip))edit(n,'text',n.data);
      return;
    }
    if(n.nodeType!==1||n.closest(skip))return;
    for(const f of fields)if(n.hasAttribute(f))edit(n,f,n.getAttribute(f));
  }
  function scan(node){
    if(!node.isConnected)return;
    visit(node);
    if(node.nodeType!==1||node.closest(skip))return;
    const walk=document.createTreeWalker(node,5,{acceptNode(n){
      if(n.nodeType===3)return !en||han.test(n.data)?1:2;
      return n.matches(skip)?2:1;
    }});
    for(let n;n=walk.nextNode();)visit(n);
  }
  function buttons(){
    for(const b of document.querySelectorAll('.lang-toggle')){
      const text=en?'中':'EN', label=en?'切换至中文':'Switch to English';
      if(b.textContent!==text)b.textContent=text;
      b.title=label;b.setAttribute('aria-label',label);b.lang=en?'zh-CN':'en';
    }
  }
  const observer=new MutationObserver(records=>{
    let newSwitch=false;
    for(const r of records){
      if(r.target?.closest?.('.live-stage'))continue;
      if(r.type==='childList'){
        for(const n of r.addedNodes){
          if(n.nodeType===1&&(n.matches('.lang-toggle')||n.querySelector('.lang-toggle')))newSwitch=true;
          if(en)scan(n);
        }
      }else if(en)visit(r.target);
    }
    if(newSwitch)buttons();
  });
  function set(locale,save=true){
    const code=locale==='en'?'en':'zh';
    if(save){preference=code;try{localStorage.setItem(key,code)}catch{}}
    observer.disconnect();
    const changed=en!==(code==='en');
    en=code==='en';root.lang=en?'en':'zh-CN';
    if(en||changed)scan(root);
    buttons();
    if(en)observer.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:fields});
    if(changed)document.dispatchEvent(new CustomEvent('ca-language',{detail:code}));
  }
  globalThis.CALanguage={set,translate,buttons,get current(){return en?'en':'zh'},get preferred(){return preference}};
  document.addEventListener('click',e=>{
    if(e.target.closest?.('.lang-toggle'))set(en?'zh':'en');
  });
  window.addEventListener('storage',e=>{if(e.key===key){preference=e.newValue;set(e.newValue,false)}});
  set(preference,false);
})();
