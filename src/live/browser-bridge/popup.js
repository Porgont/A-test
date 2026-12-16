const el=id=>document.getElementById(id);
const show=text=>el('result').textContent=text;
const read=()=>chrome.storage.session.get(['active','last']);
async function reset(){
  const {active}=await read();
  if(active)await chrome.tabs.sendMessage(active.tabId,{type:'stop'}).catch(()=>{});
  await chrome.storage.session.remove(['active','last']);
}
read().then(({active,last})=>{
  if(active){
    el('key').value=active.port+':'+active.secret;
    show('已选择房间 '+active.room+'。'+(last?.note||'等待连接。'));
  }else show('当前未转发');
});
el('stop').onclick=async()=>{await reset();el('key').value='';show('已停止转发')};
el('go').onclick=async()=>{
  const code=el('key').value.trim().match(/^(\d{1,5}):([a-f0-9]{48})$/);
  if(!code||+code[1]>65535||+code[1]<1)return show('请复制完整的转发码。');
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const room=tab.url?.match(/^https:\/\/live\.bilibili\.com\/(?:blanc\/)?(\d+)(?:[/?#]|$)/)?.[1];
  if(!room)return show('请先打开一个 B 站直播间，再点击本扩展。');
  await reset();
  await chrome.storage.session.set({active:{tabId:tab.id,room,port:+code[1],secret:code[2]}});
  try{
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:['watch.js']});
    const result=await chrome.tabs.sendMessage(tab.id,{type:'start'});
    show(result?.note||'已启动，等待新弹幕。');
  }catch{
    await reset();show('请刷新直播间后重新启用。');
  }
};
