import {esc} from './core.mjs';
import {tip} from './controls.mjs';

let panel;
const byID=id=>document.getElementById(id);
const button=(id,label,primary=false)=>`<button type="button" class="btn ${primary?'primary':'secondary'}" data-act="device" data-operation="${id}">${label}</button>`;
const permissions=()=>`<label class="checkline"><input type="checkbox" id="allowMusic">网易云音乐和 QQ 音乐的曲名、歌手与播放进度</label>
  <label class="checkline"><input type="checkbox" id="allowRelay">浏览器扩展在指定直播间接收的弹幕</label>`;
export function drawDevice(conn){
  const d=conn.device||{},source=conn.publicMode;
  let state;
  if(!d.paired)state=source?'还没有配对的设备。':'本地直播不需要配对。仅在使用自己的 HTTPS 直播服务时连接。';
  else{
    const scopes=[d.permissions?.music?'音乐':'',d.permissions?.relay?'网页弹幕':''].filter(Boolean).join('、');
    state=(d.name||'直播电脑')+' · '+(d.online?'在线':d.active?'连接中':'离线')+' · '+scopes;
    if(d.note)state+='。'+d.note;
    if(d.relay)state+='。转发房间 '+(d.room||'待选择');
    if(d.mode)state+='。正在识别音乐';
  }
  for(const el of document.querySelectorAll('[data-device]')){
    el.textContent=state;el.classList.toggle('online',!!d.online);
  }
  if(panel&&byID('deviceBox')&&byID('deviceBox').dataset.paired!==String(!!d.paired))render();
  const marker=byID('deviceIndicator');
  if(marker){
    marker.hidden=!(d.paired&&(d.active||source));
    marker.title=state;
    marker.textContent=d.online?'电脑在线':d.active?'重连中':'电脑离线';
    marker.classList.toggle('online',!!d.online);
  }
}
function render(){
  const {dialog,conn}=panel,d=conn.device||{},cloud=!!conn.publicMode;
  let controls='';
  if(d.paired){
    controls=cloud?`<p>可在「音乐同步」开启自动识别，或在「弹幕连接」选择网页转发。连接中断后，电脑端会尝试重连。</p>
      ${button('revoke','撤销此设备的授权')}`:
      `<p class="device-state">${esc(d.address)}</p>
      <p>只在你点击启动后连接。停止或退出本机服务会结束采集，重启后需手动开启。</p>
      ${button(d.active?'stop':'start',d.active?'停止连接':'启动连接',true)}
      ${d.permissions?.relay?'<button type="button" data-act="showRelay" class="btn secondary">查看本机扩展转发码</button>':''}
      ${button('forget','移除本机凭证')}`;
  }else if(cloud){
    controls=`<p>选择本次配对允许转发的内容，在直播电脑上启动本地版，通过「… → 连接自建服务」输入本站地址和一次性配对码。</p>
      <input readonly id="siteAddress" aria-label="控制台地址" value="${esc(new URL('./',location.href).href)}">
      ${permissions()}${button('invite','生成一次性配对码',true)}
      <div class="device-code" role="status" id="deviceCode"></div>
      <p>配对码 5 分钟内有效，使用后作废。重新生成会使前一个码失效。</p>`;
  }else{
    controls=`<label class="field">自己的 HTTPS 控制台地址<input id="linkAddress" type="url" inputmode="url" autocomplete="off" placeholder="填写完整地址，保留子路径"></label>
      <label class="field">一次性配对码<input id="linkCode" autocomplete="one-time-code" autocapitalize="characters" maxlength="24"></label>
      <label class="field">设备名<input id="linkName" maxlength="40" value="直播电脑"></label>
      ${permissions()}${button('pair','配对电脑',true)}
      <p>仅连接自己管理的服务。配对不会直接启动转发，设备只会发送双方都允许的内容。</p>`;
  }
  dialog(cloud?'管理直播电脑':'连接自建服务',`<div id="deviceBox" class="live-callout" data-paired="${!!d.paired}">
    <p class="device-state" data-device></p>${controls}</div>
    ${tip('不发送音频、账户 Cookie 或无关窗口内容。网页弹幕由本机扩展转发，音乐来源仅限已授权的播放器。')}`);
  drawDevice(conn);
}
export async function devicesPanel(ctx){
  panel=ctx;
  Object.assign(ctx.conn,await ctx.api('connections'));
  render();
}
export async function deviceAction(el){
  const {api,conn,copy}=panel;
  const op=el.dataset.operation;
  const scope=()=>({music:!!byID('allowMusic')?.checked,relay:!!byID('allowRelay')?.checked});
  const val=id=>byID(id).value.trim();
  el.disabled=true;
  try{
    if(op==='invite'){
      const {code}=await api('device/invite',scope());
      byID('deviceCode').textContent=code.match(/.{4}/g).join(' ');
      byID('deviceCodeCopy')?.remove();
      byID('deviceCode').after(Object.assign(document.createElement('span'),{id:'deviceCodeCopy'}));
      byID('deviceCodeCopy').innerHTML=button('copyCode','复制配对码');
      el.textContent='重新生成';return;
    }
    if(op==='copyCode')return copy(byID('deviceCode').textContent.replace(/\s/g,''),'配对码已复制');
    if(op==='revoke'||op==='forget'){
      if(!el.dataset.confirm){
        el.dataset.confirm='yes';el.textContent=op==='revoke'?'确认撤销并断开连接':'确认移除，远端仍需撤销授权';return;
      }
    }
    if(op==='pair'){
      if(!val('linkAddress')||!val('linkCode'))throw Error('请填写完整地址和一次性配对码。');
      await api('link/pair',{...scope(),address:val('linkAddress'),code:val('linkCode'),name:val('linkName')});
    }else if(op==='revoke')await api('device/revoke',{});
    else if(['start','stop','forget'].includes(op))await api('link/'+op,{});
    Object.assign(conn,await api('connections'));render();
  }finally{el.disabled=false}
}
