// Additional workspace panes use the same text runs, caret and document
// history as the Character controls in Properties. No duplicate element IDs.
function createPsTypePanels(api){
  const panes=new Map(),storageKey="pugua.ps.type-presets.v1";
  const el=(tag,cls="",text="")=>{
    const n=document.createElement(tag);n.className=cls;if(text)n.textContent=text;return n;
  };
  const button=(label,tip=label,cls="")=>{
    const b=el("button",cls,label);b.type="button";b.title=tip;b.setAttribute("aria-label",tip);return b;
  };
  function control(n,label){
    n.title=label;n.setAttribute("aria-label",label);return n;
  }
  function action(slot,id,label,tip=label,cls=""){
    const b=button(label,tip,cls);b.dataset.tpAct=id;slot.append(b);return b;
  }
  const valueRules={
    font:x=>typeof x==="string"&&x.length>0&&x.length<256,
    weight:x=>typeof x==="string"&&/^[1-9]\d{1,2}$/.test(x),
    color:x=>typeof x==="string"&&/^#[0-9a-f]{6}$/i.test(x),
    size:[1,4000],leading:[50,400],tracking:[-1000,4000],baseline:[-100,100],
    caps:x=>["","all","small"].includes(x),script:x=>["","super","sub"].includes(x),
    align:x=>["left","center","right","justify","justifyCenter","justifyRight","justifyAll"].includes(x),
    italic:Boolean,underline:Boolean,strike:Boolean,verticalLatinRotate:Boolean
  };
  const charKeys=Object.keys(valueRules).filter(k=>!["align","leading","verticalLatinRotate"].includes(k));
  function sanitize(patch,allowed=Object.keys(valueRules)){
    const out={};
    for(const k of allowed){
      const v=patch?.[k],rule=valueRules[k];
      if(rule===Boolean?typeof v==="boolean":Array.isArray(rule)?Number.isFinite(v)&&v>=rule[0]&&v<=rule[1]:rule(v))out[k]=v;
    }
    return out;
  }
  const presets={
    charStyles:[
      {name:"常规",patch:{weight:"400",italic:false,underline:false,strike:false,script:"",caps:"",tracking:0,baseline:0}},
      {name:"强调",patch:{weight:"700",italic:false}},
      {name:"图注",patch:{size:16,weight:"400",italic:true}}
    ],
    paraStyles:[
      {name:"正文",patch:{align:"left",leading:150}},
      {name:"居中标题",patch:{align:"center",leading:110}},
      {name:"两端对齐",patch:{align:"justify",leading:140}}
    ]
  };
  const saved={charStyles:[],paraStyles:[],recent:[]};
  try{
    const raw=JSON.parse(localStorage.getItem(storageKey)||"{}");
    for(const k of Object.keys(presets)){
      if(!Array.isArray(raw?.[k]))continue;
      for(const p of raw[k]){
        if(typeof p?.name!=="string"||!p.name.trim())continue;
        const patch=sanitize(p.patch,k==="charStyles"?charKeys:undefined);
        if(Object.keys(patch).length)saved[k].push({name:p.name.slice(0,64),patch});
      }
    }
    if(Array.isArray(raw?.recent))saved.recent=raw.recent.filter(x=>typeof x==="string"&&x.length&&x.length<=64).slice(0,32);
  }catch{}
  function store(){
    try{localStorage.setItem(storageKey,JSON.stringify(saved))}
    catch{api.toast("本次更改仅在当前标签页有效")}
  }
  function mount(k,pane){
    if(panes.has(k))return;
    const root=el("div","ps-tp");root.dataset.typePanel=k;
    const bar=el("div","ps-tp-bar"),status=el("span","ps-tp-status");
    bar.append(status);
    const edit=action(bar,"edit","编辑文字");
    const body=el("div","ps-tp-body");
    const entry={k,root,status,body,edit};panes.set(k,entry);
    root.append(bar,body);pane.append(root);
    // Keep the composition selection active when clicking a palette button.
    root.addEventListener("mousedown",e=>{if(e.target.closest("button")&&api.editing())e.preventDefault()});
    edit.onclick=()=>api.edit();
    if(k==="character"||k==="paragraph")mountFields(entry);
    else if(k==="glyphs")mountGlyphs(entry);
    else mountStyles(entry);
  }
  function refresh(k){
    const entry=panes.get(k);if(!entry)return;
    const model=api.read(),{edit,status,root}=entry;
    const text=model.active?model.label:!model.canNew?"没有可编辑的文字":"请选择文字图层";
    if(status.textContent!==text){status.textContent=text;status.title=text}
    const label=model.editing?"完成编辑":model.active?"编辑文字":"新建文字";
    if(edit.textContent!==label){edit.textContent=edit.title=label;edit.setAttribute("aria-label",label)}
    edit.disabled=!model.active&&!model.canNew;
    root.classList.toggle("is-empty",!model.active);
    entry.sync(model);
  }
  function field(grid,k,label,kind="number",bounds=valueRules[k]){
    const row=el("label","ps-tp-field"),n=control(el("input"),label);
    n.dataset.tpField=k;n.type=kind;
    if(kind==="number"){n.min=bounds[0];n.max=bounds[1];n.step="any"}
    row.append(el("span","",label),n);grid.append(row);
    if(k==="leading"||k==="tracking")api.spacing(n,k);
    return n;
  }
  function mountFields(entry){
    const {body,k}=entry,character=k==="character";
    const group=el("fieldset","ps-tp-fields"),grid=el("div","ps-tp-grid");
    body.append(group);
    let family,weight,toggles,lists,dir;
    if(character){
      family=control(el("select","ps-tp-family"),"字体");family.dataset.tpField="font";
      weight=control(el("select","ps-tp-weight"),"字重");weight.dataset.tpField="weight";
      const fonts=el("div","ps-tp-fonts");fonts.append(family,weight);
      group.append(fonts,grid);
      field(grid,"size","字号");field(grid,"leading","行距 %");
      field(grid,"tracking","字距 px");field(grid,"baseline","基线偏移");field(grid,"color","颜色","color");
      const preview=el("span","ps-tp-sample","Aa 字");grid.append(preview);
      toggles=el("div","ps-tp-toggles");
      for(const [key,text,label,choice] of [
        ["weight","B","粗体"],["italic","I","斜体"],["caps","TT","全部大写","all"],
        ["caps","Tᴛ","小型大写","small"],["script","Tⁱ","上标","super"],["script","T₁","下标","sub"],
        ["underline","U","下划线"],["strike","S","删除线"]
      ]){
        const b=button(text,label);b.dataset.tpToggle=key;
        if(choice)b.dataset.tpChoice=choice;toggles.append(b);
      }
      group.append(toggles);
      const syncFonts=({style:s,base})=>{
        const f=s.font||base;
        if(family.dataset.family!==f||!family.length){
          family.dataset.family=f;
          fillFamilies(family,f);
        }
        family.value=s.font||"";
        api.weights(weight,f,s.weight||"400");
        if(s.weight===undefined)weight.selectedIndex=-1;
        if(preview.dataset.type!==JSON.stringify([f,s.weight,s.italic])){
          preview.dataset.type=JSON.stringify([f,s.weight,s.italic]);
          preview.style.fontFamily=JSON.stringify(f)+", sans-serif";
          preview.style.fontWeight=s.weight||"400";preview.style.fontStyle=s.italic?"italic":"normal";
        }
      };
      family.addEventListener("pointerdown",()=>{const m=api.read();fillFamilies(family,m.style.font||m.base);family.value=m.style.font||""});
      entry.syncFonts=syncFonts;
    }else{
      const aligns=el("div","ps-tp-align");aligns.innerHTML=api.alignments();
      aligns.setAttribute("role","group");aligns.setAttribute("aria-label","段落对齐方式");
      group.append(aligns,grid);field(grid,"leading","行距 %");
      dir=control(el("select"),"文字方向");dir.dataset.tpField="direction";
      dir.add(new Option("横排","horizontal"));dir.add(new Option("直排","vertical"));grid.append(dir);
      field(grid,"w","文本框宽","number",[18,32768]);field(grid,"h","文本框高","number",[24,32768]);
      lists=el("div","ps-tp-lists");
      for(const [id,label] of [["bullet","• 项目符号"],["number","1. 编号"]]){
        const b=button(label);b.dataset.tpList=id;lists.append(b);
      }
      const vertical=button("旋转西文","竖排时旋转西文");vertical.dataset.tpToggle="verticalLatinRotate";lists.append(vertical);
      group.append(lists);
    }
    const inputs=[...group.querySelectorAll("input[data-tp-field]")];
    const flags=[...group.querySelectorAll("[data-tp-toggle],[data-para]")];
    entry.sync=model=>{
      group.disabled=!model.active;
      const {style:s}=model;
      if(character)entry.syncFonts(model);else dir.value=model.direction;
      for(const n of inputs){
        const key=n.dataset.tpField,frame=key==="w"||key==="h",v=frame?model[key]:s[key];
        n.disabled=frame&&model.lockPos;
        if(n===document.activeElement||n.classList.contains("ps-scrubbing"))continue;
        const str=key==="color"?v||"#000000":Number.isFinite(Number(v))?String(+Number(v).toFixed(3)):"";
        if(n.value!==str)n.value=str;
        n.placeholder=v===undefined?"混合":"";
      }
      for(const b of flags){
        const key=b.dataset.tpToggle||"align",v=s[key],choice=b.dataset.tpChoice||b.dataset.para;
        const on=choice?v===choice:key==="weight"?Number(v)>=700:v===true;
        b.setAttribute("aria-pressed",v===undefined?"mixed":String(on));
        if(key==="verticalLatinRotate")b.disabled=model.direction!=="vertical";
      }
    };
    group.addEventListener("click",e=>{
      const b=e.target.closest("button");if(!b||b.disabled||group.disabled)return;
      if(b.dataset.para)api.patch({align:b.dataset.para});
      if(b.dataset.tpList)api.list(b.dataset.tpList);
      const key=b.dataset.tpToggle;
      if(key){
        const choice=b.dataset.tpChoice,on=b.getAttribute("aria-pressed")==="true";
        api.patch({[key]:choice?(on?"":choice):key==="weight"?(on?"400":"700"):!on});
      }
    });
    group.addEventListener("keydown",e=>{
      if(e.key==="Enter"&&e.target.type==="number"){e.preventDefault();e.target.blur()}
    });
    group.addEventListener("focusout",e=>{
      if(e.target.dataset.tpField)requestAnimationFrame(()=>refresh(k));
    });
    function input(e,preview=false){
      const n=e.target,key=n.dataset.tpField;
      if(!key||group.disabled||!n.value||!n.checkValidity())return;
      const v=n.type==="number"?n.valueAsNumber:n.value;
      if(key==="color"&&!valueRules.color(v))return;
      if(key==="font")api.family(v);
      else if(["w","h","direction"].includes(key)){if(!preview)api.frame(key,v)}
      else api.patch({[key]:v},preview);
    }
    group.addEventListener("change",e=>input(e));
    group.addEventListener("input",e=>{if(e.target.classList.contains("ps-scrubbing"))input(e,true)});
  }
  function fillFamilies(select,current){
    const fonts=api.fonts(),source=fonts.map(f=>f.family);
    if(!source.includes(current))fonts.unshift({family:current});
    const key=JSON.stringify(fonts.map(f=>f.family));
    if(select.dataset.fonts===key)return;
    select.dataset.fonts=key;select.replaceChildren();
    const mixed=new Option("混合字体","");mixed.disabled=true;select.add(mixed);
    for(const f of fonts){
      const op=new Option(f.name||f.family,f.family);
      op.style.fontFamily=JSON.stringify(f.family)+", sans-serif";select.add(op);
    }
  }
  function mountStyles(entry){
    const {body,k}=entry,para=k==="paraStyles",kind=para?"段落样式":"字符样式";
    const list=el("div","ps-tp-styles"),footer=el("div","ps-tp-style-tools");
    const name=control(el("input"),"样式名称");name.type="text";name.placeholder="样式名称";name.maxLength=64;
    const save=action(footer,"save","新建","从当前文字新建样式","primary");
    footer.prepend(name);
    const tools=el("div","ps-tp-style-actions");
    const update=action(tools,"update","更新","按当前文字重新定义样式");
    const rename=action(tools,"rename","重命名");
    const del=action(tools,"remove","删除","删除样式");
    const include=el("input");include.type="checkbox";
    if(para){
      const wrap=el("label","ps-tp-include");wrap.append(include,"包含字符格式");body.append(wrap);
    }
    body.append(list,footer,tools);
    let selected=null;
    function readPatch(){
      const m=api.read();if(!m.active)return {};
      return sanitize(m.style,para?(include.checked?undefined:["align","leading","verticalLatinRotate"]):charKeys);
    }
    function rebuild(){
      const fragment=document.createDocumentFragment();
      for(const [source,custom] of [[presets[k],false],[saved[k],true]]){
        if(!source.length)continue;
        fragment.append(el("div","ps-tp-caption",custom?"我的样式":"预设"));
        for(const p of source){
          const row=button("",p.name,"ps-tp-style");
          row.dataset.tpStyle=p.name;row.styleValue=p;
          const swatch=el("span","ps-tp-swatch",para?"¶":"Aa"),s=p.patch;
          if(s.font)swatch.style.fontFamily=JSON.stringify(s.font)+",sans-serif";
          if(s.weight)swatch.style.fontWeight=s.weight;if(s.italic)swatch.style.fontStyle="italic";
          if(s.underline||s.strike)swatch.style.textDecoration=s.underline?"underline":"line-through";
          if(s.color)swatch.style.borderColor=s.color;
          const copy=el("span","ps-tp-copy"),title=el("b","",p.name);
          const parts=[s.font,s.size?s.size+" pt":"",s.align?({
            left:"左对齐",center:"居中对齐",right:"右对齐",justify:"两端对齐",
            justifyCenter:"末行居中",justifyRight:"末行右对齐",justifyAll:"全部撑满"
          })[s.align]:"",s.leading?s.leading+"%":"",s.italic?"斜体":"",s.weight?String(s.weight):""];
          copy.append(title,el("small","",parts.filter(Boolean).join(" · ")||kind));
          row.append(swatch,copy,el("span","ps-tp-match"));fragment.append(row);
          row.onclick=()=>{
            selected=p;name.value=custom?p.name:"";
            if(para)include.checked=charKeys.some(key=>Object.hasOwn(p.patch,key));
            if(api.read().active)api.patch({...p.patch});
            refresh(k);
          };
        }
      }
      list.replaceChildren(fragment);
    }
    function unique(initial,except){
      const list=[...presets[k],...saved[k]],base=initial.trim().slice(0,60)||kind;
      let candidate=base,i=2;
      while(list.some(p=>p!==except&&p.name===candidate))candidate=base+" "+i++;
      return candidate;
    }
    function persist(){
      store();name.value=selected?.name||"";
      rebuild();refresh(k);
    }
    save.onclick=()=>{
      const patch=readPatch();
      if(!Object.keys(patch).length){api.toast("请选择格式一致的文字");return}
      const next=name.value===selected?.name?"":name.value;
      selected={name:unique(next||kind+" "+(saved[k].length+1)),patch};
      saved[k].push(selected);persist();list.scrollTop=list.scrollHeight;
    };
    update.onclick=()=>{
      if(!saved[k].includes(selected))return;
      const patch=readPatch();
      if(!Object.keys(patch).length){api.toast("请选择格式一致的文字");return}
      selected.patch=patch;persist();
    };
    rename.onclick=()=>{
      if(!saved[k].includes(selected)||!name.value.trim())return;
      selected.name=unique(name.value,selected);persist();
    };
    del.onclick=()=>{
      const i=saved[k].indexOf(selected);if(i<0)return;
      saved[k].splice(i,1);selected=null;persist();
    };
    name.addEventListener("keydown",e=>{
      if(e.key==="Enter"&&!e.isComposing){e.preventDefault();(saved[k].includes(selected)?rename:save).click()}
    });
    rebuild();
    entry.sync=({active,style})=>{
      const custom=saved[k].includes(selected);
      save.disabled=!active;update.disabled=!active||!custom;del.disabled=rename.disabled=!custom;
      for(const b of list.querySelectorAll("button")){
        const p=b.styleValue;
        const matches=active&&Object.entries(p.patch).every(([key,v])=>style[key]===v);
        b.setAttribute("aria-pressed",String(selected===p));
        const indicator=matches?"✓":selected===p&&active?"+":"";
        if(b.lastChild.textContent!==indicator)b.lastChild.textContent=indicator;
      }
    };
  }
  const blocks=[
    ["common","常用符号","©®™℠°℃℉№‰※§¶•·…†‡‧※★☆♥♡✓✔✗✘☀☁☂☃☎✉✦✧☯♠♣♦♩♪♫♬♭♮♯♀♂⌘⌥↩⇧⌫⏎␣⌨∞±×÷≈≠≤≥√∑∫π←↑→↓↔↗↘↙↖"],
    ["recent","最近使用"],["text","当前文字"],["latin","拉丁字母与数字",[33,126]],
    ["punctuation","中文标点","，。！？、；：“”‘’《》〈〉（）【】〔〕〖〗『』「」﹏—…・～￥　〃〇々〄〆〚〛〝〞"],
    ["math","数学运算符",[0x2200,0x22ff]],["arrows","箭头",[0x2190,0x21ff]],["shapes","几何图形",[0x25a0,0x25ff]],
    ["money","货币符号","$¢£¤¥€₽₹₩₫₿₪฿₴₱₦₭₮₡₲₵₸₺₼₾"],
    ["greek","希腊字母",[0x391,0x3ce]],["cyrillic","西里尔字母",[0x400,0x45f]],
    ["kana","平假名与片假名",[0x3041,0x30ff]],["han","中日韩统一表意文字",[0x4e00,0x9fff]],
    ["emoji","表情符号",[0x1f600,0x1f64f]]
  ];
  const codeLabel=ch=>Array.from(ch,c=>"U+"+c.codePointAt(0).toString(16).toUpperCase().padStart(4,"0")).join(" ");
  const graphemes=typeof Intl.Segmenter==="function"?new Intl.Segmenter(undefined,{granularity:"grapheme"}):null;
  function symbols(text){
    const out=new Set();
    for(const token of graphemes?graphemes.segment(text):text){
      const ch=graphemes?token.segment:token;
      if(ch&&!/[\x00-\x1f\x7f]/.test(ch)&&ch.length<=64)out.add(ch);
      if(out.size>=256)break;
    }
    return [...out];
  }
  function mountGlyphs(entry){
    const {body}=entry,top=el("div","ps-tp-glyph-top");
    const group=control(el("select"),"字符集"),search=control(el("input"),"输入字符或 Unicode 编码");
    for(const [id,label] of blocks)group.add(new Option(label,id));
    search.type="search";search.placeholder="字符或 U+2605";search.maxLength=128;
    top.append(group,search);
    const detail=el("div","ps-tp-glyph-detail"),preview=el("span","ps-tp-current");
    const copy=el("span","ps-tp-copy"),font=el("b"),code=el("small");
    copy.append(font,code);detail.append(preview,copy);
    const add=action(detail,"insert","插入","在光标处插入字形","primary");
    const grid=el("div","ps-tp-glyphs"),nav=el("div","ps-tp-glyph-nav");
    const prev=action(nav,"prev","‹","上一页"),page=el("span");nav.append(page);
    const next=action(nav,"next","›","下一页");
    const zoom=control(el("input"),"字形预览大小");zoom.type="range";zoom.min=16;zoom.max=48;zoom.value=24;
    zoom.oninput=()=>body.style.setProperty("--tp-glyph-size",zoom.value+"px");
    nav.append(zoom);body.append(top,detail,grid,nav);
    let index=0,current="",signature="";
    const perPage=112;
    function pick(ch){
      current=ch;preview.textContent=ch;code.textContent=ch?codeLabel(ch):"";
      add.disabled=!ch||grid.classList.contains("is-disabled");
      for(const b of grid.querySelectorAll("[aria-pressed=true]"))b.setAttribute("aria-pressed","false");
      const target=[...grid.children].find(n=>n.dataset.tpGlyph===ch);
      if(target)target.setAttribute("aria-pressed","true");
    }
    function insert(ch){
      if(!ch||grid.classList.contains("is-disabled"))return;
      pick(ch);
      if(api.insert(ch)){
        saved.recent=[ch,...saved.recent.filter(c=>c!==ch)].slice(0,32);store();
        if(group.value==="recent")refresh(entry.k);
      }
    }
    function update(model){
      const {style:s}=model,f=s.font||model.base;
      if(font.textContent!==f){font.textContent=f;font.title=f}
      for(const n of [grid,preview]){
        n.style.fontFamily=JSON.stringify(f)+",sans-serif";
        n.style.fontWeight=s.weight||"400";n.style.fontStyle=s.italic?"italic":"normal";
      }
      const disabled=!model.active;
      grid.classList.toggle("is-disabled",disabled);add.disabled=disabled||!current;
      const query=search.value.trim(),id=group.value;
      const source=id==="text"?model.text.slice(0,2048):id==="recent"?saved.recent.join(" "):"";
      const key=JSON.stringify([query,id,source,index,disabled]);
      if(signature===key)return;signature=key;
      const range=blocks.find(b=>b[0]===id)?.[2];
      let chars=[],total=0;
      if(query){
        const hex=/^(?:U\+|0x)([0-9a-f]{1,6})$/i.exec(query);
        if(hex){
          const cp=parseInt(hex[1],16);
          if(cp>=32&&cp<=0x10ffff&&(cp<0xd800||cp>0xdfff))chars=[String.fromCodePoint(cp)];
        }else chars=symbols(query);
      }else if(id==="recent")chars=saved.recent;
      else if(id==="text")chars=symbols(source);
      else if(Array.isArray(range)){
        total=range[1]-range[0]+1;
        for(let i=index*perPage;i<Math.min(total,(index+1)*perPage);i++)chars.push(String.fromCodePoint(range[0]+i));
      }else chars=symbols(range);
      const pages=Math.max(1,Math.ceil((total||chars.length)/perPage));
      if(index>=pages){index=pages-1;signature="";update(model);return}
      if(!total)chars=chars.slice(index*perPage,(index+1)*perPage);
      page.textContent=(index+1)+" / "+pages;prev.disabled=!index;next.disabled=index+1===pages;
      const items=document.createDocumentFragment();
      for(const ch of chars){
        const b=button(ch,codeLabel(ch));b.dataset.tpGlyph=ch;b.disabled=disabled;
        b.setAttribute("aria-pressed","false");items.append(b);
      }
      if(!chars.length)items.append(el("span","ps-tp-empty",id==="recent"&&!query?"暂无最近使用的字形":"没有匹配的字形"));
      grid.replaceChildren(items);grid.scrollTop=0;
      pick(chars.includes(current)?current:chars[0]||"");
    }
    group.onchange=()=>{index=0;search.value="";update(api.read())};
    search.oninput=()=>{index=0;update(api.read())};
    search.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();insert(current)}};
    prev.onclick=()=>{index--;update(api.read())};next.onclick=()=>{index++;update(api.read())};
    add.onclick=()=>insert(current);
    grid.addEventListener("focusin",e=>{if(e.target.dataset.tpGlyph)pick(e.target.dataset.tpGlyph)});
    grid.addEventListener("click",e=>{if(e.detail<2)insert(e.target.dataset.tpGlyph)});
    entry.sync=update;
  }
  return {mount,refresh};
}
