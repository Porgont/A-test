
import * as fs from "node:fs";
const css = [
  ".workspace,.workspace-column{display:contents}",
  "@media (min-width:1000px){",
  "  .wrap:not(.hitcounter){max-width:1344px;gap:16px}",
  "  .wrap:not(.hitcounter){display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center}",
  "  .wrap:not(.hitcounter)>*{grid-column:1/-1}",
  "  .wrap:not(.hitcounter)>.hero{grid-column:1}",
  "  .wrap:not(.hitcounter)>:is(.topbar,.toprow){grid-column:2;justify-content:flex-end;column-gap:18px;margin:0}",
  "  .picks .pick{position:relative}",
  "  .picks .plogo{white-space:nowrap;font-size:20px}",
  "  .picks .parrow{display:block;position:absolute;top:18px;right:18px;color:var(--fg-dim)}",
  "  .hero{text-align:left;padding:14px 0 4px}",
  "  .heroTitle{font-size:clamp(28px,2.6vw,40px)}",
  "  .hero::after{margin:12px 0 0}",
  "  .tabs{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));max-width:none;width:100%}",
  "  .tabs .tag{display:none}",
  "  .workspace{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:18px;align-items:start}",
  "  .workspace.workspace-graph{grid-template-columns:repeat(2,minmax(0,1fr))}",
  "  .workspace-column{display:flex;flex-direction:column;gap:16px;min-width:0}",
  "  .workspace .card{min-width:0;padding:clamp(14px,1.3vw,20px)}",
  "  .workspace .chead{margin-bottom:14px}",
  "  .workspace .geo{height:clamp(300px,32vw,440px)}",
  "  .workspace #out{overflow-wrap:anywhere}",
  "  .workspace .rtitle{font-size:16px}",
  "  .picks{grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}",
  "  .picks .pick{padding:18px;gap:12px}",
  "  .picks .pick:first-child{grid-column:span 2}",
  "  .picks .pdesc{line-height:1.65}",
  "}"
].join("\n");
const config = [
  ["src/home.html", 0, 0],
  ["algebra.html", 5, 3],
  ["src/transform.template.html", 4, 3],
  ["src/calc.template.html", 4, 2],
  ["src/stats.template.html", 3, 1],
  ["src/graph.template.html", 4, 2],
];
const marker = "/* ===== 工作区布局 ===== */";
for (const [file, count, split] of config) {
  const original = fs.readFileSync(file,"utf8");
  if (original.includes(marker)) continue;
  const eol = original.includes("\r\n") ? "\r\n" : "\n";
  let html = original.replace(/\r\n/g,"\n");
  let extra = "";
  if (file.includes("calc.template")) extra = [
    ".integ-label{margin-top:16px}",
    ".integ-steps li{margin:0;padding:8px 0 10px 32px;overflow-wrap:anywhere}",
    ".integ-steps li+li{border-top:1px solid var(--card-border)}",
    ".integ-steps li::before{top:8px}",
    ".integ-steps strong,.integ-equation{color:var(--fg)}",
    ".integ-equation{margin-top:3px;font-variant-numeric:tabular-nums}",
    ""
  ].join("\n");
  html = html.replace("</style>",marker+"\n"+extra+css+"\n</style>");
  if (count) {
    const start = [...html.matchAll(/^  <section class="card\b/gm)];
    if (start.length !== count) throw Error(file+" 卡片数量不符");
    const end = html.indexOf("  </section>", start[count-1].index) + "  </section>".length;
    const first = start[0].index, middle = start[split].index;
    const graph = file.includes("graph") ? " workspace-graph" : "";
    html = html.slice(0,first) + '  <div class="workspace'+graph+'">\n' +
      '  <div class="workspace-column">\n' + html.slice(first,middle).trimEnd() + '\n  </div>\n' +
      '  <div class="workspace-column">\n' + html.slice(middle,end) + '\n  </div>\n  </div>' + html.slice(end);
  }
  fs.writeFileSync(file,html.replace(/\n/g,eol));
}
