import {safeText,clamp,esc,eventNames} from './core.mjs';
import {icon} from './icons.mjs';
import {trialEvent} from './stream.mjs';

const labels={chat:'普通弹幕',sc:eventNames.sc,gift:'礼物',guard:'上舰',follow:'关注'};
const phrases={
  chat:'{昵称}说，{弹幕内容}',sc:'醒目留言，{昵称}说，{弹幕内容}',
  gift:'感谢{昵称}送出的{数量}个{礼物}',guard:'感谢{昵称}开通{舰长等级}',follow:'感谢{昵称}的关注'
};
const enSpeech=()=>globalThis.CALanguage?.current==='en';
const englishPhrases={
  chat:'{name} says, {message}',sc:'Super Chat, {name} says, {message}',
  gift:'Thank you {name} for {count} {gift}',guard:'Thank you {name} for joining as {rank}',follow:'Thank you {name} for following'
};
const englishFields={昵称:'name',弹幕内容:'message',礼物:'gift',数量:'count',舰长等级:'rank',金额:'amount'};
const localPhrase=(kind,value)=>value===phrases[kind]||value===englishPhrases[kind]?
  (enSpeech()?englishPhrases:phrases)[kind]:value;
const fields={chat:['昵称','弹幕内容'],sc:['昵称','弹幕内容','金额'],gift:['昵称','礼物','数量'],guard:['昵称','舰长等级'],follow:['昵称']};
const clean=value=>safeText(value,280).replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,'').replace(/\s+/g,' ').trim();
const key='pugua.live.speech.v1';
export function voicePreferences(raw={}){
  const num=(k,d,l,h)=>Number.isFinite(raw?.[k])?clamp(Math.round(raw[k]),l,h):d;
  const enabled={},templates={};
  for(const kind of Object.keys(phrases)){
    enabled[kind]=typeof raw?.enabled?.[kind]==='boolean'?raw.enabled[kind]:['chat','sc'].includes(kind);
    templates[kind]=safeText(raw?.templates?.[kind],104).trim()||phrases[kind];
  }
  return {voice:safeText(raw?.voice,300),volume:num('volume',80,0,100),rate:num('rate',105,60,200),
    pitch:num('pitch',100,60,160),capacity:num('capacity',6,1,20),length:num('length',80,10,220),
    names:raw?.names!==false,duplicates:raw?.duplicates!==false,links:raw?.links!==false,enabled,templates};
}
const normalized=s=>clean(s).normalize('NFKC').toLowerCase();
export function speechText(row,prefs,blocked=''){
  const kind=row.type==='test'?'chat':row.type;
  if(!Object.hasOwn(phrases,kind))return '';
  const text=clean(row.text),user=clean(row.user),source=normalized([user,text,row.gift].join(' '));
  if(!text||Array.from(text).length>prefs.length)return '';
  if(prefs.links&&/(?:https?:\/\/|www\.|(?:[\p{L}0-9-]+\.)+(?:cn|com|org|net|top|tv|co|io|cc|xyz|me|link|live|app|gg|site|vip|win|info)\b)/iu.test(source.replace(/\s+/g,'')))return '';
  if(String(blocked).split(/[,，、\n]+/).some(s=>normalized(s)&&source.includes(normalized(s))))return '';
  const vars={'昵称':user||'观众','弹幕内容':text,'礼物':clean(row.gift)||'礼物','数量':String(row.count||1),
    '舰长等级':['','总督','提督','舰长'][row.profile?.guard]||text.replace(/^开通了?/,'')||'大航海','金额':row.price?row.price+'元':''};
  Object.assign(vars,{name:user||'Viewer',message:text,gift:clean(row.gift)||'gift',count:vars.数量,
    rank:['','Governor','Admiral','Captain'][row.profile?.guard]||'member',amount:row.price?row.price+' yuan':''});
  let template=localPhrase(kind,prefs.templates[kind]);
  if(!prefs.names)template=template.replace(/\{昵称\}(?:说[，,:：]?|的)?|\{name\}(?: says[,:]?)?/g,'');
  const result=template.replace(/\{([^{}]+)\}/g,(_,k)=>Object.hasOwn(vars,k)?vars[k]:'');
  return clean(result).replace(/^[\s，,。!！:：]+/,'');
}
// Own the queue here rather than relying on the unbounded OS speech queue.
// Only an editor receiving a new event may speak. Reconnecting seeds the IDs.
export class MessageReader{
  constructor(engine,Utterance,prefs,update=()=>{}){
    this.engine=engine;this.Utterance=Utterance;this.prefs=voicePreferences(prefs);this.update=update;
    this.queue=[];this.ids=new Set();this.recent=new Map();this.active=false;this.paused=false;this.skipped=0;
    this.current=null;this.error='';this.blocked='';
  }
  voices(){
    const match=enSpeech()?/^en/i:/^zh/i;
    return (this.engine?.getVoices?.()||[]).filter(v=>v.localService===true).sort((a,b)=>Number(match.test(b.lang))-Number(match.test(a.lang)));
  }
  start(){
    if(!this.voices().length||!this.Utterance){this.error='没有可用的本地语音，请在系统语言设置中添加中文语音，再重新打开控制台。';this.update();return false}
    this.error='';this.active=true;this.skipped=0;this.recent.clear();this.update();return true;
  }
  stop(){
    this.active=false;this.clear();this.onStop?.();
  }
  receive(rows,seed=false){
    if(seed||!rows.length){
      if(this.active)this.clear();
      if(!rows.length)this.recent.clear();
    }
    for(const row of rows){
      if(!row.id||this.ids.has(row.id))continue;
      this.ids.add(row.id);if(this.ids.size>512)this.ids.delete(this.ids.values().next().value);
      if(!this.active||seed||row.history)continue;
      const type=row.type==='test'?'chat':row.type;
      if(!Object.hasOwn(labels,type)||!this.prefs.enabled[type])continue;
      const text=speechText(row,this.prefs,this.blocked),now=Date.now(),tag=type+' '+normalized(row.text);
      if(!text||(type==='chat'&&this.prefs.duplicates&&now-(this.recent.get(tag)??0)<12000)){this.skipped++;continue}
      if(type==='chat'){
        this.recent.delete(tag);this.recent.set(tag,now);
        if(this.recent.size>160)this.recent.delete(this.recent.keys().next().value);
      }
      const entry={type,row,at:now};
      this.queue.push(entry);
      // Keep paid messages ahead of the ordinary backlog, without cutting
      // off the current sentence. For a full queue prefer recent messages.
      this.trim();
    }
    if(this.active){this.pump();this.update()}
  }
  trim(){
    this.queue.sort((a,b)=>Number(b.type==='sc')-Number(a.type==='sc'));
    while(this.queue.length>this.prefs.capacity){
      const i=this.queue.findIndex(e=>e.type!=='sc');this.queue.splice(Math.max(0,i),1);this.skipped++;
    }
  }
  filter(blocked){
    this.blocked=blocked;
    this.trim();
    const allow=e=>e.trial||this.prefs.enabled[e.type]&&speechText(e.row,this.prefs,this.blocked);
    this.queue=this.queue.filter(allow);
    if(this.current&&!allow(this.current))this.skip();
    this.update();
  }
  pump(){
    if(!this.active||this.paused||this.current)return;
    while(this.queue.length){
      const next=this.queue.shift(),text=speechText(next.row,this.prefs,this.blocked);
      if(!text||Date.now()-next.at>45000){this.skipped++;continue}
      this.say(next,text);break;
    }
  }
  audition(type){
    const row=type==='chat'?enSpeech()?{type,user:'Pugua',text:'Welcome to the stream!'}:{type,user:'蒲瓜',text:'晚上好，欢迎来到直播间！'}:trialEvent(type,3,enSpeech()?'en':'zh');
    const text=speechText(row,{...this.prefs,length:220});
    if(!text){this.error='模板内容为空，请修改后再试听。';this.update();return}
    this.cancelLine();this.paused=false;
    this.say({type,row,trial:true},text);
  }
  say(entry,text){
    const voices=this.voices(),chosen=voices.find(v=>v.voiceURI===this.prefs.voice)||voices[0];
    if(!chosen||!this.Utterance){this.fail('没有本地语音。请添加系统中文语音，或更换浏览器。');return}
    this.error='';this.current=entry;
    try{
      const u=new this.Utterance(text);
      u.voice=chosen;u.lang=chosen.lang;u.volume=this.prefs.volume/100;u.pitch=this.prefs.pitch/100;u.rate=this.prefs.rate/100;
      this.utterance=u;
      u.onend=()=>{
        if(this.utterance!==u)return;
        this.current=null;this.utterance=null;clearTimeout(this.timer);this.update();
        setTimeout(()=>this.pump(),110);
      };
      u.onerror=event=>{
        if(this.utterance!==u)return;
        this.fail(event.error==='not-allowed'?'浏览器阻止了播放，请点击试听后再开启。':'朗读中断，请换一个本地语音后试听。');
      };
      this.armTimeout();this.engine.speak(u);this.update();
    }catch{this.fail('当前语音不可用，请换一个声音后重试。')}
  }
  armTimeout(){
    clearTimeout(this.timer);
    this.timer=setTimeout(()=>this.fail('朗读没有响应，请切换语音或重新开启。'),Math.max(22000,(this.utterance?.text?.length||0)*850+4000));
  }
  fail(msg){this.error=msg;this.stop()}
  cancelLine(){
    clearTimeout(this.timer);
    if(!this.current)return;
    this.current=null;this.utterance=null;
    this.engine?.cancel();
    if(this.paused)this.engine?.resume();
  }
  pause(){
    if(!this.active)return;
    this.paused=!this.paused;
    if(this.paused){clearTimeout(this.timer);if(this.current)this.engine.pause()}
    else if(this.current){this.armTimeout();this.engine.resume()}
    else this.pump();
    this.update();
  }
  skip(){this.cancelLine();this.pump();this.update()}
  clear(){this.queue.length=0;this.cancelLine();this.paused=false;this.update()}
}

