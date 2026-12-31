// 页面路径只在这里确定，离线中文版复用同一份清单。
export const brand = "Conium Acid 的工具箱";
export const externalTools={ysm:{title:"YSM 工具箱",url:"https://asu.pugua.net/Asu/YSM-Tools/"}};
export const registry = {
  index:["首页",brand,"CA","Conium Acid的工具箱"],
  calculator:["计算","数学计算器","∑","蒲瓜的计算器"],
  algebra:["矩阵","矩阵计算器","Σ","线性代数计算器"],
  transform:["变换","线性变换","T","线性变换演示"],
  space:["空间","空间几何","xyz","空间几何计算器"],
  limits:["极限","极限","lim","极限计算器"],
  deriv:["微分","微分","d/dx","微分计算器"],
  integral:["积分","积分","∫","积分计算器"],
  graph:["图像","函数图像","ƒ","函数图像"],
  stats:["概率","概率","P","概率分布列"],
  equation:["方程","解方程","x","解方程计算器"],
  sequence:["数列","数列计算器","aₙ","数列计算器"],
  plane:["平面","平面几何","△","平面几何计算器"],
  calculus:["微积分","微积分","∫","微积分计算器"],
  live:["直播","蒲瓜牌直播工具","live","蒲瓜牌直播工具"],
  veillink:["VeilLink","VeilLink","veillink","VeilLink"],
  image:["图片","图片处理","image","图片处理"],
  ps:["Studio","Conium Acid Studio","ps","Conium Acid Studio"],
  video:["视频","视频处理","video","视频处理"],
  convert:["转换","格式转换","convert","格式转换"],
  qrcode:["二维码","二维码生成器","qrcode","二维码生成器"],
  uuid:["UUID","UUID 生成器","uuid","UUID 生成器"],
  pack:["资源包","资源包检测与转换","pack","资源包检测与转换"],
  manifest:["清单","manifest.json 生成器","manifest","manifest.json 生成器"]
};
// Full-screen editors keep their own controls instead of wrapping the output in the page header.
export const standalone = ["live"];
export const sharedPages = Object.keys(registry).filter(k=>!standalone.includes(k));
export const utilities = ["image","ps","video","veillink","convert","qrcode","uuid","pack","manifest"];
// 顶栏仅保留这些常用入口。注册新页面时，分类目录会自动收录它。
export const top = ["index","calculator","image","video","convert","qrcode","uuid","pack","manifest"];
export const math = ["index","calculator","space","algebra","transform","limits","deriv","integral","graph","stats","equation","sequence","plane"];
export const subTitles={
  calculator:"计算概览",space:"空间几何",algebra:"矩阵运算",transform:"线性变换",
  limits:"极限",deriv:"微分",integral:"积分",graph:"函数图像",stats:"概率分布",
  equation:"解方程",sequence:"数列",plane:"平面几何"
};
const categories={
  "数学计算":math.slice(2),
  "媒体与文件":["image","ps","video","live","veillink","convert"],
  "日常生成":["qrcode","uuid"],
  "资源包":["pack","manifest","ysm"]
};
const uncategorized=Object.keys(registry).filter(id=>!["index","calculator","calculus",...Object.values(categories).flat()].includes(id));
export const catalog=uncategorized.length?{...categories,"其他工具":uncategorized}:categories;
export const keywords={
  ysm:"YSM 模型 Minecraft Yes Steve Model Asu",
  live:"直播 直播间 直播边框 OBS B站直播姬 文字图层 倒计时 毛玻璃 弹幕姬 B站 哔哩哔哩 bilibili 音乐 同步歌词 LRC 滚动图集 立绘 Pugua Live",
  veillink:"VeilLink 手机摄像头 安卓手机 手机麦克风 手机相机 虚拟摄像头 面捕 直播 局域网 电脑 VRChat OBS Windows Android USB webcam camera microphone",
  image:"缩放 压缩 分辨率 白底 透明 批量 图片处理 png jpg webp",
  ps:"Conium Acid Studio Photoshop Procreate Lightroom PS 修图 绘画 图层 抠图 魔棒 裁剪 滤镜 调色 RAW 摄影 橡皮擦 混合模式 绘图 透明",
  video:"视频 剪裁 裁切 尺寸 转码 码率 h264 hdr ffmpeg mp4 编码",convert:"转换 换算 文件",
  uuid:"随机 唯一 标识符 生成器 guid",qrcode:"二维码 扫码 qr code 链接",manifest:"资源包 行为包 清单 uuid",
  pack:"压缩包 批量改名 目录 结构 检查 模板 zip 7z Minecraft",graph:"画图 绘图 曲面 方程 二维 三维",
  stats:"分布列 期望 方差 二项 正态 泊松 超几何",limits:"函数 左极限 右极限 趋向 lim",
  deriv:"求导 导数 导函数 泰勒 切线 二阶 derivative",integral:"积分 面积 反常积分 不定积分 定积分 原函数 integral",
  space:"三维 空间直角坐标系 点线面 建模 滑条 参数 正方体 四面体 立体几何",
  equation:"多元多次 方程组 非线性 多项式 解方程 实根 复数 根式 重根 消元",
  sequence:"通项 递推 前n项和 前n项积 累积 求和 求积 数列 等差 等比 斐波那契 随机",
  plane:"平面直角坐标系 几何 画图 连线 三角形 多边形 角度 距离 面积 圆 中点 切线 垂直 平行 交点 曲线 函数 方程 解析式 圆锥曲线 椭圆 双曲线 抛物线 焦点",
  algebra:"矩阵 线性代数 行列式 逆矩阵 RREF 方程组 迹 秩 施密特 幂 零空间 行阶梯形"
};
export const direct={
  live:[["danmu","弹幕连接","B站 网页转发 测试弹幕"],["music","音乐同步","歌词 LRC 网易云 QQ 音乐"],["media","素材管理","立绘 形象 图片 壁纸 背景"],["obs","OBS/B站直播姬 接入","本地版 本地直播 浏览器源 导出场景"]],
  convert:[
    ["audio","音频提取","音轨 mp3 wav"],["pdf","PDF 转 Word","docx 文档"],["data","JSON 与 CSV","表格 数据"],
    ["b64","Base64 编解码","编码 解码"],["md","Markdown 与 HTML","网页 md"],["imgconv","图片格式转换","jpg bmp png webp"],
    ["sub","字幕转换","SRT VTT"],["radix","进制转换","二进制 十六进制 十进制"]
  ],
  space:[
    ["lp","直线与平面","线面角 线面垂直 相交 平行"],["pp","两个平面","面面角 面面垂直 平行 交线"],
    ["ll","两条直线","线线角 异面 垂直 平行 交点"],["dihedral","指定二面角","二面角 半平面"],
    ["vectors","向量运算","叉乘 叉积 点积 数量积 单位向量 投影"],["basis","基底与向量分解","共面"],
    ["pair","两点距离与分点","中点 方向向量"],["plane","法向量与平面方程","三角形面积 法线"],
    ["pl","点到直线","距离 投影 垂足 对称点"],["pf","点到平面","距离 投影 垂足 对称点"],
    ["tetra","三棱锥体积","四点共面 四面体 外接球"],["sphere","球与平面","球面 截面 半径"]
  ],
  equation:[
    ["system","二元二次方程组","曲线交点"],["polynomial","一元高次方程","四次方程 多项式"],
    ["cubic","三元三次方程组","非线性 消元"],["linear","线性方程组","三元一次"]
  ],
  sequence:[["explicit","通项公式","等差 等比 前 n 项和"],["recurrence","递推公式","初始项 斐波那契"]],
  plane:[
    ["curves","解析式作图","函数 曲线方程 多曲线 求参数 交点"],["circle","圆的方程","半径 圆心"],
    ["ellipse","椭圆","焦点 焦距 长轴 短轴 离心率"],["parabola","抛物线","焦点 准线"],
    ["hyperbola","双曲线","渐近线 实轴 虚轴"],["triangle","三角形与四心","垂心 重心 外心 内心 内切圆"],["polygon","多边形","周长 形心 鞋带公式"],
    ["circleLine","直线与圆","弦长 切点"],["circles","两圆关系","相交 相切 圆心距"],["blank","空白画布","画图 连线 作图"]
  ],
  algebra:[
    ["eig","特征值","特征多项式 重根 eigenvalue"],["evec","特征向量","特征空间 eigenvector"],
    ["diag","矩阵对角化","相似对角化"],["sim","相似判断","不变因子 相似矩阵"]
  ]
};
export const route = key=>externalTools[key]?.url ?? (key==="live"?"live/index.html":(utilities.includes(key) ? "tools-" : "")+key+".html");
export const chinese = key=>registry[key][3]+".html";
export const icons = {
  veillink:'<g stroke="none" transform="scale(.375)"><rect x="2" y="2" width="60" height="60" rx="15" fill="#14282A"/><path fill="#6CE5BC" d="M12 18h10l10 21 10-21h10L37 48q-5 8-10 0Z"/><circle cx="32" cy="16" r="4" fill="#EEF8F7"/></g>',
  ysm:'<g stroke="none"><path fill="#65b3ff" d="M12 .9 21.8 6.3 12 11.7 2.2 6.3Z"/><path fill="#2886ea" d="M2.2 6.3 12 11.7V23L2.2 17.6Z"/><path fill="#1260c8" d="M21.8 6.3 12 11.7V23l9.8-5.4Z"/></g><path stroke="#fff" stroke-width="1.2" stroke-linecap="butt" d="M2.2 6.3 12 11.7l9.8-5.4M12 11.7V23"/>',
  index:'<path d="m19 5-7-3-9 5v10l9 5 7-4M4 8l8 4 8-4m-8 4v9M8 5l8 4 5-3v7l-5 3v-6"/>',
  calculator:'<rect x="4" y="2" width="16" height="20" rx="1"/><path d="M7 6h10M7 12h3m-1.5-1.5v3M14 12h3M7 17h3m4 0h3"/>',
  image:'<rect x="2.5" y="3" width="19" height="18" rx="2"/><circle cx="8" cy="8.5" r="1.6"/><path d="m3 17 4-4 3 3 6-6 5 5"/>',
  ps:'<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M10.2 8.4a4 3.8 0 1 0 0 7.2M13.2 15.6 15.8 8.2l2.6 7.4M14 13.4h3.6"/>',
  video:'<rect x="2" y="4" width="14" height="16" rx="2"/><path d="m16 10 6-4v12l-6-4M7 9l4 3-4 3z"/>',
  convert:'<path d="M3 7h17l-5-5m6 15H4l5 5"/>',
  uuid:'<path d="M10 3 6 21M18 3l-4 18M3 9h19M2 15h19"/>',
  qrcode:'<path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15v3h3v3M21 15v1M13 21h.2M21 21h.2"/>',
  pack:'<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5v4"/>',
  manifest:'<path d="M7 3H6c-2 0-2 2-2 4v2c0 2-1 3-3 3 2 0 3 1 3 3v2c0 2 0 4 2 4h1m10 0h1c2 0 2-2 2-4v-2c0-2 1-3 3-3-2 0-3-1-3-3V7c0-2 0-4-2-4h-1M9 12h.1m3 0h.1m3 0h.1"/>',
  space:'<path d="M12 2 2 18l12 4 8-8zM2 18l20-4M12 2l2 20"/>',
  equation:'<path d="M3 5h3l5 14h3m-12 0h2L13 5h2m0 5h6m-6 4h6"/>',
  sequence:'<path d="M3 20h18M5 17v-2m5 2v-5m5 5V9m5 8V6"/><path d="m4 12 5-3 5-3 5-3"/>',
  plane:'<path d="m3 20 6-16 12 16H3Zm6-16v16m0-3h3v3"/><circle cx="9" cy="4" r="1.5"/>',
  upload:'<path d="M12 16V3m-5 5 5-5 5 5M3 15v5h18v-5"/>',
  arrow:'<path d="M6 18 18 6M7 6h11v11"/>'
};
export function icon(key){
  if(key==="live")return '<img class="live-icon" src="live/art/pugua.png" width="44" height="44" alt="" loading="lazy" decoding="async" draggable="false">';
  return '<svg class="tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[key]+'</svg>';
}
