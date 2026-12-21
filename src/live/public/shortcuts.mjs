// Both the built-in reference and the standalone printable page read this list.
export const shortcutGroups=[
  ['edit','常用操作','Essentials',[
    ['?','打开快捷键说明','Open this guide','按 Shift 和 / 键。','Use Shift and the / key.'],
    ['Ctrl+Z','撤销','Undo'],
    ['Ctrl+Shift+Z|Ctrl+Y','重做','Redo'],
    ['H','历史记录','Edit history','指向记录预览，点击恢复。保留本次打开后的最近 60 步。','Hover to preview and click to restore. The last 60 edits are kept for this session.'],
    ['1|2|0','切换内置场景','Switch built-in scenes','1 游戏，2 唱歌，0 聊天。切换会保留各自的修改。','1 for Gaming, 2 for Singing, 0 for Chatting. Each scene keeps its edits.'],
    ['3–9','切换自定义场景','Switch custom scenes','对应前七个已保存的自定义场景。切换会同步到直播画面。','Select the first seven saved scenes. Changes also appear on the live output.']
  ]],
  ['layer','选择与图层','Layers',[
    ['tap','选择组件','Select a layer','点击预览或右侧图层名称。触屏可先进入「编辑布局」。','Click a layer in the preview or layer list. On a touchscreen, use Edit layout first.'],
    ['Ctrl+tap','加入或移出多选','Add to or remove from selection','也可点图层列表上方的「多选」。','You can also use Select multiple above the layer list.'],
    ['hold+drag','调整图层顺序','Reorder layers','长按图层列表中的一行，上下拖动。越靠上越靠前。','Hold a row in the layer list and drag it up or down. Higher layers are in front.'],
    ['Alt+↑ ↓','上移或下移一层','Raise or lower one layer','先让键盘焦点停在图层列表的对应行。','Focus a row in the layer list first.'],
    ['Ctrl+D','复制选中组件','Duplicate the selected layer','每个布局只能放一个透明画布，不能复制。','Each layout has at most one transparent canvas. It cannot be duplicated.'],
    ['Alt+drag','边拖动边复制','Drag to duplicate','按住 Alt 再拖动。多选时请排除透明画布，松手生成副本。','Hold Alt and drag. Exclude the transparent canvas from multiple selections. Release to create copies.'],
    ['Delete|Backspace','移除选中组件','Remove the selected layer','只对单个可见、未锁定的图层生效。','Select one visible, unlocked layer.']
  ]],
  ['move','移动与变换','Transform',[
    ['← ↑ ↓ →','移动 1 像素','Nudge 1 pixel','以输出分辨率为准，多选时一起移动。','Uses output pixels and moves selected layers together.'],
    ['Shift+← ↑ ↓ →','移动 10 像素','Nudge 10 pixels'],
    ['Shift+drag','临时暂停吸附','Temporarily disable snapping','移动时按住，松开后恢复吸附设置。','Hold while moving. Release to restore snapping.'],
    ['T','自由变换','Free transform','选中一层，点九宫格设定参考点，再输入缩放比例和角度。透明画布保持等比，不能旋转。','Select one layer. Choose an anchor on the nine-point grid, then set scale and angle. The transparent canvas keeps its aspect ratio and cannot rotate.'],
    ['Shift+rotate','每次旋转 15°','Rotate in 15° steps','进入自由变换后拖动圆形手柄。','Drag the circular handle in Free transform.'],
    ['Enter','应用变换','Apply transform','确认前只在编辑预览生效。','Until you apply, only the editor preview changes.'],
    ['Esc','取消或退出','Cancel or exit','先取消当前拖动，再退出变换或布局编辑。','Cancel a drag first, then exit the transform or layout editor.']
  ]],
  ['style','文字与图层效果','Text & layer effects',[
    ['Ctrl+Alt+C','复制样式','Copy style','选择一个图层。样式临时保存在本页，不改动系统剪贴板。','Select a single layer. The style stays in this tab and does not touch the system clipboard.'],
    ['Ctrl+Alt+V','粘贴样式','Paste style','可多选。同类复制完整外观，不同类型只应用可共用的效果。','Select one or more layers. Same-type layers receive the full style. Other layers receive compatible effects.'],
    ['tap','时钟和计时器的数字效果','Clock and timer effects','「时钟」显示当前时间。「计时器」可开始、暂停、继续和归零。两者可分别添加多次。在组件管理中调字号、间距和冒号闪烁。打开「文字与图层效果」，在「数字渐变」中调配色，「文字投影」和「文字外发光」分别控制阴影和光晕。','Clock shows local time. Timer counts up and can be paused, resumed or reset. Add multiple copies of each. Adjust size, spacing and blinking colons in Layer settings. In Text & layer effects, adjust colors under Digit gradient. Text shadow and Outer glow work independently.']
  ]],
  ['guide','标尺与参考线','Rulers & guides',[
    ['R','显示或隐藏标尺','Toggle rulers','标尺显示输出像素。','Rulers show output pixels.'],
    ['G','显示或隐藏参考线','Toggle guides','隐藏时停止吸附。还没有参考线时，打开设置面板。','Hidden guides do not snap. If there are none yet, open the guide settings.'],
    ['drag','添加或移除参考线','Add or remove a guide','从上方标尺向下拖，或从左侧标尺向右拖。拖回画布外即可移除。','Drag down from the top ruler or right from the left ruler. Drag outside the canvas to remove.'],
    ['tap','精确定位与锁定','Position and lock guides','点击预览下方「标尺与参考线」，输入坐标、添加三等分或安全边距。参考线不会出现在直播里。','Open Rulers & guides below the preview for exact positions, thirds or safe margins. Guides never appear in the live output.']
  ]]
];
const inline={
  keyboard:'<rect x="1.7" y="4.8" width="20.6" height="14.4" rx="2.6"/><path d="M6 9h.2M10 9h.2M14 9h.2M18 9h.2M6 12h.2M10 12h.2M14 12h.2M18 12h.2M8 15h8"/>',
  edit:'<path d="m13 2-9 12h7l-1 8 10-13h-8Z"/>',
  layer:'<path d="m2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5"/>',
  move:'<path d="m9 5 3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3M2 12h20M12 2v20"/>',
  style:'<path d="m14 4 6 6m-8 1 7-9 3 3-9 8M4 15c4-5 9 1 6 4-2 2-6 2-8 2 3-2 1-4 2-6Z"/>',
  guide:'<path d="M3 3h18v6H9v12H3zM7 3v3M11 3v2M15 3v3M3 11h3M3 15h2M3 18h3"/>',
  find:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  open:'<path d="M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M14 3h7v7M21 3 10 14"/>',
  print:'<path d="M6 8V3h12v5M6 18H3V9h18v9h-3M6 14h12v7H6zM16 11.5h1"/>',
  back:'<path d="M21 12H3m7 7-7-7 7-7"/>'
};
const svg=key=>`<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inline[key]}</svg>`;
const packed=s=>s.toLowerCase().replace(/[\s+·]/g,'');
export function shortcutEntries(value='',group='all'){
  const query=packed(value).replaceAll('⌘','ctrl').replaceAll('⌥','alt').replaceAll('⇧','shift').replaceAll('option','alt').replaceAll('command','ctrl').replaceAll('cmd','ctrl');
  const alias={tap:'点击 点按 click tap',hold:'长按 hold press',rotate:'旋转 rotate',drag:'拖动 drag',Ctrl:'Control',Esc:'Escape',Enter:'回车',Delete:'删除',Backspace:'退格','← ↑ ↓ →':'方向键 箭头 arrows','?':'Shift/ 帮助 help','3–9':'3456789'};
  return shortcutGroups.filter(([id])=>group==='all'||id===group).map(([id,zh,en,entries])=>[id,zh,en,entries.filter(row=>{
    const keys=row[0].split(/[+|]/);
    return !query||[...row,zh,en,...keys.map(k=>alias[k]||'')].some(item=>packed(item).includes(query));
  })]).filter(row=>row[3].length);
}
function keyRow(spec,en,mac){
  const labels={tap:en?'Click':'点击',hold:en?'Hold':'长按',drag:en?'Drag':'拖动',rotate:en?'Rotate':'旋转',Ctrl:mac?'⌘':'Ctrl',Alt:mac?'⌥':'Alt',Shift:mac?'⇧':'Shift'};
  return spec.split('|').map(part=>'<span>'+part.split('+').map(key=>`<kbd>${labels[key]||key}</kbd>`).join('<i>+</i>')+'</span>').join('<em>'+(en?'or':'或')+'</em>');
}
function mount(root,en,standalone=false,offline=false){
  let group='all',mac=/Mac|iPhone|iPad/.test(navigator.platform);
  const tr=(zh,eng)=>en?eng:zh;
  root.className='key-scope';root.setAttribute('translate','no');root.lang=en?'en':'zh-CN';
  root.innerHTML=`<div class="key-search">
    <label>${svg('find')}<input type="search" autocomplete="off" spellcheck="false" placeholder="${tr('搜索操作或按键，例如「复制」或 Alt','Search actions or keys, e.g. Copy or Alt')}" aria-label="${tr('搜索快捷键','Search shortcuts')}"><kbd>/</kbd></label>
    <div role="group" aria-label="${tr('键盘类型','Keyboard type')}"><button type="button" data-os="win">Windows</button><button type="button" data-os="mac">macOS</button></div></div>
    <div class="key-cats">${[['all','全部','All'],...shortcutGroups].map(([key,cn,eng])=>`<button type="button" data-group="${key}">${tr(cn,eng)}</button>`).join('')}</div>
    <div class="key-note"><span>${tr('编辑器获得焦点时可用。输入文字或打开对话框时，场景快捷键会暂停。','Use shortcuts while the editor has focus. They pause when typing or using a dialog.')}</span>
    ${standalone||offline?'':`<a href="./shortcuts.html" target="_blank" rel="noopener">${tr('独立页面','Open page')}${svg('open')}</a>`}</div>
    <div class="key-results" aria-live="polite"></div>`;
  const search=root.querySelector('input'),results=root.querySelector('.key-results');
  function render(){
    for(const b of root.querySelectorAll('[data-os]'))b.setAttribute('aria-pressed',String(b.dataset.os===(mac?'mac':'win')));
    for(const b of root.querySelectorAll('[data-group]'))b.setAttribute('aria-pressed',String(b.dataset.group===group));
    const groups=shortcutEntries(search.value,group);
    results.scrollTop=0;
    results.innerHTML=groups.map(([id,cn,eng,items])=>`<section><h3>${svg(id)}${tr(cn,eng)}<small>${items.length}</small></h3>
     ${items.map(([keys,label,name,tip,notice])=>`<div class="key-row"><div><strong>${tr(label,name)}</strong>${tip?`<p>${tr(mac?tip.replace('Alt','⌥'):tip,mac?notice.replace('Alt','⌥'):notice)}</p>`:''}</div><div class="key-seq">${keyRow(keys,en,mac)}</div></div>`).join('')}</section>`).join('')||
      `<div class="key-empty">${tr('没有找到匹配的操作。','No matching actions.')}<button type="button" data-reset>${tr('清空搜索','Clear search')}</button></div>`;
  }
  root.onclick=e=>{
    const btn=e.target.closest('button');if(!btn)return;
    if(btn.dataset.group)group=btn.dataset.group;
    if(btn.dataset.os)mac=btn.dataset.os==='mac';
    if('reset'in btn.dataset){group='all';search.value='';search.focus()}
    render();
  };
  search.oninput=render;
  const owner=standalone?document:root.closest('dialog');
  if(standalone&&root.detachKeys)root.detachKeys();
  const focusSearch=e=>{
    if(e.key==='/'&&!e.isComposing&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&e.target!==search){e.preventDefault();search.focus()}
  };
  owner.addEventListener('keydown',focusSearch);
  if(standalone)root.detachKeys=()=>owner.removeEventListener('keydown',focusSearch);
  else owner.addEventListener('close',()=>owner.removeEventListener('keydown',focusSearch),{once:true});
  render();
  if(!standalone&&!matchMedia('(pointer:coarse)').matches)search.focus({preventScroll:true});
}
export function openKeys(dialog){
  dialog('快捷键与手势','<div id="keyboardReference"></div>','key-dialog');
  mount(document.getElementById('keyboardReference'),globalThis.CALanguage?.current==='en',false,location.protocol==='file:');
}
function standaloneKeys(root){
  let en=navigator.language?.startsWith('en')||false;
  try{
    const preferred=localStorage.getItem('conium.language.v1');
    en=preferred?preferred==='en':false;
    document.documentElement.dataset.mode=localStorage.getItem(document.body.hasAttribute('data-site')?'la-skin-v3':'hoshi-theme')||'light';
  }catch{}
  function paint(){
    const tr=(cn,eng)=>en?eng:cn;
    document.documentElement.lang=tr('zh-CN','en');
    document.querySelector('.key-home').innerHTML=svg('back')+tr('返回直播工具','Back to editor');
    document.querySelector('.key-lang').textContent=tr('EN','中文');
    document.querySelector('.key-print').innerHTML=svg('print')+tr('打印','Print');
    document.querySelector('.key-brand').innerHTML=svg('keyboard')+tr('蒲瓜牌直播工具','Pugua Live');
    document.querySelector('h1').textContent=tr('快捷键与手势','Shortcuts & gestures');
    document.title=document.querySelector('h1').textContent+' · '+tr('蒲瓜牌直播工具','Pugua Live');
    mount(root,en,true);
  }
  document.querySelector('.key-lang').onclick=()=>{en=!en;paint()};
  document.querySelector('.key-print').onclick=()=>window.print();
  paint();
}
if(typeof document!=='undefined'){
  const view=document.getElementById('shortcutsPage');
  if(view)standaloneKeys(view);
}