// Speech stays in this editor. Do not put voices, templates, enabled state
// or chat text into the exported scene or a viewer URL.
export function voiceControl(notify){
  let saved={},selected='chat',unlock,acquiring=false,closed=false;
  try{saved=JSON.parse(localStorage.getItem(key)||'{}')}catch{}
  const engine=globalThis.speechSynthesis;
  const reader=new MessageReader(engine,globalThis.SpeechSynthesisUtterance,saved,refresh);
  const prefs=reader.prefs;
  reader.onStop=()=>{unlock?.();unlock=null};
  const panel=s=>document.querySelector('#voicePanel '+s);
  const button=(action,glyph,text,cls='secondary')=>`<button type="button" class="btn ${cls}" data-say="${action}">${icon(glyph,16)}<span>${text}</span></button>`;
  const selector=()=>reader.voices().map(v=>`<option value="${esc(v.voiceURI)}" ${v.voiceURI===prefs.voice?'selected':''}>${esc(v.name.replace(/^Microsoft /,'').replace(/ - .+$/,''))} · ${esc(v.lang)}</option>`).join('')||'<option value="">未检测到本地语音</option>';
  const check=(id,txt,enabled)=>`<label class="layer-check"><input type="checkbox" data-pref="${id}" ${enabled?'checked':''}>${txt}</label>`;
  const range=(id,txt,min,max,step,unit)=>`<label class="layer-slide">${txt}<input type="range" min="${min}" max="${max}" step="${step}" data-pref="${id}" data-unit="${unit}" value="${prefs[id]}" style="--fill:${100*(prefs[id]-min)/(max-min)}%" aria-label="${txt}"><output>${prefs[id]}${unit}</output></label>`;
  function status(){
    if(reader.error)return reader.error;
    if(acquiring)return '正在准备朗读…';
    if(!engine||!reader.Utterance)return '此浏览器无法朗读。请使用新版 Edge 或 Chrome。';
    if(!reader.voices().length)return '没有检测到本地语音，请在系统的语言设置中添加中文语音。';
    const tag=reader.paused?'已暂停':reader.current?.trial?'正在试听':reader.current?'正在朗读'+labels[reader.current.type]:reader.active?'等待新弹幕':'已关闭';
    return tag+(reader.active?' · 排队 '+reader.queue.length+' 条'+(reader.skipped?' · 跳过 '+reader.skipped+' 条':''):'');
  }
  function refresh(){
    const shortcut=document.querySelector('[data-say=stop]');
    if(shortcut)shortcut.hidden=!reader.active&&!reader.current;
    const live=panel('[role=status]');if(!live){
      if(reader.error&&reader.error!==refresh.last)notify(reader.error,true);
      refresh.last=reader.error;return;
    }
    live.textContent=status();
    const on=panel('#readAloud');
    on.checked=reader.active;on.disabled=acquiring;
    for(const k of ['pause','skip','clear']){
      const item=panel('[data-say='+k+']');
      item.disabled=k==='pause'?!reader.active:!reader.current&&!reader.queue.length;
      if(k==='pause')item.innerHTML=icon(reader.paused?'play':'pause',15)+'<span>'+(reader.paused?'继续':'暂停')+'</span>';
    }
    panel('[data-say=trial]').disabled=!reader.voices().length||!reader.Utterance;
  }
  function template(){
    return `<label class="field"><span>${labels[selected]}朗读模板</span>
      <textarea data-template="${selected}" aria-label="朗读模板" rows="2" maxlength="104" placeholder="${esc(localPhrase(selected,phrases[selected]))}">${esc(localPhrase(selected,prefs.templates[selected]))}</textarea></label>
      <div class="voice-tokens">${fields[selected].map(name=>enSpeech()?englishFields[name]:name).map(name=>`<button type="button" data-token="${name}">{${name}}</button>`).join('')}
      <button type="button" data-say="reset">恢复默认</button></div>`;
  }
  document.addEventListener('ca-language',()=>{
    if(panel('#voiceTemplate'))panel('#voiceTemplate').innerHTML=template();
    if(panel('[data-pref=voice]'))panel('[data-pref=voice]').innerHTML=selector();
    refresh();
  });
  function markup(draft){
    return `<section id="voicePanel">
      <div class="voice-state">
        <label class="toggle-line"><b>${icon('voice',19)}弹幕朗读</b><span class="switch"><input type="checkbox" id="readAloud" role="switch" ${reader.active?'checked':''}><i></i></span></label>
        <p role="status" class="note">${esc(status())}</p>
        <div class="voice-buttons">${button('pause','pause','暂停')}${button('skip','next','跳过')}${button('clear','trash','清空')}</div>
      </div>
      <div class="voice-line"><div class="select-box"><select aria-label="本地语音" data-pref="voice">${selector()}</select>${icon('v',16)}</div>
        ${button('trial','play','试听','primary')}</div>
      ${range('volume','音量',0,100,1,'%')}${range('rate','语速',60,200,5,'%')}${range('pitch','音调',60,160,5,'%')}
      <p class="note">只在此控制台播放，关闭页面即停止。${draft?'可在「数据来源」发送测试弹幕。真实直播请使用本地版。':'请保持控制台打开。需要让观众听见时，请在直播软件中采集浏览器或桌面声音。'}</p>
      <hr><b>朗读内容</b>
      <div class="voice-types">${Object.entries(labels).map(([type,label])=>check(type,label,prefs.enabled[type])).join('')}${check('names','读出昵称',prefs.names)}</div>
      <div class="owner-picker"><span>试听与模板</span><div class="select-box"><select id="voiceKind" aria-label="试听与模板">${Object.entries(labels).map(([k,name])=>`<option value="${k}" ${selected===k?'selected':''}>${name}</option>`).join('')}</select>${icon('v',15)}</div></div>
      <div id="voiceTemplate">${template()}</div>
      <hr><b>防刷屏</b>
      ${check('duplicates','12 秒内跳过相同的普通弹幕',prefs.duplicates)}
      ${check('links','跳过包含网址的消息',prefs.links)}
      ${range('capacity','排队上限',1,20,1,' 条')}${range('length','字数上限',10,220,5,' 字')}
      <p class="note">醒目留言优先。跳过过滤词、历史记录、超长和等待超过 45 秒的消息。语音偏好仅保存在这台设备，每次打开需手动开启。</p>
    </section>`;
  }
  function remember(){
    try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}
    reader.filter(reader.blocked);
  }
  function activate(){
    if(acquiring||reader.active)return;
    closed=false;
    if(!navigator.locks?.request){reader.start();return}
    acquiring=true;refresh();
    navigator.locks.request('pugua-reader',{ifAvailable:true},lock=>{
      acquiring=false;if(closed)return;
      if(!lock){reader.error='另一个控制台正在朗读，请先在那一页关闭。';refresh();return}
      if(!reader.start())return;
      return new Promise(resolve=>{unlock=resolve});
    }).catch(()=>{acquiring=false;reader.fail('朗读无法启用，请关闭其他控制台后重试。')});
  }
  function change(e){
    const input=e.target;if(!input.closest('#voicePanel'))return;
    if(input.id==='readAloud'){
      if(e.type==='change'){if(input.checked)activate();else reader.stop()}
      return;
    }
    if(input.id==='voiceKind'&&e.type==='change'){
      selected=input.value;panel('#voiceTemplate').innerHTML=template();return;
    }
    if(input.dataset.template){
      prefs.templates[selected]=input.value.trim()||phrases[selected];
      if(e.type==='change')input.value=prefs.templates[selected];
      remember();return;
    }
    const field=input.dataset.pref;
    if(!field)return;
    if(input.type==='range'){
      prefs[field]=+input.value;
      input.style.setProperty('--fill',(input.value-input.min)*100/(input.max-input.min)+'%');
      input.closest('label').querySelector('output').textContent=input.value+input.dataset.unit;
    }else if(e.type!=='change')return;
    else if(field==='voice')prefs.voice=input.value;
    else if(Object.hasOwn(labels,field))prefs.enabled[field]=input.checked;
    else prefs[field]=input.checked;
    remember();
  }
  document.addEventListener('input',change);document.addEventListener('change',change);
  document.addEventListener('click',e=>{
    const el=e.target.closest('[data-say],[data-token]');if(!el||el.disabled)return;
    if(el.dataset.token){
      const field=panel('textarea'),token='{'+el.dataset.token+'}';
      if(field.value.length-(field.selectionEnd-field.selectionStart)+token.length>104)return;
      field.setRangeText(token,field.selectionStart,field.selectionEnd,'end');field.focus();
      field.dispatchEvent(new Event('input',{bubbles:true}));return;
    }
    switch(el.dataset.say){
      case 'stop':reader.stop();notify('已停止弹幕朗读');break;
      case 'pause':reader.pause();break;
      case 'skip':reader.skip();break;
      case 'clear':reader.clear();break;
      case 'trial':reader.audition(selected);break;
      case 'reset':prefs.templates[selected]=phrases[selected];panel('#voiceTemplate').innerHTML=template();remember();break;
    }
  });
  engine?.addEventListener?.('voiceschanged',()=>{
    const select=panel('[data-pref=voice]');if(select)select.innerHTML=selector();refresh();
  });
  window.addEventListener('pagehide',()=>{closed=true;reader.stop()});
  return {reader,markup,refresh};
}
