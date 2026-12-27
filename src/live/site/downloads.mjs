// The public site can distribute new Windows releases independently of the
// frozen V4.3 editor. This file is never bundled into a desktop or scene ZIP.
export function installDesktopDownloads({file,bytes,github,repository}, {icons,controls,ui}){
  const {icon}=icons, {btn}=controls;
  const root=document.getElementById('studio'), modal=document.getElementById('modal');
  const picker=document.createElement('dialog');
  const local=location.protocol==='file:';
  const direct=(local?'https://cal.pugua.net/live/':'./')+'downloads/'+file;
  const note='网页版用于排版、试弹幕和预览。开播请下载 Windows 本地版。';
  const custom='定制包基于 V4.3，包含你的场景、预设和素材，仅在本机生成，请妥善保管。';
  Object.assign(globalThis.caEnglish,{
    '选择下载方式':'Choose a download source',
    '直链下载':'Direct download',
    '从本站直接下载 ZIP':'Get the ZIP from this site',
    'GitHub 下载':'Download from GitHub',
    '查看 GitHub 仓库':'View GitHub repository',
    '从 GitHub Releases 下载同一份 ZIP':'Get the same ZIP from GitHub Releases',
    '解压后运行，无需安装。':'Extract the ZIP and run the app. No installation needed.',
    '下载标准包':'Download the standard ZIP',
    [note]:'Use the web editor for layouts, test chat and previews. Download the Windows app to stream.',
    [custom]:'The custom V4.3 ZIP includes your scenes, presets and media. It is created on your device. Keep it private.'
  });
  picker.id='desktopDownload';
  picker.className='glass';
  picker.setAttribute('aria-labelledby','desktopDownloadTitle');
  picker.setAttribute('aria-describedby','desktopDownloadFile');
  picker.innerHTML=`
    <div class="dialog-title"><h2 id="desktopDownloadTitle">选择下载方式</h2>
      <button type="button" class="btn tool" aria-label="关闭" title="关闭">${icon('close')}</button></div>
    <div class="dialog-body">
      <div id="desktopDownloadFile"><b>${file}</b><span>Windows x64 · ${(bytes/1048576).toFixed(1)} MB</span></div>
      <a data-source="direct" href="${direct}" download="${file}" ${local?'target="_blank" rel="noopener noreferrer"':''} autofocus aria-labelledby="siteDownloadLabel">
        ${icon('download',22)}<span><b id="siteDownloadLabel">直链下载</b><small>从本站直接下载 ZIP</small></span>${icon('right',17)}
      </a>
      <a data-source="github" href="${github}" target="_blank" rel="noopener noreferrer" aria-labelledby="githubDownloadLabel">
        ${icon('link',22)}<span><b id="githubDownloadLabel">GitHub 下载</b><small>从 GitHub Releases 下载同一份 ZIP</small></span>${icon('pop',17)}
      </a>
      <div class="download-footer">
        <p>解压后运行，无需安装。</p>
        <a class="btn secondary" data-repository href="${repository}" target="_blank" rel="noopener noreferrer">
          <span>查看 GitHub 仓库</span>${icon('pop',15)}
        </a>
      </div>
    </div>`;
  document.body.append(picker);
  picker.querySelector('button').onclick=()=>picker.close();
  picker.addEventListener('click',e=>{
    if(e.target!==picker)return;
    const r=picker.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)picker.close();
  });
  // Give the picker its own modal so closing it restores focus and scroll
  // inside the setup guide, configuration menu or separate-output dialog.
  function button(style,glyph='download',text='下载本地版'){
    return btn('desktopDownload',glyph,text,style,text,'aria-haspopup="dialog" aria-controls="desktopDownload"');
  }
  function watch(element,render){
    new MutationObserver(render).observe(element,{childList:true});
    render();
  }
  function replaceButtons(parent){
    for(const old of parent.querySelectorAll('.live-callout > [data-act=obs],.part-actions > [data-act=obs]')){
      old.outerHTML=button(old.classList.contains('primary')?'primary':'secondary full');
    }
  }
  // Only observe the three view containers whose contents the V4.3 editor
  // replaces. Do not observe the stage, scene data or live chat feed.
  watch(root,()=>{
    const top=root.querySelector('.copy-group a.btn');
    if(!top||top.href!==ui.LIVE_DOWNLOAD_URL)return;
    top.outerHTML=button('primary','monitor');
    const info=root.querySelector('.edition-note-copy');
    info.querySelector('span').textContent=note;
    info.querySelector('a.btn.primary').outerHTML=button('primary');
    const panel=root.querySelector('#controls');
    watch(panel,()=>replaceButtons(panel));
  });
  watch(modal,()=>{
    replaceButtons(modal);
    const settings=modal.querySelector('.dialog-menu > [data-act=obs]');
    if(settings)settings.outerHTML=button('secondary full')+btn('obs','layers','生成带当前场景的定制 ZIP','secondary full');
    const standard=modal.querySelector('.guide-step a.btn.primary');
    if(!standard||standard.href!==ui.LIVE_DOWNLOAD_URL)return;
    const step=standard.closest('.guide-step'), box=step.querySelector('#carryDraft');
    const build=step.querySelector('[data-act=bundle]');
    if(!box||!build)return;
    const upgrade=box.closest('label').hidden;
    if(!upgrade)step.querySelector('h3').textContent='下载本地版';
    step.querySelector('.live-callout p').textContent=note;
    standard.outerHTML=button('primary full','download','下载标准包');
    // The old scene builder is independent of the standard release. Never
    // send personal media to either host or use it for an update download.
    box.closest('label').hidden=true;
    build.hidden=upgrade;
    const detail=step.querySelector('p.note');
    detail.hidden=upgrade;
    if(!upgrade){
      detail.textContent=custom;
      const restoreLabel=()=>{
        if(build.disabled)return;
        box.checked=true;
        const label='生成带当前场景的定制 ZIP';
        build.querySelector('span').textContent=label;
        build.title=label;build.setAttribute('aria-label',label);
      };
      new MutationObserver(restoreLabel).observe(build,{attributes:true,attributeFilter:['aria-busy']});
      restoreLabel();
    }
  });
  document.addEventListener('click',event=>{
    const trigger=event.target.closest('[data-act=desktopDownload]');
    if(!trigger||picker.open)return;
    // WebKit does not focus buttons on pointer clicks. Establish the
    // correct return point before opening a second modal over the guide.
    trigger.focus({preventScroll:true});
    picker.showModal();
  });
}
