// A file opened from Explorer cannot connect to the read-only OBS event stream directly.
if (location.protocol === 'file:') {
  const message=document.getElementById('bootStatus');
  message.textContent='先在上一级文件夹双击 start.cmd。服务启动后，就可以进入控制台。';
  const open=document.createElement('a');
  open.href='http://127.0.0.1:17860/';
  open.textContent='打开本机控制台 →';
  message.after(open);
}
