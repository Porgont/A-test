import {esc,cardLooks,cardFonts,cleanCard,eventNames,widgetBlur} from './core.mjs';
import {icon} from './icons.mjs';
import {trialEvent,createEventCard,cardPalette} from './stream.mjs';

const lookNames={frost:'冰蓝玻璃',midnight:'午夜',clean:'素白',bare:'无底板'};
const sectionNames={surface:'底板',words:'文字',detail:'图标与信息'};
const button=(attr,label,active)=>`<button type="button" ${attr} aria-pressed="${!!active}">${label}</button>`;
const strip=(keys,selected,attr,cls='')=>`<div class="segments ${cls}">${Object.entries(keys).map(([k,label])=>button(`data-${attr}="${k}"`,label,selected===k)).join('')}</div>`;

// Keep the working copy private until Apply. The preview uses the overlay's
// actual renderer, independent of the live message queue and notification sounds.
export function cardStudio(c,kind,rank,dialog,commit){
  const message=kind==='message';
  const types=message?{message:'弹幕卡片'}:eventNames;
  const styles=structuredClone(message?{message:c.cardStyle}:c.alertStyles);
  if(message)c={...c,widgetFX:{...c.widgetFX,alerts:c.widgetFX?.cards}};
  const fx=c.widgetFX?.alerts;
  const preview={...c,alertStyles:styles};
  let section='surface',night=c.skin==='night';
  dialog(message?'弹幕卡片 · 卡片外观':'互动提醒 · 卡片外观','<div id="cardEditor"></div>','card-dialog');
  const root=document.getElementById('cardEditor');
  const find=selector=>root.querySelector(selector);
  const current=()=>styles[kind];
  const toggle=(prop,label)=>`<label class="toggle-line"><span>${label}</span><span class="switch"><input type="checkbox" role="switch" data-style="${prop}" ${current()[prop]?'checked':''}><i></i></span></label>`;
  function color(prop,label){
    const palette=cardPalette(preview,kind,rank),stored=current()[prop];
    const value=stored||palette[prop]||palette.tint;
    const hex=/^#[0-9a-f]{6}$/i.test(value)?value:palette.tint;
    return `<div class="ev-color"><span>${label}</span><div>
      <input aria-label="${label}" type="color" data-style="${prop}" value="${hex}">
      <input type="text" aria-label="${label}色值" maxlength="7" spellcheck="false" data-hex="${prop}" value="${hex.toUpperCase()}">
      <button type="button" class="btn tool" data-auto="${prop}" title="恢复${label}默认值" aria-label="恢复${label}默认值">${icon('undo',15)}</button>
    </div></div>`;
  }
  function slider(prop,label,min,max){
    const n=prop==='blur'&&current().blur===-1?widgetBlur(c,'alerts'):current()[prop];
    return `<label class="layer-slide"><span>${label}</span>
      <input aria-label="${label}" type="range" min="${min}" max="${max}" value="${n}" data-style="${prop}" style="--fill:${(n-min)*100/(max-min)}%">
      <output>${n}${prop==='alpha'?'%':' px'}</output></label>`;
  }
  function select(prop,label,options){
    return `<label class="field"><span>${label}</span><div class="select-box"><select data-style="${prop}">${options.map(([k,v])=>`<option value="${k}" ${current()[prop]===k?'selected':''}>${v}</option>`).join('')}</select>${icon('v',16)}</div></label>`;
  }
  function fields(){
    const s=current();
    if(section==='surface')return `<div class="ev-pair">${color('fill','底板颜色')}${color(kind==='guard'?'rank'+rank:'tint',kind==='guard'?['','总督','提督','舰长'][rank]+'强调色':'强调色')}</div>
      ${slider('alpha','不透明度',0,100)}${slider('blur','高斯模糊',0,80)}
      <button type="button" class="btn linklike ev-inherit" data-auto="blur" ${s.blur===-1?'disabled':''}>${icon('undo',14)}${s.blur===-1?'跟随组件':'改为跟随组件'}（${widgetBlur(c,'alerts')} px）</button>
      ${slider('radius','圆角',0,50)}${slider('border','边框宽度',0,6)}${slider('shadow','卡片阴影',0,48)}
      <div class="ev-pair">${color('edge','边框颜色')}${color('shadowInk','阴影颜色')}</div>
      <div class="ev-pair">${toggle('washed','渐变底色')}${toggle('ornament','装饰圆环')}</div>`;
    if(section==='words')return `<div class="ev-pair">${select('font','字体',Object.entries(cardFonts).map(([k,v])=>[k,v[0]]))}${select('weight','昵称字重',[[400,'常规'],[500,'中等'],[600,'半粗'],[700,'粗体'],[750,'加粗'],[900,'特粗']])}</div>
      ${s.font==='local'?`<label class="field">字体名称<input data-style="fontName" maxlength="60" type="text" value="${esc(s.fontName)}" placeholder="例如 Microsoft YaHei"></label><p class="note">使用直播电脑已安装的字体，找不到时使用系统字体。</p>`:''}
      <div class="ev-pair">${color('nameInk','昵称颜色')}${color('textInk','正文颜色')}</div>
      ${slider('nameSize','昵称字号',18,32)}${slider('textSize','正文字号',16,29)}
      ${['sc','gift'].includes(kind)?slider('valueSize',kind==='gift'?'数量字号':'金额字号',18,42):''}
      <div class="ev-pair">${['sc','gift'].includes(kind)?color('valueInk',kind==='gift'?'数量颜色':'金额颜色'):color('shadowInk','阴影颜色')}${color('outlineInk','描边颜色')}</div>
      ${slider('outline','文字描边',0,6)}${slider('textShadow','文字阴影',0,16)}`;
    return `<div class="ev-pair">${select('picture','图案内容',[['auto','优先头像'],['icon','互动图标'],['off','隐藏']])}${select('pictureSide','图案位置',[['left','左侧'],['right','右侧']])}</div>
      ${slider('iconSize','图案大小',32,78)}${toggle('square','方形图案')}${toggle('showName','显示昵称行')}
      ${kind==='sc'?toggle('showBadge','显示醒目留言标签')+toggle('showSeconds','显示剩余秒数'):''}
      ${['sc','gift'].includes(kind)?toggle('showValue',kind==='gift'?'显示连击数量':'显示留言金额'):''}
      ${toggle('showProgress','显示倒计时进度条')}${slider('progressSize','进度条高度',1,10)}
      <p class="note">真实头像取决于来源和「显示设置」。没有头像时使用互动图标。关闭头像后仍可选择互动图标。</p>`;
  }
  function sample(){
    const box=find('.event-examples');
    box.classList.toggle('dark-view',night);
    const stack=box.querySelector('.event-cards');
    stack.replaceChildren();
    const others=message?['message','message']:['sc','guard','gift','follow'].filter(id=>id!==kind);
    for(const id of [kind,...others.slice(0,2)]){
      const row=trialEvent(id,rank,c.language);
      if(message&&stack.childElementCount){
        const i=stack.childElementCount;
        row.user=i===1?'青空':'薄荷汽水';row.text=i===1?'好喜欢这首歌！':'刚好赶上开播～';
      }
      if(id==='sc')row.text='今晚直播好开心！';
      const card=createEventCard(preview,row);
      if(id==='sc')card.querySelector('.ev-seconds').textContent=c.alertOptions.sc.seconds+'s';
      card.querySelector('.ev-progress').style.transform='scaleX('+({message:.65,gift:.58,sc:.82,guard:.96,follow:.4}[id])+')';
      stack.append(card);
    }
    for(const b of root.querySelectorAll('[data-look]')){
      const preset=cardLooks[b.dataset.look];
      b.setAttribute('aria-pressed',String(Object.keys(preset).every(k=>current()[k]===preset[k])));
    }
  }
  function draw(){
    root.innerHTML=`<div class="ev-design">
      <div class="ev-view">
        ${message?'':strip(types,kind,'kind','ev-kinds')}
        <div class="event-examples" style="--content-filter:${c.widgetFX?.alerts?.soften?'blur('+c.widgetFX.alerts.soften+'em)':'none'}">
          <div class="ev-scene-label">${types[kind]}预览<button type="button" class="btn tool" data-sky title="切换预览底色" aria-label="切换预览底色">${icon(night?'sun':'moon',16)}</button></div>
          <div class="event-cards"></div>
        </div>
        ${kind==='guard'?strip({3:'舰长',2:'提督',1:'总督'},String(rank),'rank','ev-ranks'):''}
        <div class="ev-presets">${Object.entries(lookNames).map(([k,v])=>button(`data-look="${k}"`,`<i>${icon('gift',14)}<span></span></i>${v}`)).join('')}</div>
        <p class="note">${message?'预览普通弹幕。互动消息可单独选择跟随互动提醒的外观。':'第一张是正在编辑的卡片。可分别调整四类提醒，保存后一起生效。'}</p>
      </div>
      <div class="ev-options">${strip(sectionNames,section,'section','ev-sections')}<div class="ev-fields">${fx?.dropShadow||fx?.typeShadow?'<p class="note">精细投影优先。要启用下方的基础阴影，请在「图层样式与投影」中将对应投影恢复默认。</p>':''}${fields()}</div></div>
    </div>
    <div class="ev-actions">
      <button type="button" class="btn linklike" data-duplicate ${message?'hidden':''}>${icon('copy',15)}应用到全部类型</button>
      <span role="status" class="note" id="cardStatus"></span>
      <button type="button" class="btn secondary" data-act="close">取消</button>
      <button type="button" class="btn primary" data-apply>保存外观</button>
    </div>`;
    for(const input of root.querySelectorAll('[data-style]')){
      const k=input.dataset.style;
      if((k==='shadow'&&fx?.dropShadow)||(k==='textShadow'&&fx?.typeShadow)||
        (k==='shadowInk'&&fx?.dropShadow&&fx.typeShadow))input.disabled=true;
    }
    sample();
  }
  function updateFields(){
    const host=find('.ev-fields'),y=host.scrollTop;
    host.innerHTML=fields();host.scrollTop=y;sample();
  }
  root.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b||!root.contains(b))return;
    const d=b.dataset;
    if(d.kind){kind=d.kind;draw()}
    else if(d.section){section=d.section;draw()}
    else if(d.rank){rank=Number(d.rank);draw()}
    else if(d.look){styles[kind]={...cardLooks[d.look]};updateFields()}
    else if(d.auto){current()[d.auto]=cardLooks.frost[d.auto];updateFields()}
    else if(b.hasAttribute('data-sky')){night=!night;b.innerHTML=icon(night?'sun':'moon',16);sample()}
    else if(b.hasAttribute('data-duplicate')){
      for(const id of Object.keys(types))styles[id]={...current()};
      sample();find('#cardStatus').textContent='已复制到四类提醒，保存后生效';
    }else if(b.hasAttribute('data-apply')){
      try{commit(styles,kind,rank);root.closest('dialog').close()}
      catch(err){find('#cardStatus').textContent=err.message}
    }
  });
  function edit(e){
    const el=e.target,k=el.dataset.style;
    if(el.dataset.hex&&e.type==='change'){
      let hex=el.value.trim().replace(/^#/,'');
      if(/^[a-f0-9]{3}$/i.test(hex))hex=[...hex].map(v=>v+v).join('');
      if(/^[a-f0-9]{6}$/i.test(hex))current()[el.dataset.hex]='#'+hex.toLowerCase();
      else find('#cardStatus').textContent='色值请填 3 或 6 位十六进制数';
      updateFields();return;
    }
    if(!k||e.isComposing)return;
    const value=el.type==='checkbox'?el.checked:el.type==='range'||k==='weight'?Number(el.value):el.value;
    if(value===current()[k])return;
    styles[kind]=cleanCard({...current(),[k]:value});
    if(el.type==='range'){
      el.style.setProperty('--fill',100*(value-el.min)/(el.max-el.min)+'%');
      el.nextElementSibling.textContent=value+(k==='alpha'?'%':' px');
      if(k==='blur'){
        const reset=find('[data-auto="blur"]');reset.disabled=false;
        reset.innerHTML=icon('undo',14)+'改为跟随组件（'+widgetBlur(c,'alerts')+' px）';
      }
    }
    if(el.type==='color')find(`[data-hex="${k}"]`).value=value.toUpperCase();
    if(k==='font')updateFields();
    else sample();
  }
  root.addEventListener('input',edit);
  root.addEventListener('change',edit);
  draw();
}
