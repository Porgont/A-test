const el=id=>document.getElementById(id);
const show=text=>el('result').textContent=text;
const read=()=>chrome.storage.session.get(['active','last']);
const access={origins:['https://live.bilibili.com/*']};
async function listRooms(){
  const tabs=await chrome.tabs.query({url:access.origins});
  const select=el('roomTab');
  select.replaceChildren(new Option('当前标签页',''));
  let count=0;
  for(const tab of tabs){
    const room=liveRoomId(tab.url);
    if(!room||!Number.isInteger(tab.id))continue;
    const option=new Option('房间 '+room+(tab.active?' · 当前':''),String(tab.id));
    option.dataset.room=room;
    select.append(option);count++;
  }
  if(!count)return show('没有找到直播间。请用同一个浏览器打开 live.bilibili.com 的直播间，再点「选择直播间」。');
  select.selectedIndex=count===1?1:0;
  show(count===1?'已找到直播间，请确认房间号后开始转发。':'找到 '+count+' 个直播间。请先在下拉框中选定一个。');
}
el('choose').onclick=async()=>{
  try{
    if(!await chrome.permissions.request(access))return show('没有获得查看直播页的权限。也可以切到 B 站直播间，在那个标签页点扩展图标。');
    await listRooms();
  }catch{show('请切换到直播间标签页，点浏览器工具栏的蒲瓜扩展后再试。')}
};
chrome.tabs.query({active:true,currentWindow:true}).then(([tab])=>{
  const room=liveRoomId(tab?.url);
  if(room)el('roomTab').options[0].textContent='当前房间 '+room;
}).catch(()=>{});
async function reset(){
  const {active}=await read();
  if(active)await chrome.tabs.sendMessage(active.tabId,{type:'stop'}).catch(()=>{});
  await chrome.storage.session.remove(['active','last']);
}
const status=(active,last)=>{
  const note=!last?'等待连接。':Date.now()-last.at>45000?'长时间未收到网页回应，请重新点击「转发此房间」。':last.note;
  show('房间 '+active.room+' · 已转发 '+(last?.total||0)+' 条。'+note);
};
read().then(({active,last})=>{
  if(active){
    el('key').value=active.port+':'+active.secret;
    status(active,last);
  }else show('当前未转发');
});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='session'&&changes.last?.newValue)read().then(({active,last})=>{if(active)status(active,last)});
});
el('stop').onclick=async()=>{await reset();el('key').value='';show('已停止转发')};
el('go').onclick=async()=>{
  const code=el('key').value.trim().match(/^(\d{1,5}):([a-f0-9]{48})$/);
  if(!code||+code[1]>65535||+code[1]<1)return show('请复制完整的转发码。');
  const selector=el('roomTab'),chosen=selector.selectedOptions[0];
  const tab=selector.value?await chrome.tabs.get(+selector.value).catch(()=>null):
    (await chrome.tabs.query({active:true,currentWindow:true}))[0];
  const room=liveRoomId(tab?.url);
  if(!room){
    if(selector.value)return show('这个标签页已关闭或已离开直播间，请重新选择。');
    if(await chrome.permissions.contains(access))return listRooms();
    el('choose').focus();return show('当前标签页没有可读取的直播间。点上方「选择直播间」从其他标签页选取，或切到 B 站直播间后再点扩展图标。');
  }
  if(selector.value&&chosen.dataset.room!==room)return show('房间已变化，请重新选择直播间。');
  el('go').disabled=true;show('正在检查聊天区和本地版…');
  try{
    await reset();
    const active={tabId:tab.id,room,port:+code[1],secret:code[2],session:crypto.randomUUID()};
    await chrome.storage.session.set({active});
    await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},files:['faces.js'],world:'MAIN'}).catch(()=>{});
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:['reader.js','watch.js']});
    const result=await chrome.tabs.sendMessage(tab.id,{type:'start',session:active.session,history:el('history').checked},{frameId:0});
    if(!result?.note)throw Error();
    status(active,result);
  }catch{
    await reset();show('无法读取直播间，请刷新页面，允许扩展在这个标签页运行后重试。');
  }finally{el('go').disabled=false}
};
