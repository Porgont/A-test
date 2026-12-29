/* 网页版 PS 内置使用教程：分页介绍、快速切换（顶部/侧边章节 + 上一页/下一页 + 左右方向键） */
(function(){
  const tourKey="conium.ps.modes-tour.v1";
  let stopTour=null;
  function startTour(replay=false){
    const app=document.getElementById("ps-app"),button=document.getElementById("ps-mode-btn");
    if(!button||stopTour||document.querySelector("dialog[open]"))return;
    if(!replay){
      try{if(localStorage.getItem(tourKey)==="1")return}catch{}
      if(!app.classList.contains("is-empty"))return;
    }
    const menu=app.querySelector(".ps-menu-drop");
    if(!menu||!button.getClientRects().length)return;
    const root=document.createElement("div");
    root.id="ps-mode-tour";
    root.innerHTML=`<div class="ps-tour-ring" aria-hidden="true"></div>
      <aside role="dialog" aria-labelledby="ps-tour-title" aria-describedby="ps-tour-detail">
        <div class="ps-tour-head"><span>Conium Acid Studio</span><span id="ps-tour-step"></span></div>
        <div aria-live="polite"><h2 id="ps-tour-title"></h2><p id="ps-tour-detail"></p></div>
        <footer><button type="button" class="ps-btn" data-skip>跳过</button><button type="button" class="ps-btn primary" data-next></button></footer>
      </aside>`;
    const ring=root.firstElementChild,card=root.lastElementChild,next=root.querySelector("[data-next]");
    const skip=root.querySelector("[data-skip]"),abort=new AbortController(),signal=abort.signal;
    let target=button,frame=0;
    const modeOpen=()=>menu.dataset.activeMenu==="mode"&&!menu.hidden;
    function finish(close=false){
      if(signal.aborted)return;
      abort.abort();cancelAnimationFrame(frame);observer.disconnect();resizeObserver.disconnect();
      root.remove();button.removeAttribute("aria-describedby");stopTour=null;
      if(close&&modeOpen())button.click();
      try{localStorage.setItem(tourKey,"1")}catch{}
    }
    function place(){
      frame=0;
      const rect=target.getBoundingClientRect();
      if(!rect.width||!rect.height||target===menu&&!modeOpen()){finish();return}
      const w=innerWidth,h=innerHeight,space=12,x=Math.max(3,rect.left-4),y=Math.max(3,rect.top-4);
      const right=Math.min(w-3,rect.right+4),bottom=Math.min(h-3,rect.bottom+4);
      Object.assign(ring.style,{left:x+"px",top:y+"px",width:right-x+"px",height:bottom-y+"px"});
      const cw=card.offsetWidth;
      const beside=target===menu&&w-right>cw+space*2;
      const left=beside?right+space:Math.max(space,Math.min(x,w-cw-space));
      const top=beside?y:bottom+space;
      Object.assign(card.style,{left:left+"px",top:top+"px",maxHeight:Math.max(60,h-top-space)+"px"});
    }
    function queue(){if(!frame)frame=requestAnimationFrame(place)}
    function show(second){
      target=second?menu:button;
      root.querySelector("#ps-tour-step").textContent=second?"2 / 2":"1 / 2";
      root.querySelector("#ps-tour-title").textContent=second?"选一个模式开始吧":"点这里切换工作模式";
      root.querySelector("#ps-tour-detail").textContent=second?"普通模式修图、加文字，绘画模式用笔画画，摄影模式整理照片、批量调色。以后随时都能从「模式」切换。":"同一个 Studio 可以修图、画画和调色。点一下亮起来的「模式」，看看三种工作界面。";
      skip.hidden=second;next.textContent=second?"知道了":"看看三种模式";
      place();
    }
    const observer=new MutationObserver(()=>{
      if(modeOpen()&&target!==menu)show(true);
      else if(!modeOpen()&&(target===menu||!menu.hidden))finish();
      else queue();
    });
    const resizeObserver=new ResizeObserver(queue);
    stopTour=finish;
    app.append(root);
    button.setAttribute("aria-describedby","ps-tour-detail");
    observer.observe(menu,{attributes:true,attributeFilter:["hidden","data-active-menu"]});
    resizeObserver.observe(button);resizeObserver.observe(menu);resizeObserver.observe(card);
    show(false);
    skip.onclick=()=>finish(true);
    next.onclick=()=>{if(target===button)button.click();else finish(true)};
    document.addEventListener("pointerdown",e=>{
      if(!root.contains(e.target)&&!button.contains(e.target)&&!menu.contains(e.target))finish();
    },{capture:true,signal});
    window.addEventListener("keydown",e=>{
      if(e.key==="Escape"){e.stopImmediatePropagation();e.preventDefault();finish(true)}
      else if(!["Tab","Enter"," ","Shift"].includes(e.key)&&!root.contains(e.target))finish();
    },{capture:true,signal});
    menu.addEventListener("animationend",queue,{signal});
    window.addEventListener("resize",queue,{signal});
    document.addEventListener("scroll",queue,{capture:true,signal});
    if(replay)next.focus({preventScroll:true});
  }
  function init(){
    if(document.getElementById("ps-guide-dialog"))return;

    const pages=[
      {
        id:"start",
        label:"快速上手",
        html:`
          <h2>欢迎使用 Conium Acid Studio</h2>
          <p class="ps-guide-lead">在浏览器里修图、绘画、给 RAW 照片调色。图片、PSD 和 PSB 文件都在这台设备上处理，无需安装软件或注册账号。</p>
          <div class="ps-guide-chips">
            <span>三种模式</span><span>本地处理</span><span>分层 PSD / PSB</span><span>文字变形</span><span>参数滤镜</span><span>手机可用</span>
          </div>
          <h3>三种模式，一套画布</h3>
          <div class="ps-guide-grid">
            <div class="ps-guide-card"><h4>普通模式 · Photoshop 式修图</h4><p>打开图片、PSD 或 PSB 后默认进入普通模式。这里可以编辑图层和蒙版、抠图、变形文字、应用滤镜，也能导出分层文件。点顶部「模式」可以随时切换。</p></div>
            <div class="ps-guide-card"><h4>绘画模式 · Procreate 式绘画</h4><p>从首页点「新建绘画」，或在顶部「模式」中选择。专注画布：画笔库、侧边大小/不透明度滑条、笔压、手势撤销重做、动画协助和参考图，适合手绘、插画和在照片上直接画。</p></div>
            <div class="ps-guide-card"><h4>摄影模式 · Lightroom 式调色</h4><p>从首页进入，或在顶部「模式」中选择。按图库选片、星级标记、预设、光线/颜色/曲线调整、参数同步和批量导出，适合成组整理和调色照片。</p></div>
          </div>
          <p class="ps-guide-tip">三种模式共用同一份文档、图层和撤销记录，顶部「模式」菜单可以随时切换；下面先按最常用的普通模式走一遍。</p>
          <h3>普通模式：第一次修图 5 步走</h3>
          <ol class="ps-guide-steps">
            <li><b>打开素材</b> 点顶部「打开」选本地图片、PSD 或 PSB，或直接把文件拖进窗口。也可以按 <kbd>Ctrl</kbd>+<kbd>V</kbd> 粘贴截图为新图层。</li>
            <li><b>选中要改的地方</b>：左侧选框、套索、魔棒或快速选择，圈出需要处理的区域。</li>
            <li><b>修改画面</b>：用画笔、橡皮、仿制图章、污点修复直接画；或在右侧「调整」里加一个色相/饱和度、曲线等调整图层。</li>
            <li><b>加字做效果</b>：选文字工具在画布上点击输入，在顶部文字栏换字体、字号、颜色，点 <b>T⚡</b> 套样式预设。</li>
            <li><b>保存成果</b> 点右上角「导出」保存 PNG 或 JPG。想保留图层，可另存为 PSD、PSB 或 Studio 工程文件。</li>
          </ol>
          <h3>普通模式界面</h3>
          <div class="ps-guide-grid">
            <div class="ps-guide-card"><h4>顶部菜单栏</h4><p>文件、编辑、图像、图层、文字、选择、滤镜、视图、窗口、帮助；下方一行是当前工具的选项栏。</p></div>
            <div class="ps-guide-card"><h4>左侧工具栏</h4><p>移动、选区、裁剪、画笔、修复、渐变、形状、钢笔、文字、吸管、抓手、缩放等；带小三角的工具可以长按展开子工具。</p></div>
            <div class="ps-guide-card"><h4>中间画布</h4><p>标尺、滚动条和底部缩放条；抓手工具拖动画布，空格/滚轮或底部按钮调整视图。</p></div>
            <div class="ps-guide-card"><h4>右侧面板</h4><p>拖动侧栏左边缘调整宽度，双击恢复。把标签拖到画布上成为浮窗，拖到另一个标题栏可并组。在「窗口」里找回已关闭的面板，或用「工作区」保存当前布局。</p></div>
          </div>
          <p class="ps-guide-tip">提示：左上角「教程」按钮随时可以回到这里；「帮助」菜单里也有本教程入口。</p>
        `
      },
      {
        id:"features",
        label:"功能亮点",
        html:`
          <h2>功能亮点</h2>
          <p class="ps-guide-lead">一套网页创作工作室，三种模式各司其职：普通模式负责 Photoshop 式分层修图，绘画模式负责 Procreate 式手绘，摄影模式负责 Lightroom 式选片与调色；共用文档、图层和撤销记录。</p>
          <div class="ps-guide-grid ps-guide-grid-2">
            <div class="ps-guide-card"><h4>真正的图层体系</h4><p>图层、图层组、蒙版、剪贴蒙版、混合模式、不透明度、锁定、复制、合并、拖拽排序。</p></div>
            <div class="ps-guide-card"><h4>PSD 与 PSB</h4><p>可打开和导出 8 位、16 位 RGB 分层文件。文档过大时，可从合成图缩小整图，或框选一块按原尺寸打开。</p></div>
            <div class="ps-guide-card"><h4>仿 PS 界面</h4><p>顶部菜单、左侧工具栏、右侧面板、每个工具的专属选项栏；文字栏与自由变换栏按 Photoshop 布局重做。</p></div>
            <div class="ps-guide-card"><h4>完整工具集</h4><p>选框、套索、魔棒、快速选择、裁剪、画笔、铅笔、颜色替换、混合器画笔、橡皮、仿制图章、污点修复、修补、历史记录画笔、油漆桶、渐变、形状、钢笔、文字、吸管、抓手、缩放。</p></div>
            <div class="ps-guide-card"><h4>文字排版</h4><p>横排/直排、字体搜索、在线字体下载并缓存、导入本地字体、字体样式/字号/对齐/颜色、样式预设、文字变形、字符与段落选项。</p></div>
            <div class="ps-guide-card"><h4>自由变换与变形</h4><p>九宫格参考点、X/Y、W/H、锁链、角度、斜切、插值；17 种 Warp 变形样式、3×3/4×4/5×5 网格、拖拽控制点、扭曲与透视。</p></div>
            <div class="ps-guide-card"><h4>滤镜与实时预览</h4><p>在滤镜库比较十类滤镜的缩略图。液化可冻结局部，消失点可在透视平面中绘画或仿制。</p></div>
            <div class="ps-guide-card"><h4>非破坏调整图层</h4><p>色阶、曲线、亮度/对比度、曝光度、色相/饱和度、色彩平衡、照片滤镜、渐变映射、阈值、海报化、去色、反相。</p></div>
            <div class="ps-guide-card"><h4>图层样式</h4><p>描边、投影、外发光、内阴影、内发光、颜色叠加、渐变叠加；带实时预览和「预览」开关。</p></div>
            <div class="ps-guide-card"><h4>智能对象</h4><p>转换为智能对象、编辑智能对象内容、置入外部图片/PSD；缩放旋转变形后可继续回改内部内容。</p></div>
            <div class="ps-guide-card"><h4>通道与路径</h4><p>图层面板旁可切到通道与路径，配合钢笔、选区存储和蒙版做更细的控制。</p></div>
            <div class="ps-guide-card"><h4>移动端优化</h4><p>在工具栏空白处或按钮上横滑可以滚动。在数字框上左右拖动可调整数值，轻点可输入。滑杆会直接跟随手指。</p></div>
          </div>
        `
      },
      {
        id:"photo",
        label:"整理与选片",
        html:`
          <h2>用摄影模式整理一组照片</h2>
          <p class="ps-guide-lead">打开「模式」选「摄影模式」，或从首页进入。先点「试用四张示例图」就能练习。示例图和个人图库分开，刷新后不保存示例调整。</p>
          <h3>从选片到导出</h3>
          <ol class="ps-guide-steps">
            <li>导入照片或拖入文件夹。按 G 查看网格，按 D 回到单张，用方向键切换。按 P 留用、X 淘汰、U 取消标记，按 0 到 5 设置星级。</li>
            <li>从左侧套用调色预设，再调整光线、颜色、色调曲线和细节。双击滑条恢复默认值，按 Y 拖动分界线对比原片。按 R 裁剪，回车确认。</li>
            <li>先选参考照片，再勾选其他照片或按 Ctrl 多选。点「同步」复制当前调整，旁边的箭头可选择参数，默认保留各自的镜头和构图。</li>
            <li>用「转到普通模式」打开调色后的副本，原片和参数保留在图库。JPEG、PNG 和 WebP 默认沿用原格式。RAW 等格式会转为 PNG 副本。</li>
          </ol>
          <p class="ps-guide-tip">浏览器只在本机存储图库。清理浏览器数据、更换设备或移动离线页面前，请保留自己的原文件并导出成片。关闭图库保存后，新导入的照片仅留在当前页面。</p>
        `
      },
      {
        id:"drawing",
        label:"开始第一笔",
        html:`
          <h2>进入绘画模式</h2>
          <p class="ps-guide-lead">从首页点「新建绘画」，或在文档顶部打开「模式」，选择「绘画模式」。需要完整工具时在同一菜单选「普通模式」。两种模式共用文档、图层和撤销记录。</p>
          <h3>开始第一笔</h3>
          <ol class="ps-guide-steps">
            <li>在照片上画之前，先点底部图层名旁的加号新建空白图层。可以单独擦除笔迹，也能隐藏这一层查看原图。</li>
            <li>点画笔，再点一次打开画笔库。选「工作室画笔」，在画布上从轻到重画一笔。底部会显示实际笔压，压得越重，线条越粗。</li>
            <li>上方滑条调大小，下方调不透明度或混合器流量。轻点中间的方键取色，双击在画笔和橡皮擦之间切换，长按打开速选菜单。</li>
            <li>点右上角的色盘换颜色。打开图层后，点图层名右侧的 N 调整不透明度和混合模式，点复选框控制显隐。点标题旁的更多按钮使用完整图层操作。</li>
          </ol>
          <h3>悬停和定位</h3>
          <p>在支持悬停的设备上，笔尖靠近画布会显示轮廓，落笔后隐藏。在扳手的「偏好设置 → 高级光标设置」中，可以选固定小圆圈，也能让光标在绘画时保持显示。</p>
          <p>左侧大小滑条会按当前缩放预览笔迹。压感笔刷使用最近一次笔压估算大小，轻压和重压的笔迹会不同。</p>
          <h3>选区、变换和回放</h3>
          <p>点顶部的选区图标，用笔或手指选出范围。选自动时可左右拖动改变阈值。点箭头进行等比缩放、扭曲或弯曲。勾号确认，叉号取消。</p>
          <p>打开扳手，在「画布」里切换动画协助、页面辅助或参考图。「视频」只记录完成的画布操作。换文档或退出绘画前请先导出录像。</p>
          <h3>手势与笔压</h3>
          <p>双指捏合可缩放和旋转，双指轻点撤销，三指轻点重做。打开扳手的「偏好设置」可切换手指和鼠标绘画。进入「手势控制」可调整触摸操作和长按延迟。</p>
          <p>在兼容的 iPad 客户端中，双击笔杆切换画笔和橡皮擦，轻捏 Apple Pencil Pro 打开速选菜单。网页里可双击或长按侧栏方键。点速选菜单中央可改六个操作，在「侧栏与笔杆快捷键」中可重新分配手势。</p>
          <p>笔尖长按画布，滑到工具上抬笔就能切换。也可以直接抬笔，再轻点工具。</p>
          <p>在「偏好设置 → 压力与平滑度」中调整稳定性、动作过滤与笔尖跟随。点曲线添加控制点，向上拖会让相同笔压产生更强响应。选中中间的控制点可删除，点「全部重置」恢复默认。</p>
          <p class="ps-guide-tip">如果数位板拖动画布，先看底部的输入提示。显示「鼠标平移」时，打开扳手 → 偏好设置 → 数位板兼容模式，就能用鼠标信号落笔，同时保留单指平移。要直接用手指画画，关闭「仅数位板/触控笔可绘制」。</p>
          <p>笔压总是固定？按 F5 试画，检查「形状动态」的大小控制是否选了「钢笔压力」。如果驱动只发送固定的鼠标信号，请检查数位板驱动的 Windows Ink 设置，再重新打开浏览器。</p>
          <p>点「操作 → 帮助 → 画笔设置」，或按 F5，试笔区不会改动画布。形状动态控制笔压与粗细，传递控制笔压与浓淡。点锁图标可以在换笔时保留一组设置。</p>
          <h3>导入和备份画笔</h3>
          <p>画笔库支持 ABR、PNG、JPG、WebP 和本工具的画笔包。ABR 主要读取笔尖和基础参数。透明图按透明度取样，白底图取深色区域。也可以用「编辑 → 定义画笔预设」从当前图层或选区取样。</p>
          <p>自建画笔和设置保存在当前浏览器中。清除站点数据或换设备前，在画笔菜单中选「导出所有自定义画笔」，以后可以用「导入画笔」恢复。要保留可编辑图层，请另外保存工程。</p>
        `
      },
      {
        id:"paint",
        label:"图层与工具",
        html:`
          <h2>图层、选区与修图</h2>
          <h3>图层与蒙版</h3>
          <p>图层面板支持新建、复制（<kbd>Ctrl</kbd>+<kbd>J</kbd>）、删除、重命名、显示/隐藏、拖拽排序、置顶/置底（<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>]</kbd> / <kbd>[</kbd>）、编组（<kbd>Ctrl</kbd>+<kbd>G</kbd>）、取消编组（<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>G</kbd>）、不透明度、混合模式、锁定和剪贴蒙版（<kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>G</kbd>）。</p>
          <p><b>图层蒙版</b>的规则和 Photoshop 一样：选中蒙版缩略图后，<b>黑色画笔隐藏、白色画笔恢复、灰色半透明</b>，不破坏原图，适合抠图和边缘过渡。<b>剪贴蒙版</b>可把上层内容限制在下层形状范围内，常用于给文字或形状内部填图。</p>
          <h3>可编辑形状</h3>
          <p>按 <kbd>U</kbd> 拖出形状，或点一下画布输入精确尺寸。按住 Shift 绘制正方形或正圆，按住 Alt 从中心绘制。新形状会自动选中，顶部选项栏和「属性 → 外观」会同步更新填充、描边和圆角。点开圆角旁的锁链可分别修改四角。</p>
          <p>旧版工程如果只保存了像素，无法恢复原来的形状参数。用新版本创建的智能形状可随时换色，建议用工程 JSON 保留可编辑内容。</p>
          <h3>用形状做局部模糊</h3>
          <ol class="ps-guide-steps">
            <li>从下到上依次放置原图、矩形、原图副本。选中最上方的副本，应用「滤镜 → 模糊 → 高斯模糊」。</li>
            <li>选中副本，按 <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>G</kbd>，也可以按住 Alt 点击副本和形状之间的分界线。副本缩进并出现箭头后，模糊只会显示在形状覆盖的位置。</li>
            <li>选中矩形，按 <kbd>V</kbd> 拖动。若要让模糊跟着矩形的位置取景，请保持副本和矩形没有链接。要移除剪贴，再次按住 Alt 点击两层分界线。</li>
          </ol>
          <p>在图层面板拖动图层可以排序，按住 Alt 拖动会复制。拖动 <b>fx</b> 到其他图层会移交样式，按住 Alt 拖动则保留原图层的样式。</p>
          <p class="ps-guide-tip">在「编辑 → 首选项 → 性能」切换 GPU 加速。兼容的设备使用 WebGL 2 加速笔触、图层拖动和变形预览。复杂笔刷可由 CPU 生成局部笔迹，再交给 GPU 合成。最终变形按原分辨率计算，设备不支持时自动使用 Canvas 2D。</p>
          <h3>选区与抠图</h3>
          <ul class="ps-guide-list">
            <li><b>矩形 / 椭圆选框</b>：拖出规则选区，适合局部调整和取块。</li>
            <li><b>套索</b>：手绘自由选区。</li>
            <li><b>魔棒 / 快速选择</b>：按颜色或涂抹自动生长选区，适合纯色背景和简单主体。</li>
            <li><b>选择并遮住</b>：对发丝、毛绒、半透明边缘进一步优化。</li>
            <li>选区可以反相、取消选择（<kbd>Ctrl</kbd>+<kbd>D</kbd>）、存为通道；有选区时滤镜、调整、画笔等只作用于选区内。</li>
          </ul>
          <h3>绘画与修复</h3>
          <p>画笔、铅笔、颜色替换、混合器画笔、橡皮擦、仿制图章、污点修复画笔、修补、历史记录画笔、油漆桶、渐变都在左侧工具栏，参数在顶部选项栏调整。</p>
          <div class="ps-guide-grid">
            <div class="ps-guide-card"><h4>画笔组</h4><p>大小、硬度、流量、不透明度、平滑、混合模式；可调画笔设置面板。</p></div>
            <div class="ps-guide-card"><h4>修复组</h4><p>仿制图章去水印、污点修复去痘印杂物、修补工具圈选后拖到干净区域取样。</p></div>
            <div class="ps-guide-card"><h4>历史记录画笔</h4><p>把局部刷回历史状态，适合局部磨皮或局部还原。</p></div>
            <div class="ps-guide-card"><h4>渐变与填充</h4><p>渐变编辑器支持自定义色标与方向；油漆桶快速填充相似颜色区域。</p></div>
          </div>
          <h3>调色与图层样式</h3>
          <p><b>调整图层</b>：色阶（<kbd>Ctrl</kbd>+<kbd>L</kbd>）、曲线（<kbd>Ctrl</kbd>+<kbd>M</kbd>）、亮度/对比度、曝光度、色相/饱和度（<kbd>Ctrl</kbd>+<kbd>U</kbd>）、色彩平衡、照片滤镜、渐变映射、阈值、海报化、去色（<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd>）、反相（<kbd>Ctrl</kbd>+<kbd>I</kbd>）。随时能改参数、随时关掉。</p>
          <p><b>图层样式</b>：选中图层点图层面板底部 <b>fx</b>，支持描边、投影、外发光、内阴影、内发光、颜色叠加、渐变叠加，可实时预览或勾选「预览」开关，也能一键清除全部样式。</p>
          <p class="ps-guide-tip">修人物或产品图时，先复制一层留底，或给图层加蒙版再局部涂抹，随时可以撤回和调整。</p>
        `
      },
      {
        id:"text",
        label:"文字与变形",
        html:`
          <h2>文字工具与自由变换</h2>
          <h3>文字工具</h3>
          <p>选文字工具后在画布上点击（或拖出文本框）即可输入，顶部是仿 Photoshop 的单行文字选项栏：</p>
          <ul class="ps-guide-list">
            <li><b>文字方向</b>：切换横排/直排文字。</li>
            <li><b>字体选择器</b>：搜索字体；可在列表里下载在线字体并缓存到浏览器，也可点「导入字体」选择本地 <b>.ttf / .otf / .woff / .woff2</b> 文件。</li>
            <li>在顶部或浮动文字栏的字体旁选择字重。选中文字时只改选中内容。行距和字距可以直接输入，也可点右侧箭头选择预设或「自动」。自动行距为字号的 125%，自动字距不增加额外间隔。</li>
            <li><b>T⚡ 样式预设</b>：大标题、副标题、正文说明、霓虹标题、粗描边字等一键套用。</li>
            <li>点文字栏的弧形 T，或在浮动栏选「… → 创建文字变形」，直接进入变形网格。可套用样式、拖动控制点，再回到文字工具改字。</li>
            <li><b>字符 / 段落弹层</b>：斜体、下划线、删除线、行距、字距、英文旋转、导入字体。</li>
          </ul>
          <p>输入完点顶部 <b>✓</b> 确认，点 <b>⊘</b> 取消。之后双击文字图层或在画布上点文字可以重新编辑；文字打完也能直接进自由变换。</p>
          <h3>自由变换</h3>
          <p>入口：移动工具选项栏的「自由变换」按钮，或快捷键 <kbd>Ctrl</kbd>+<kbd>T</kbd>。顶部栏包含：</p>
          <ul class="ps-guide-list">
            <li>九宫格<b>参考点</b>：决定缩放、旋转、斜切围绕哪个点。</li>
            <li><b>X / Y</b> 位置、<b>W / H</b> 尺寸、<b>锁链</b> 等比联动。</li>
            <li><b>∠ 旋转</b>、<b>H / V 斜切</b>、<b>插值</b>（邻近、两次线性、两次立方、两次立方较平滑、两次立方较锐利）。</li>
            <li>参数组末尾依次是<b>变形切换</b>、取消 <b>⊘</b> 和确认 <b>✓</b>。窄屏下横滑调整参数时也可以直接点确认。</li>
          </ul>
          <h3>变形（Warp）</h3>
          <p>在「编辑 → 变换 → 变形」打开，或点自由变换参数组末尾的网格图标。切回自由变换会保留当前变形。</p>
          <div class="ps-guide-grid">
            <div class="ps-guide-card"><h4>17 种变形样式</h4><p>自定、扇形、下弧、上弧、拱形、凸起、贝壳、花冠、旗帜、波浪、鱼形、增加、鱼眼、膨胀、挤压、扭转、圆柱体。</p></div>
            <div class="ps-guide-card"><h4>网格与控制点</h4><p>选「自定」后可以设置不同行列数。拖动交点、控制柄或网格内的区域调整曲面。Shift 点选或框选多个锚点，Alt 点击切换控制柄联动。</p></div>
            <div class="ps-guide-card"><h4>数值控制</h4><p>预设可调弯曲程度、水平与垂直扭曲、方向。点齿轮调网格的显示方式、颜色、不透明度和密度。</p></div>
            <div class="ps-guide-card"><h4>扭曲与透视</h4><p>右键菜单可切到「扭曲」「透视」「自由变换」「变形」；扭曲/透视拖四角控制点。</p></div>
          </div>
          <p>按住 <kbd>Ctrl</kbd> 点击网格内部可交叉分割，在线条附近点击可单向分割。也可以先点选项栏的分割图标，再点画面指定位置。选中分割线按 <kbd>Delete</kbd> 删除，选中交点时会同时删除经过它的内部横线和竖线。</p>
          <p class="ps-guide-tip">按 <kbd>Ctrl</kbd>+<kbd>Z</kbd> 撤销变形步骤，按 <kbd>Esc</kbd> 取消，按 <kbd>Enter</kbd> 确认。单个文字图层会保留文字和网格。再次进入变形可继续修改或重置。保存可编辑工程可以保留这些数据。</p>
        `
      },
      {
        id:"filter",
        label:"滤镜与调色",
        html:`
          <h2>滤镜、调整与导出</h2>
          <h3>用本地照片调整画面</h3>
          <ul class="ps-guide-list">
            <li>JPG、PNG 打开后，选中照片图层，再点「滤镜 → Camera Raw 滤镜」。选「100%」检查噪点，拖动画面查看细节，用「对比」拖动分界线。</li>
            <li>直接打开 ARW 或 DNG 会进入 RAW 显影。使用相机白平衡，输出 sRGB 8 位图像。大文件可以改用半尺寸解码，原始文件保持不变。</li>
            <li>镜头校正可匹配部分索尼 E、FE 镜头。确认镜头和焦距后再启用，避免重复校正。没有匹配时，仍能手动调整畸变、暗角和色差。</li>
            <li>降噪使用本地算法。先转成智能对象，之后就能在智能滤镜里重新调节。</li>
          </ul>
          <h3>滤镜（带实时预览）</h3>
          <p>打开「滤镜 → 滤镜库」对比缩略图，选中效果后调参数。想保留修改余地，先使用「转换为智能滤镜」。双击智能滤镜可以重新调整参数。</p>
          <p>液化时先冻结要保护的区域，再拖动画面。用消失点修图时，按顺序点出平面的四角，按住 Alt 取样，再沿平面仿制。</p>
          <ul class="ps-guide-list">
            <li><b>模糊</b>：高斯模糊、动感模糊、径向模糊、径向模糊（旋转）、方框模糊。</li>
            <li>模糊画廊可选场景、光圈、移轴、路径或旋转模糊。</li>
            <li>视频滤镜提供 NTSC 颜色和逐行处理。</li>
            <li><b>锐化</b>：USM 锐化、智能锐化、锐化。</li>
            <li><b>杂色</b>：添加杂色、蒙尘与划痕、中间值、减少杂色。</li>
            <li><b>扭曲</b>：波纹、挤压、球面化、旋转扭曲、波浪。</li>
            <li><b>像素化</b>：马赛克、彩色半调、点状化。</li>
            <li><b>风格化</b>：查找边缘、浮雕效果、曝光过度、风。</li>
            <li><b>渲染</b>：云彩、分层云彩、镜头光晕。</li>
            <li><b>其他</b>：高反差保留、最大值、最小值、位移。</li>
          </ul>
          <h3>批量处理文件</h3>
          <p>点「窗口 → 动作」或按 Alt+F9 可以逐步启用或跳过操作。这里与批处理共用已保存的动作。</p>
          <p>在「文件 → 自动 → 批处理」选择本机文件、文件夹或打开的文档。按执行顺序添加操作，用第一张图检查效果，再选输出格式和文件名。处理结果可下载为 ZIP，支持目录授权的浏览器还可输出到文件夹。</p>
          <p>只想转换格式和限制尺寸时，打开「文件 → 脚本 → 图像处理器」。批量输出的 PSD 是合并后的 8 位图像。需要保留图层时请从编辑器单独导出。</p>
          <h3>滤镜参数</h3>
          <div class="ps-guide-grid">
            <div class="ps-guide-card"><h4>减少杂色</h4><p>基本/高级、强度、保留细节、减少彩色杂色、锐化细节；高级模式分 R/G/B 通道，支持保存预设。</p></div>
            <div class="ps-guide-card"><h4>动感模糊</h4><p>角度盘 + 距离，适合拉出速度感或背景虚化。</p></div>
            <div class="ps-guide-card"><h4>挤压 / 波纹</h4><p>挤压数量百分比；波纹数量 + 大小（小/中/大）。</p></div>
            <div class="ps-guide-card"><h4>波浪</h4><p>生成器数、波形（正弦/三角形/方形）、波长、波幅、水平/垂直比例、未定义区域、随机化。</p></div>
          </div>
          <p class="ps-guide-tip">预览会先按较小尺寸计算保证流畅，点「确定」后按实际尺寸应用到当前图层或选区内；大图的波浪、云彩、动感模糊需要一点计算时间。</p>
          <h3>保存与导出</h3>
          <ul class="ps-guide-list">
            <li><b>存储 / 存储为</b> 授权写入后，8 位 PSD 可以按 <kbd>Ctrl</kbd>+<kbd>S</kbd> 存回原文件。16 位 PSD 和 PSB 默认下载副本。用 <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> 另存为。</li>
            <li>右上角「导出」和「文件 → 导出为」打开同一窗口。拖动预览查看细节，选「双联对照」比较。左下角「保存可编辑工程」可选择工程文件、分层 PSD 或 PSB。</li>
            <li>在「图像 → 模式」切换颜色模式与位深。位图和索引颜色需要合并图层。编辑预览按 8 位处理，切换到更高位深不会恢复已丢失的细节。CMYK 使用通用换算，印前请另做 ICC 校色。</li>
            <li><b>PSD 与 PSB</b> 支持 RGB 格式。未改动的 16 位通道数据会尽量保留，画笔和滤镜改动的部分按 8 位精度处理。原文件中部分文字、图层样式和智能对象只能预览。</li>
          </ul>
          <h3>打开大型文档</h3>
          <p>分层编辑的单边上限为 16,384 像素，总计不超过 6,400 万像素。图层和蒙版较多时，也可能提前达到内存上限。此时可打开单图层副本，原文件保持不变。</p>
          <p>只看全图可以选「等比缩小整张图像」。要保留原始像素，选「按原尺寸截取区域」，点按或拖动预览定位，再输入宽高。副本最多 1,600 万像素。若找不到合成图，请先在 Photoshop 里开启最大兼容性并另存。</p>
          <h3>智能对象、钢笔、通道与路径</h3>
          <p>图层转换为智能对象后，编辑内部画布会同步更新链接副本。通过「置入嵌入对象」也可以把图片或 PSD 放进当前文档。</p>
          <p>在「窗口 → 通道」点红、绿或蓝，灰度图中越亮的位置代表该通道的值越高。点通道名称选择编辑对象，点眼睛控制显示。切回 RGB 可查看合成颜色。</p>
          <p>长按钢笔可切换自由钢笔、弯度钢笔和增删、转换锚点工具。黑箭头移动整条路径，白箭头可单独调整锚点和方向线。</p>
          <h3>窗口与工作区</h3>
          <p>在「窗口 → 排列」中并排查看文档。要同时看整体和局部，先为当前文档新建窗口，再放大其中一格。两个视图共享图层和历史记录。</p>
          <p>用「窗口 → 工作区」切换布局或保存自己的工作区。保存时可一起记录快捷键和菜单，锁定后可避免误拖面板。</p>
        `
      },
      {
        id:"mobile",
        label:"移动端使用",
        html:`
          <h2>手机端使用教程</h2>
          <p class="ps-guide-lead">手机竖屏是独立的一套布局：顶部精简栏 + 中间画布 + 底部横向滑动工具栏 + 右侧抽屉面板。下面按实际操作顺序说明。</p>
          <h3>1. 打开或新建文档</h3>
          <ol class="ps-guide-steps">
            <li>启动屏中间点「新建…」或「打开…」；也可以点左上角 <b>☰</b> 打开主菜单，在「文件」里选新建 / 打开。</li>
            <li>新建弹窗里选预设或填宽高，点右下角「创建」进入画布。</li>
            <li>文档打开后，左上角「← 返回」回工具箱首页；<b>☰</b> 菜单展开后是 5 列网格，包含文件、编辑、图像、图层、文字、选择、滤镜、视图、窗口、帮助和「教程」。</li>
          </ol>
          <p>用一根手指操作当前工具，用两根手指平移或缩放。选区和变换时，手指停留约半秒会打开相应菜单。使用画笔或形状工具时可以直接按住再拖动。</p>
          <h3>2. 屏幕分区</h3>
          <div class="ps-guide-grid">
            <div class="ps-guide-card"><h4>顶部栏</h4><p>返回、☰ 主菜单、撤销/重做、EN 语言、导出、主题切换、全屏。右侧还有「导出」蓝色按钮。</p></div>
            <div class="ps-guide-card"><h4>底部缩放条</h4><p>− / 当前百分比 / + / 适合 控制缩放；右边「视图 ▾」点开后是吸附、标尺、像素网格、布局网格设置等开关。</p></div>
            <div class="ps-guide-card"><h4>右侧「图层」抽屉</h4><p>点右侧「图层」打开面板。上下滑动浏览，长按图层再拖动可排序，移到列表边缘会自动滚动。轻点「更多」可切换到动作、直方图、字形等面板。</p></div>
            <div class="ps-guide-card"><h4>底部工具栏</h4><p>一整排工具可以左右滑动；最右侧固定的前景/背景色板不会随工具滑走。</p></div>
          </div>
          <h3>3. 在底部工具栏找工具</h3>
          <p>手机竖屏底部一排默认只露出前几个工具，<b>手指在工具栏上左右滑</b>可看到全部工具：移动、选框、套索、魔棒、快速选择、裁剪、画笔、橡皮擦、仿制图章、污点修复、修补、历史记录画笔、油漆桶、渐变、形状、钢笔、文字、吸管、抓手、缩放。</p>
          <ul class="ps-guide-list">
            <li><b>工具组</b>：带 ◢ 小三角的图标是工具组，点小三角或长按展开子工具（如画笔组里的铅笔、颜色替换、混合器；文字组里的横排 / 直排文字）。</li>
            <li><b>滑动提示</b>：工具栏边缘出现呼吸箭头，表示这个方向还能继续滑；滑到尽头箭头消失。</li>
            <li><b>选择工具</b>：点一下工具图标即可切换，选中后会高亮蓝色；顶部选项栏会换成该工具的参数。</li>
          </ul>
          <h3>4. 横向滑动顶部选项栏</h3>
          <ul class="ps-guide-list">
            <li>选中工具后，顶部选项栏放不下时直接左右滑；滑到边缘会出现双箭头提示。</li>
            <li>要滚动整条选项栏，请在按钮或空白处横滑。横拖数字框只改变数值。长按文字可选字，拉动文本框边缘可以调整大小，轻点框内继续输入。</li>
            <li><b>文字工具</b>：底部工具栏滑到 <b>T</b> 选中，在画布上点一下输入；顶部栏可换字体、字体样式、字号、对齐、颜色，点 <b>T⚡</b> 套预设或 <b>T+弧线</b> 做文字变形；滑到最右点 <b>⊘</b> 取消 / <b>✓</b> 确认。</li>
            <li><b>自由变换</b>：移动工具选项栏里点「自由变换」，进入变形后可直接拖拽网格控制点，顶部变形栏同样可以横滑找到「重置」和取消/确认。</li>
          </ul>
          <h3>5. 图层、属性与颜色面板</h3>
          <p>点屏幕右边缘竖排的「<b>图层</b>」标签打开抽屉：在「图层」页可选择图层、开关可见性、调不透明度与混合模式；切到「属性」页可改数值参数；切到「颜色」页换前景/背景色与色板。图层面板占屏幕下半部分，列表可以上下滚动；用完点面板右上角 ✕ 收起，重新腾出整块画布。</p>
          <h3>6. 缩放、平移与建议</h3>
          <ul class="ps-guide-list">
            <li>底部 <b>− / + / 适合</b> 调整缩放；选抓手工具拖动画布平移；选缩放工具点按画布缩放。</li>
            <li>手机适合改字、套文字预设、简单拼贴、裁剪调色和纯色背景抠图；大图的波浪、云彩、动感模糊等重滤镜会慢一些，复杂合成建议用电脑。</li>
            <li>在线字体需要流量下载，非 Wi-Fi 下尽量少下；编辑完及时点右上角「导出」保存到手机下载目录，避免关闭页面丢失内容。</li>
            <li>横屏时顶栏会显示更多按钮，画布空间也更大；本教程在手机上把章节导航放在顶部，左右滑动胶囊找到「移动端使用」即可快速切回本页。</li>
          </ul>
          <p class="ps-guide-tip">提示：缩放条旁的「视图 ▾」里集中了标尺、吸附、像素网格、网格设置等开关；找不到某个开关时先点它看看。</p>
        `
      },
      {
        id:"keys",
        label:"快捷键",
        html:`
          <h2>常用快捷键</h2>
          <p class="ps-guide-lead">如果 Ctrl+T 打开了浏览器新标签页，可以按 <b>F2</b> 或 <b>Ctrl+Alt+T</b> 自由变换。也可以点编辑器右上角的全屏按钮，在支持的浏览器中允许键盘快捷键，再用 Ctrl+T。按 Esc 退出全屏。</p>
          <table class="ps-guide-table">
            <thead><tr><th>操作</th><th>快捷键</th></tr></thead>
            <tbody>
              <tr><td>新建文档</td><td><kbd>Ctrl</kbd>+<kbd>N</kbd></td></tr>
              <tr><td>打开文件</td><td><kbd>Ctrl</kbd>+<kbd>O</kbd></td></tr>
              <tr><td>关闭文档</td><td><kbd>Ctrl</kbd>+<kbd>W</kbd></td></tr>
              <tr><td>存储 / 存储为</td><td><kbd>Ctrl</kbd>+<kbd>S</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd></td></tr>
              <tr><td>自由变换</td><td><kbd>Ctrl</kbd>+<kbd>T</kbd> / <kbd>F2</kbd></td></tr>
              <tr><td>撤销 / 重做</td><td><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd></td></tr>
              <tr><td>复制图层 / 图层样式</td><td><kbd>Alt</kbd> 拖动图层行 / 拖动 fx</td></tr>
              <tr><td>新建图层 / 标尺</td><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>N</kbd> / <kbd>Ctrl</kbd>+<kbd>R</kbd></td></tr>
              <tr><td>反选 / 重新选择</td><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>I</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>D</kbd></td></tr>
              <tr><td>填充 / 合并拷贝</td><td><kbd>Shift</kbd>+<kbd>F5</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>C</kbd></td></tr>
              <tr><td>通过拷贝 / 剪切的图层</td><td><kbd>Ctrl</kbd>+<kbd>J</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>J</kbd></td></tr>
              <tr><td>取消选择</td><td><kbd>Ctrl</kbd>+<kbd>D</kbd></td></tr>
              <tr><td>色阶 / 曲线</td><td><kbd>Ctrl</kbd>+<kbd>L</kbd> / <kbd>Ctrl</kbd>+<kbd>M</kbd></td></tr>
              <tr><td>色相/饱和度</td><td><kbd>Ctrl</kbd>+<kbd>U</kbd></td></tr>
              <tr><td>去色 / 反相</td><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>U</kbd> / <kbd>Ctrl</kbd>+<kbd>I</kbd></td></tr>
              <tr><td>编组 / 取消编组</td><td><kbd>Ctrl</kbd>+<kbd>G</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>G</kbd></td></tr>
              <tr><td>创建剪贴蒙版</td><td><kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>G</kbd></td></tr>
              <tr><td>合并可见图层</td><td><kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>E</kbd></td></tr>
              <tr><td>导出为…</td><td><kbd>Alt</kbd>+<kbd>Ctrl</kbd>+<kbd>E</kbd></td></tr>
              <tr><td>钢笔 / 路径选择</td><td><kbd>P</kbd> / <kbd>A</kbd></td></tr>
              <tr><td>画笔设置 / 颜色 / 图层 / 信息</td><td><kbd>F5</kbd> / <kbd>F6</kbd> / <kbd>F7</kbd> / <kbd>F8</kbd></td></tr>
              <tr><td>RGB / 红 / 绿 / 蓝</td><td><kbd>Ctrl</kbd>+<kbd>2</kbd> / <kbd>3</kbd> / <kbd>4</kbd> / <kbd>5</kbd></td></tr>
              <tr><td>上次滤镜操作</td><td><kbd>Alt</kbd>+<kbd>Ctrl</kbd>+<kbd>F</kbd></td></tr>
              <tr><td>键盘快捷键和菜单</td><td><kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>K</kbd></td></tr>
              <tr><td>首选项</td><td><kbd>Ctrl</kbd>+<kbd>K</kbd></td></tr>
              <tr><td>移动 / 选框 / 画笔 / 文字</td><td><kbd>V</kbd> / <kbd>M</kbd> / <kbd>B</kbd> / <kbd>T</kbd></td></tr>
            </tbody>
          </table>
          <p class="ps-guide-tip">浏览器可能会拦截部分组合键，特别是 Ctrl 加数字。这时可以直接点通道名称，也可以在「编辑 → 键盘快捷键和菜单」中更换快捷键。</p>
        `
      },
      {
        id:"faq",
        label:"常见问题",
        html:`
          <h2>常见问题</h2>
          <dl class="ps-guide-faq">
            <dt>图片会被上传吗？</dt>
            <dd>不会。打开、编辑、滤镜、导出都在浏览器里用 Canvas 本地完成；只有主动下载在线字体时会联网。关掉页面前请记得导出。</dd>
            <dt>能完全替代电脑版 Photoshop 吗？</dt>
            <dd>日常修图、排版和拼贴可以直接完成。超大文档、印前色彩管理和需要全程 16 位精度的工作，建议保留原件并在桌面软件中复核。</dd>
            <dt>为什么打开 PSD 后字体变了？</dt>
            <dd>本机没有 PSD 里用到的字体，网页会用替代字体显示并尽量保持排版。可以在字体选择器里下载或导入原字体后重新选择。</dd>
            <dt>手机上为什么有些按钮看不到？</dt>
            <dd>部分面板和工具栏收进了横向滑动区、工具组或「全部工具」面板；留意顶部选项栏和底部工具栏边缘的呼吸箭头提示，左右滑动即可找到后面的按钮。</dd>
            <dt>变形或滤镜改错了怎么恢复？</dt>
            <dd>变形中点 <b>⊘</b> 或按 <kbd>Esc</kbd> 直接还原；提交后用 <kbd>Ctrl</kbd>+<kbd>Z</kbd> 撤销。滤镜弹窗点「取消」不会应用，点「重置」回到默认参数。</dd>
            <dt>导出 PSD 后 Photoshop 提示文字需要更新怎么办？</dt>
            <dd>网页版会尽量原样保留未修改文字层和图层样式的原始数据；如果在网页里改过文字、字体或效果，Photoshop 可能按网页写出的新数据提示更新。建议只改需要的图层，其余保持原样再导出。</dd>
          </dl>
          <p class="ps-guide-tip">还有问题？在「帮助 → 使用教程与功能亮点」重新打开本教程，或点右上角「教程」按钮。</p>
        `
      }
    ];

    const chapters=[
      {id:"standard",title:"普通模式",ids:["start","features","paint","text","filter","projects","mobile","keys","faq"]},
      {id:"drawing",title:"绘画模式",ids:["drawing","pen","artTools"]},
      {id:"photo",title:"摄影模式",ids:["photo","tone","sync"]}
    ];
    const byId=new Map(pages.map(p=>[p.id,p]));
    const drawing=byId.get("drawing"),contents=drawing.html;
    const artStart=contents.indexOf("<h3>选区、变换和回放"),penStart=contents.indexOf("<h3>手势与笔压");
    drawing.html=contents.slice(0,artStart);
    byId.set("artTools",{id:"artTools",label:"选区、变换和回放",html:contents.slice(artStart,penStart)});
    byId.set("pen",{id:"pen",label:"手势、压感与笔刷",html:contents.slice(penStart)});
    byId.set("projects",{id:"projects",label:"继续上次的工程",html:`
      <h2>打开最近编辑的版本</h2>
      <p>关闭文档回到首页，点「最近编辑」里的缩略图。两份同名文件会分开显示，可按预览和编辑时间区分。</p>
      <ol class="ps-guide-steps">
        <li>想自己决定保存时机？点「文件 → 保存到最近工程」，在浏览器里留一份带图层的草稿。</li>
        <li>想自动保留进度？在首页勾选「自动保存到浏览器」。修改图层或画完一笔，稍等片刻就会更新草稿。它默认关闭，打开后也不会覆盖磁盘上的 PSD。</li>
        <li>「最近编辑」最多保留 8 个工程。浏览器草稿保留可编辑内容，不保留完整的撤销历史。</li>
      </ol>
      <p class="ps-guide-tip">更换设备、清理站点数据或删除草稿前，用「存储为」保存 PSD 或 PSB，或导出可编辑工程。摄影图库在摄影模式中单独管理。</p>`});
    byId.set("tone",{id:"tone",label:"试着调一张照片",html:`
      <h2>先把光线调到舒服，再动颜色</h2>
      <p>按 D 查看单张照片，选一张有天空和树荫的照片开始。</p>
      <ol class="ps-guide-steps">
        <li>调整曝光，让画面主体的亮度合适。天空发白时降低高光，树荫太黑时提一点阴影。</li>
        <li>如果白墙看起来偏蓝，把色温往暖色方向调一点。再试着微调饱和度，留意肤色。</li>
        <li>按 Y 拖动分界线检查原片，双击不满意的滑条即可恢复默认值。</li>
        <li>按 R 裁剪，按回车确认。想叠字或局部修补，选择「转到普通模式」打开一份副本。</li>
      </ol>`});
    byId.set("sync",{id:"sync",label:"同步调整与导出",html:`
      <h2>一组照片怎么统一色调</h2>
      <p>把光线和场景相近的照片放在一起，先调好其中一张，再将调整同步给其他照片。</p>
      <ol class="ps-guide-steps">
        <li>按 G 回到网格。先选调好的参考照片，再勾选其他照片，或按住 Ctrl 多选。</li>
        <li>点「同步」旁的箭头，挑选要复制的参数。每张照片的构图不同时，保留各自的裁剪。</li>
        <li>同步后逐张检查曝光和肤色，再打开「导出照片」，选择合适的尺寸和格式。</li>
      </ol>
      <p class="ps-guide-tip">发送照片通常用 JPEG。需要无损保存时可以选 PNG，文件可能更大。原始 RAW 请另外保留。</p>`});
    let chapter=chapters[0],list=chapter.ids.map(id=>byId.get(id));

    const dlg=document.createElement("dialog");
    dlg.className="ps-modal ps-guide-modal";
    dlg.id="ps-guide-dialog";
    dlg.setAttribute("aria-labelledby","ps-guide-title");
    dlg.innerHTML=`
      <div class="ps-modal-head ps-guide-head">
        <h3 id="ps-guide-title"><span class="ps-guide-title-ico">?</span>使用教程与功能亮点</h3>
        <button type="button" class="ps-btn" id="ps-guide-tour">重看模式引导</button>
        <button type="button" class="ps-btn" id="ps-guide-close" aria-label="关闭教程">✕</button>
      </div>
      <div class="ps-guide-modes" role="group" aria-label="按模式浏览教程"></div>
      <div class="ps-guide-layout">
        <nav class="ps-guide-nav" id="ps-guide-nav" role="tablist" aria-label="教程章节"></nav>
        <div class="ps-guide-main" id="ps-guide-main" tabindex="0"></div>
      </div>
      <div class="ps-modal-foot ps-guide-foot">
        <span class="ps-guide-step" id="ps-guide-step"></span>
        <span class="ps-guide-foot-space"></span>
        <button type="button" class="ps-btn" id="ps-guide-prev">← 上一页</button>
        <button type="button" class="ps-btn" id="ps-guide-next">下一页 →</button>
        <button type="button" class="ps-btn primary" id="ps-guide-done">开始使用</button>
      </div>
    `;
    document.body.append(dlg);

    const nav=dlg.querySelector("#ps-guide-nav");
    const main=dlg.querySelector("#ps-guide-main");
    const step=dlg.querySelector("#ps-guide-step");
    const prevBtn=dlg.querySelector("#ps-guide-prev");
    const nextBtn=dlg.querySelector("#ps-guide-next");
    const doneBtn=dlg.querySelector("#ps-guide-done");
    let current=0;

    const modes=dlg.querySelector(".ps-guide-modes");
    modes.innerHTML=chapters.map(c=>`<button type="button" data-guide-mode="${c.id}" aria-pressed="false">${c.title}</button>`).join("");
    function selectChapter(next,idx=0){
      chapter=next;list=next.ids.map(id=>byId.get(id));
      for(const btn of modes.children)btn.setAttribute("aria-pressed",String(btn.dataset.guideMode===chapter.id));
      nav.innerHTML=list.map((p,i)=>`<button type="button" role="tab" data-guide-page="${p.id}" aria-selected="false"><span class="ps-guide-nav-no">${String(i+1).padStart(2,"0")}</span><span>${p.label}</span></button>`).join("");
      show(idx,false);
      nav.scrollLeft=nav.scrollTop=0;
    }
    modes.onclick=e=>{
      const item=chapters.find(c=>c.id===e.target.closest("button")?.dataset.guideMode);
      if(item)selectChapter(item);
    };
    dlg.querySelector("#ps-guide-tour").onclick=()=>{dlg.close();startTour(true)};
    function show(index,fromNav){
      current=Math.max(0,Math.min(list.length-1,index));
      const page=list[current];
      main.innerHTML=`<article class="ps-guide-article">${page.html}</article>`;
      main.scrollTop=0;
      for(const b of nav.querySelectorAll("[data-guide-page]")){
        const on=b.dataset.guidePage===page.id;
        b.setAttribute("aria-selected",on?"true":"false");
        b.classList.toggle("is-active",on);
        if(on&&fromNav!==false)b.scrollIntoView({block:"nearest",inline:"nearest"});
      }
      step.textContent=`${current+1} / ${list.length}`;
      prevBtn.disabled=current===0;
      nextBtn.hidden=current===list.length-1;
      doneBtn.hidden=current!==list.length-1;
    }
    nav.addEventListener("click",e=>{
      const b=e.target.closest("[data-guide-page]");
      if(!b)return;
      const i=list.findIndex(p=>p.id===b.dataset.guidePage);
      if(i>=0)show(i);
    });
    prevBtn.onclick=()=>show(current-1);
    nextBtn.onclick=()=>show(current+1);
    doneBtn.onclick=()=>dlg.close();
    dlg.querySelector("#ps-guide-close").onclick=()=>dlg.close();
    dlg.addEventListener("click",e=>{if(e.target===dlg)dlg.close()});
    dlg.addEventListener("keydown",e=>{
      if(e.target.closest("input,textarea,select"))return;
      if(e.key==="ArrowLeft"){e.preventDefault();if(current>0)show(current-1)}
      else if(e.key==="ArrowRight"){e.preventDefault();if(current<list.length-1)show(current+1)}
    });

    window.openPsGuide=function(pageId){
      const mbar=document.getElementById("ps-menubar");
      if(mbar)mbar.classList.remove("is-mobile-menu-open");
      const mbtn=document.getElementById("ps-mobile-menu-btn");
      if(mbtn)mbtn.setAttribute("aria-expanded","false");
      stopTour?.(true);
      const next=chapters.find(c=>c.ids.includes(pageId));
      if(next)selectChapter(next,next.ids.indexOf(pageId));
      else if(document.getElementById("ps-app")?.classList.contains("is-drawing"))selectChapter(chapters[1]);
      else show(current);
      dlg.querySelector("#ps-guide-tour").hidden=!!document.querySelector("dialog[open]:not(#ps-guide-dialog)")||!document.getElementById("ps-mode-btn")?.getClientRects().length||pageId==="photo";
      if(!dlg.open)dlg.showModal();
      requestAnimationFrame(()=>main.focus({preventScroll:true}));
    };
    const openBtn=document.getElementById("ps-guide-btn");
    if(openBtn)openBtn.addEventListener("click",()=>window.openPsGuide());
    const homeLink=document.getElementById("ps-home-guide");
    if(homeLink)homeLink.addEventListener("click",()=>window.openPsGuide());
    selectChapter(chapters[0]);
    window.startPSModeTour=()=>startTour(true);
    requestAnimationFrame(()=>startTour());
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
  else init();
})();