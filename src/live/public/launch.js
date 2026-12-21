// A file opened from Explorer cannot connect to the read-only OBS event stream directly.
if (location.protocol === 'file:') {
  const message=document.getElementById('bootStatus');
  message.textContent='请完整解压，在 PuguaLive 文件夹中双击「蒲瓜牌直播工具.exe」。启动后也可用浏览器打开控制台。';
  const open=document.createElement('a');
  open.href='http://127.0.0.1:17860/';
  open.textContent='打开本地控制台 →';
  message.after(open);
}
