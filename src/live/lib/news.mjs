// The desktop service and static pages share the exact same version history and markup.
const esc=s=>s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
const icon=(d,size=18)=>`<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const speaker=icon("M4 8h4l10-4v16L8 16H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2Zm4 0v8m-3 0 1.5 5H10l-1.5-4.8M21 9.5a5 5 0 0 1 0 5");
export const updatesButton=`<button type="button" class="ca-news-open" aria-haspopup="dialog" aria-controls="ca-updates">${speaker}更新公告</button>`;
export function releaseDialog(history,version){
  const index=history.findIndex(entry=>entry.version===version);
  const releases=index<0?[]:history.slice(index);
  const entries=releases.map(({version:v,date,title,notes,en=[]})=>{
    const translation=i=>en[i]?' data-en="'+esc(en[i])+'"':'';
    const current=v===version;
    const stamp=`<div><b>${v?"V"+esc(v):"早期开发"}</b>${current?"<span>当前版本</span>":""}<time>${esc(date)}</time></div>`;
    // HTML closes adjacent paragraphs and list items implicitly. Keep the full
    // bilingual history compact on pages that embed it for offline use.
    const body=notes.map((text,i)=>`<p${translation(i+1)}>${esc(text)}`).join("");
    return `<li data-release-id="${v?esc(v):"early"}"${current?' aria-current="true"':''}>${stamp}<h3${translation(0)}>${esc(title)}</h3>${body}`;
  });
  const series=[...new Set(releases.map(r=>Number(r.version?.split(".")[0])).filter(n=>n>1))];
  const filters=[["all","全部"],...series.map(n=>[String(n),"V"+n+".x"]),["early","更早"]];
  return `<dialog id="ca-updates" aria-labelledby="ca-news-title">
  <div class="ca-news-head"><div class="ca-news-heading">
    <h2 id="ca-news-title">更新公告</h2><span role="status" aria-live="polite" id="ca-news-count">共 ${entries.length} 条</span>
    <button type="button" class="ca-news-close" aria-label="关闭更新公告">${icon("M6 6l12 12M18 6 6 18",21)}</button>
  </div>
  <div class="ca-find">
    <label>${icon("M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5",17)}<input id="ca-news-query" type="search" aria-label="搜索版本或功能" placeholder="搜索版本或功能" autocomplete="off" spellcheck="false"></label>
    <div class="ca-filters" role="group" aria-label="按版本筛选">${filters.map(([id,name])=>`<button type="button" data-series="${id}" aria-pressed="${id==="all"}">${name}</button>`).join("")}</div>
  </div></div>
  <div class="ca-news-scroll" tabindex="0" role="region" aria-label="历次更新">
    <ol>${entries.join("")}</ol>
    <div class="ca-news-empty" hidden><strong>没有匹配的更新</strong><button type="button">查看全部更新</button></div>
  </div>
</dialog>`;
}

export function desktopIndex(template,history,version){
  if(!version||!history.some(entry=>entry.version===version))return template;
  const stamp='<span class="studio-version">V'+esc(version)+'</span>';
  return template
    .replace('</head>','<link rel="stylesheet" href="./updates.css">\n<script defer src="./updates.js"></script>\n</head>')
    .replace('</footer>',()=>'<div class="studio-history"><a class="studio-home" href="https://cal.pugua.net/" target="_blank" rel="noopener noreferrer">进入 Conium Acid 的工具箱 ↗</a>'+updatesButton+stamp+'</div></footer>\n'+releaseDialog(history,version));
}
