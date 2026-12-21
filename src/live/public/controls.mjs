import {icon} from './icons.mjs';
import {esc} from './core.mjs';
export const btn=(act,ic,label='',cls='',title=label,attrs='')=>`<button type="button" class="btn ${cls}" data-act="${act}" title="${esc(title)}" aria-label="${esc(title)}" ${attrs}>${ic?icon(ic):''}${label?'<span>'+esc(label)+'</span>':''}</button>`;
export const tool=(act,ic,title,attrs='')=>btn(act,ic,'','tool',title,attrs);
export const chevron=()=>icon('v',16);
export const value=(key,v)=>`data-key="${key}" data-val="${esc(v)}"`;
export const label=(s,aside='')=>`<div class="field-label"><span>${s}</span>${aside}</div>`;
export const tip=(s,iconName='info')=>`<p class="tip">${icon(iconName,16)}<span>${s}</span></p>`;
export const line='<hr>';
export const input=(key,v,placeholder='',type='text',extra='')=>`<input id="${key}" type="${type}" value="${esc(v)}" placeholder="${esc(placeholder)}" autocomplete="off" ${extra}>`;
export const field=(key,labelText,v,placeholder='',type='text',extra='')=>`<label class="field">${label(labelText)}${input(key,v,placeholder,type,extra)}</label>`;
export function textInput(key,l,c,n=80){
  return `<label class="field">${label(l)}<div class="text-wrap">${input(key,c[key],l,'text',`data-setting="${key}" maxlength="${n}"`)}${icon(key==='streamer'?'person':'pen',16)}</div></label>`;
}
export const number=(key,txt,c,min,max)=>`<label class="field">${label(txt)}${input(key,c[key],'','number',`data-setting="${key}" min="${min}" max="${max}" step="1"`)}</label>`;
export const select=(key,txt,options,cur,extra='')=>`<label class="field">${label(txt,extra)}<div class="select-box"><select id="${key}" data-setting="${key}">${options.map(k=>{
  const [id,name]=Array.isArray(k)?k:[k,k==='custom'?'自定义':k];
  return `<option value="${esc(id)}" ${String(id)===String(cur)?'selected':''}>${esc(name)}</option>`;
}).join('')}</select>${chevron()}</div></label>`;
export const toggle=(key,txt,c)=>`<label class="toggle-line"><span>${txt}</span><span class="switch"><input type="checkbox" role="switch" data-setting="${key}" ${c[key]?'checked':''}><i></i></span></label>`;
export const range=(key,txt,c,min,max,unit='',step=1)=>`<label class="range field">
   ${label(txt,`<output id="${key}-val">${c[key]}${unit}</output>`)}
   <input type="range" data-unit="${unit}" data-setting="${key}" min="${min}" max="${max}" step="${step}" value="${c[key]}" style="--fill:${(c[key]-min)*100/(max-min)}%">
 </label>`;
export const row=(...cols)=>`<div class="pair">${cols.join('')}</div>`;
export function segments(key,items,cur,action=false,cls=''){
  return `<div class="segments ${cls}">${items.map(([val,name,ic])=>`<button type="button" ${action?`data-act="${key}" data-tab="${val}"`:value(key,val)} aria-pressed="${cur===val}">${ic?icon(ic,17):''}<span>${name}</span></button>`).join('')}</div>`;
}
export function group(title,content,extra=''){
  return `<section class="group"><div class="group-title"><h3>${title}</h3>${extra}</div>${content}</section>`;
}
