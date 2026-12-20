// Bound pairs are shared by the type inspector, the effects dialog and batch edits.
// Their parent owns the change, so a draft never writes to the live inspector.
import {esc,cardFonts} from './core.mjs';
import {icon} from './icons.mjs';
import {letteringState} from './stylemodel.mjs';

export const numeric=(key,label,value,min,max,unit=' px',step=1)=>`<label class="fx-range">
  <span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${value}" data-field="${key}" aria-label="${label}" style="--fill:${(value-min)*100/(max-min)}%">
  <input type="number" min="${min}" max="${max}" step="${step}" value="${value}" data-field="${key}" aria-label="${label}数值"><small>${unit}</small></label>`;
export const colorBox=(key,label,value)=>`<label class="fx-color"><span>${label}</span><input type="color" value="${value}" data-field="${key}" aria-label="${label}">
  <input type="text" spellcheck="false" maxlength="7" value="${value.toUpperCase()}" aria-label="${label}色值" data-hex-value="${key}"></label>`;
const weights={0:'默认',400:'常规',500:'中等',600:'半粗',700:'粗体',750:'较粗',900:'特粗'};
export const typeToggles={bold:'加粗',italic:'斜体',underline:'下划线',strike:'中划线',overline:'上划线'};
function typeButtons(ctx,owner){
  const active=letteringState(ctx.look,ctx.type),glyphs={bold:'B',italic:'I',underline:'U',strike:'S',overline:'O'};
  const items=Object.entries(typeToggles).map(([name,label])=>{
    const bold=name==='bold',caption=owner==='v',card=owner==='card';
    const path=bold&&caption?'v.bold':(card?'card.':'s.')+name;
    const field=path==='s.bold'?'data-toggle-weight':`data-field="${path}"`;
    if(bold&&card)label='正文加粗';
    return `<label title="${label}" data-letter="${name}"><input type="checkbox" aria-label="${label}" ${field} ${active[name]?'checked':''}><span aria-hidden="true">${glyphs[name]}</span></label>`;
  });
  return `<div class="type-buttons">${items.join('')}</div>`;
}
const fonts=Object.fromEntries(Object.entries(cardFonts).map(([id,[label]])=>[id,label]));
export function fieldUI(ctx){
  const read=path=>{const [group,key]=path.split('.');return ctx[group][key]};
  function select(path,label,values,defaultValue){
    const value=String(read(path)??defaultValue);
    const items=Object.entries(values).map(([id,text])=>`<option value="${id}" ${id===value?'selected':''}>${text}</option>`);
    return `<label class="ws-select"><span>${label}</span><div class="select-box"><select data-field="${path}" aria-label="${label}">${items.join('')}</select>${icon('v',15)}</div></label>`;
  }
  const check=(path,label)=>`<label class="layer-check"><input type="checkbox" data-field="${path}" ${read(path)?'checked':''}>${label}</label>`;
  function range(path,label,min,max,unit=' px',fallback=min,step=1){
    const n=read(path);
    return numeric(path,label,Number.isFinite(n)&&n>=min?n:fallback,min,max,unit,step);
  }
  function color(path,label,fallback,reset=false){
    const value=read(path)||fallback||'#183660';
    const field=colorBox(path,label,value);
    return !reset?field:`<div class="fx-swatch">${field}<button type="button" class="btn tool" data-auto-color="${path}" title="恢复${label}默认" aria-label="恢复${label}默认">${icon('undo',14)}</button></div>`;
  }
  function font(owner,weightLabel='字重'){
    const s=ctx[owner],choices={...weights};
    if(owner==='card')delete choices[0];
    return `<div class="${owner==='v'?'ws-caption-font':'ws-pair'}">${select(owner+'.font','字体',fonts,'system')}${owner==='v'?'':select(owner+'.weight',weightLabel,choices,0)}</div>
      ${s.font==='local'?`<label class="ws-input"><span>本地字体名</span><input type="text" maxlength="60" data-field="${owner}.fontName" value="${esc(s.fontName||'')}" placeholder="例如 Microsoft YaHei"></label>`:''}${typeButtons(ctx,owner)}`;
  }
  return {check,select,range,color,font};
}
export function fieldChange(e){
  const el=e.target,key='toggleWeight'in el.dataset?'s.weight':el.dataset.field||el.dataset.hexValue,finish=e.type==='change';
  if(!key||e.isComposing)return;
  let value=el.value;
  if(el.type==='range'||el.type==='number'){
    const row=el.closest('.fx-range'),range=row.querySelector('[type=range]'),box=row.querySelector('[type=number]');
    if(el===box){
      if(!value&&!finish||!el.validity.valid&&!finish)return;
      if(value)range.value=value;
    }
    value=+range.value;
    if(finish||el!==box)box.value=range.value;
    range.style.setProperty('--fill',(value-range.min)*100/(range.max-range.min)+'%');
  }else if(el.type==='color'||el.dataset.hexValue){
    const row=el.closest('.fx-color'),picker=row.querySelector('[type=color]'),hex=row.querySelector('[data-hex-value]');
    if(el===hex){
      const raw=value.trim().replace(/^#/,'');
      if(/^[\da-f]{6}$/i.test(raw))picker.value='#'+raw;
      else if(finish&&/^[\da-f]{3}$/i.test(raw))picker.value='#'+raw.replace(/./g,'$&$&');
      else{if(finish)hex.value=picker.value.toUpperCase();return}
    }
    value=picker.value;
    if(finish||el===picker)hex.value=value.toUpperCase();
  }else if(el.type==='checkbox'){
    if(!finish)return;
    value=key==='s.weight'?(el.checked?700:400):el.checked;
  }else if(el.tagName==='SELECT'){
    if(!finish)return;
    if(key.endsWith('.weight'))value=+value;
  }
  return {key,value};
}
export function updateField(ctx,path,value){
  const [group,field]=path.split('.');
  if(!['s','v','card','ly','face','fx'].includes(group)||!ctx[group]||!field||field==='__proto__')return;
  if(value===undefined)delete ctx[group][field];
  else ctx[group][field]=value;
}
