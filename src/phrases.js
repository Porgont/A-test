// Variable parts of calculation steps and form labels.
(function(){
  const numbers='〇一二三四五六七八九十';
  const number=w=>/^\d+$/.test(w)?w:numbers.indexOf(w);
  // Step templates are scoped to the current calculator. Match literal
  // separators in order and leave the expressions between them intact.
  const templates=Object.entries(globalThis.caEnglish||{}).filter(([k])=>k.includes('{1}'))
    .map(([k,v])=>[k.split(/\{\d+\}/),v]).sort(([a],[b])=>b.join('').length-a.join('').length);
  function step(word,strings){
    outer:for(const [parts,out] of templates){
      const tail=parts.at(-1);
      if(!word.startsWith(parts[0])||!word.endsWith(tail))continue;
      let at=parts[0].length;
      const values=[''];
      for(let i=1;i<parts.length;i++){
        const to=i===parts.length-1?word.length-tail.length:word.indexOf(parts[i],at);
        if(to<=at)continue outer;
        const value=word.slice(at,to);
        const label=strings[value]||value.replace(/第 (\d+) 行除以 /g,'Divide R$1 by ')
          .replace(/交换第 (\d+) 行与第 (\d+) 行/g,'Swap R$1 and R$2')
          .replace(/两向量垂直/g,'Perpendicular vectors').replace(/两向量共线/g,'Collinear vectors')
          .replace(/[、，]/g,', ').replace(/。/g,'. ');
        if(/[\u3400-\u9fff]/.test(label))continue outer;
        values.push(label);
        at=to+parts[i].length;
      }
      return out.replace(/\{(\d+)\}/g,(_,i)=>values[i]);
    }
  }
  globalThis.caPhrases=[(word,t,s)=>{
    const sentence=step(word,s);
    if(sentence)return sentence;
    let m;
    if(m=word.match(/^矩阵 (.+?)，(.+)$/))return 'Matrix '+m[1]+', '+t(m[2]).toLowerCase();
    if(m=word.match(/^矩阵 (.+?) 第(\d+)行第(\d+)列$/))return 'Matrix '+m[1]+', row '+m[2]+', column '+m[3];
    if(m=word.match(/^向量 (.+?) 第(\d+)项$/))return 'Vector '+m[1]+', entry '+m[2];
    if(m=word.match(/^已建 (\d+) 条线、(\d+) 个面$/))return m[1]+' edges · '+m[2]+' faces';
    if(m=word.match(/^(连接|直线|平面|线段) 第 (\d+) 点$/))return t(m[1])+' point '+m[2];
    if(m=word.match(/^(.+) 的 (横坐标|纵坐标|x|y|z)$/))return m[1]+' '+t(m[2]);
    if(m=word.match(/^(.+) 的数值$/))return 'Value of '+m[1];
    if(m=word.match(/^(设平面 )?(.+) 的法向量$/))return (m[1]?'Find a normal to plane ':'Normal to ')+m[2];
    if(m=word.match(/^拖动参数 (.+)$/))return 'Drag parameter '+m[1];
    if(m=word.match(/^参数 (.+) 的值$/))return 'Value of '+m[1];
    if(m=word.match(/^平面内取两个不共线的向量 (.+?)、(.+?)。设 (.+?)，它与两个向量的数量积都为 (.+?)。$/))return 'Take non-collinear vectors '+m[1]+' and '+m[2]+' in this plane. Choose '+m[3]+' with both dot products equal to '+m[4]+'.';
    if(m=word.match(/^取 (.+?)，解得 (.+?)。代回①得 (.+?)，所以可取 (.+?)。代入①、②，左边分别为 (.+?)、(.+?)。$/))return 'Set '+m[1]+' and solve for '+m[2]+'. Equation ① gives '+m[3]+', so choose '+m[4]+'. The left sides of ① and ② evaluate to '+m[5]+' and '+m[6]+'.';
    if(m=word.match(/^(.+?)。数量积非零，两个向量的坐标不成比例，因此斜交。$/))return m[1]+'. The dot product is nonzero and the vectors are not proportional. The intersection is oblique.';
    if(m=word.match(/^线面角是直线与法向量锐夹角的余角。(.+?)，所以 (.+?)。$/))return 'The line–plane angle complements the acute angle between the line and the normal. '+m[1]+', so '+m[2]+'.';
    if(m=word.match(/^(移除面|移除线|删除点|移除|直线|平面|面|线|所成角|点名|参数|方程|顶点|系数|例如|输入|曲线|向量)\s*([^\u3400-\u9fff\s].*)$/))return t(m[1])+' '+t(m[2]);
    if(m=word.match(/^(.+)（(函数|方程|曲线)）$/))return m[1]+' ('+t(m[2]).toLowerCase()+')';
    if(m=word.match(/^视角 水平 (.+?) \/ 俯仰 (.+?) 缩放 (.+?) 网格 (.+?) z 显示范围 ([^（]+)(?:（z 方向放大 (.+?) 便于观察）)?$/))return 'Yaw '+m[1]+' / pitch '+m[2]+' · Zoom '+m[3]+' · Grid '+m[4]+' · z range '+m[5]+(m[6]?' (z scale '+m[6]+')':'');
    if(m=word.match(/^(.+)元 · (\d+) 次 · (\d+) 式$/))return number(m[1])+' variables · degree '+m[2]+' · '+m[3]+' equations';
    if(m=word.match(/^(\d+) 组实数解$/))return m[1]+' real solution'+(m[1]==='1'?'':'s');
    if(m=word.match(/^非实复根（(\d+) 个不同的根）$/))return 'Non-real roots ('+m[1]+' distinct)';
    if(m=word.match(/^按 (.+?) 的顺序消元。用各式的首项相消，再用已有等式约去重复项，得到等价的多项式组。(.+)$/))return 'Eliminate '+m[1].replaceAll('、',', ')+' in order. Cancel leading terms and reduce with the existing equations to obtain an equivalent system.'+m[2];
    if(m=word.match(/^将每组候选代回 (\d+) 条原式。保留 (\d+) 组解。按有理数、二次根式或代数数进行精确检验。$/))return 'Substitute each solution into the '+m[1]+' equations. '+m[2]+' solutions pass exact checks using rationals, quadratic radicals or algebraic numbers.';
    if(m=word.match(/^(移动|移除)?第 (\d+) 条方程$/))return (m[1]?t(m[1])+' equation ':'Equation ')+m[2];
    if(m=word.match(/^第 ([\d –]+) 项(.*)$/))return (m[1].includes('–')?'Terms ':'Term ')+m[1]+m[2];
    if(m=word.match(/^前 (\d+) 项(和|积)$/))return (m[2]==='和'?'Sum':'Product')+' to '+m[1];
    if(m=word.match(/^在 (.+?) 中取 n = (\d+)，得 (.+)。$/))return 'Substitute n = '+m[2]+' into '+m[1]+' to get '+m[3]+'.';
    if(m=word.match(/^(.*)。前 (\d+) 项(和|积)为 (.+?)，再(加|乘)第 (\d+) 项，得到 (.+)。$/))return m[1]+'. '+(m[3]==='和'?'The sum':'The product')+' up to term '+m[2]+' is '+m[4]+'. '+(m[5]==='加'?'Add':'Multiply by')+' term '+m[6]+' to get '+m[7]+'.';
    if(m=word.match(/^\/ (\d+) 页$/))return '/ '+m[1];
    if(m=word.match(/^(\d+) 点 · (\d+) 线段 · (\d+) 圆$/))return m[1]+' points · '+m[2]+' segments · '+m[3]+' circles';
    if(m=word.match(/^面积 (.+?) 周长 (.+)$/))return 'Area '+m[1]+' · Perimeter '+m[2];
    if(m=word.match(/^最长边的平方减去另两边的平方和，得到 (.+?)。用底乘高的一半，(.+)。$/))return 'The square of the longest side minus the sum of the other two squares is '+m[1]+'. Half the base times the height gives '+m[2]+'.';
    if(m=word.match(/^由 (.+?)，展开、相减消去二次项。解两条中垂线方程得 (.+?)，半径为 (.+)。$/))return 'Expand '+m[1]+' and subtract to eliminate quadratic terms. Solve the two perpendicular bisectors to get '+m[2]+' with radius '+m[3]+'.';
    if(m=word.match(/^最长宽高分别为 (\d+) 和 (\d+) 像素。保持比例，只缩小，不放大。$/))return 'Up to '+m[1]+' × '+m[2]+' px. Keeps the original proportions and never upscales.';
    if(m=word.match(/^已生成 · (.+?) 模块 · 容错 (.+)$/))return 'Ready · '+m[1]+' modules · Level '+m[2];
    if(m=word.match(/^已生成 (\d+) 个 UUID，点「复制全部」复制到剪贴板$/))return m[1]+' UUIDs generated. Click Copy all to use them.';
    if(m=word.match(/^(\d+) 个$/))return m[1];
    if(m=word.match(/^已生成 · (.+?) · 版本 (.+)$/))return 'Ready · '+t(m[1])+' · Version '+m[2];
    if(/[\u3400-\u9fff]/.test(word)){
      // Preserve mathematical notation. Apply a partial template only when every word is known.
      const result=word.replace(/[\u3400-\u9fff]+/g,k=>s[k]?' '+s[k]+' ':k);
      if(!/[\u3400-\u9fff]/.test(result))return result.replace(/[、，]/g,', ').replace(/。/g,'. ').replace(/ +([,.])/g,'$1').replace(/ +/g,' ').trim();
    }
  }];
})();
