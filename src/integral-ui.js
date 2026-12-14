  /* 积分页专用交互，由 build-calculus.mjs 内联到共享页面脚本。 */
  function initIntegralControls(){
    var appearance = el("appearance");
    var trigger = appearance.querySelector("summary");
    function closeAppearance(){
      appearance.open = false;
      trigger.focus({preventScroll:true});
    }
    el("skins").addEventListener("click", function(e){
      if (e.target.closest("button")) closeAppearance();
    });
    document.addEventListener("keydown", function(e){
      if (e.key === "Escape" && appearance.open) closeAppearance();
    });
    function dismissOutside(e){
      if (!appearance.contains(e.target)) appearance.open = false;
    }
    document.addEventListener("click", dismissOutside);
    document.addEventListener("focusin", dismissOutside);

    var desktop = window.matchMedia("(min-width:851px)");
    function arrangeTools(){
      document.querySelectorAll(".input-aids details").forEach(function(panel){
        if (desktop.matches) panel.removeAttribute("name");
        else panel.setAttribute("name", "input-aids");
      });
      el("keyPanel").open = desktop.matches;
      el("examplePanel").open = desktop.matches;
    }
    arrangeTools();
    desktop.addEventListener("change", arrangeTools);
  }

  function escapeIntegralText(value){
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  // 只把完整的简单指数排成上标，保留嵌套表达式的分组。
  function mathHTML(value){
    var html = escapeIntegralText(value)
      .replace(/\bpi\b/g, "π")
      .replace(/\babs\(([^()]+)\)/g, "|$1|");
    // 连续幂保留 ^，避免把 x^2^3 误排成 x 的 23 次方。
    if (!/\^\s*(?:-?[\d.]+|x|\([^()]*\))\s*\^/.test(html)) {
      html = html.replace(/\bexp\(([^()]+)\)/g, "e<sup>$1</sup>")
        .replace(/\^\(([^()]*)\)/g, "<sup>$1</sup>")
        .replace(/\^(-?\d+(?:\.\d+)?|x)\b/g, "<sup>$1</sup>");
    }
    return html
      .replace(/\bsqrt\(/g, "√(")
      .replace(/\b([xCeuv])\b/g, "<i>$1</i>")
      .replace(/\s*\*\s*/g, " · ")
      .replace(/-/g, "−");
  }

  function boundedIntegral(lower, upper){
    function bound(s){
      if (/^\+?(inf(inity)?|∞)$/i.test(s)) return "+∞";
      if (/^-(inf(inity)?|∞)$/i.test(s)) return "−∞";
      return mathHTML(s);
    }
    return '<span class="bounded">∫<span class="bounds"><sub>' + bound(lower) +
      "</sub><sup>" + bound(upper) + "</sup></span></span>";
  }

  function previewIntegral(c){
    var info = el("fxinfo");
    info.classList.toggle("field-error", !!c.err);
    el("fx").setAttribute("aria-invalid", String(!!c.err));
    if (c.err){
      info.textContent = el("fx").value.trim() ? c.err : "请输入函数，例如 x*cos(x)。";
      return null;
    }
    var symbol = S.op === "defint"
      ? boundedIntegral(el("intA").value.trim() || "a", el("intB").value.trim() || "b") : "∫";
    info.innerHTML = '<span class="math">' + symbol + " " + mathHTML(c.src.trim()) + " d<i>x</i></span>";
    return c.node;
  }

  function resetBoundError(field){
    field.removeAttribute("aria-invalid");
    el(field.id + "Error").textContent = "";
  }
  function clearBoundErrors(){
    resetBoundError(el("intA"));
    resetBoundError(el("intB"));
  }
  function checkBound(field, point){
    resetBoundError(field);
    if (!point.bad && field.value.trim()) return true;
    field.setAttribute("aria-invalid", "true");
    el(field.id + "Error").textContent = field.value.trim()
      ? "请输入常数表达式或无穷大，例如 pi/2。"
      : "请填写积分" + (field.id === "intA" ? "下限" : "上限") + "。";
    return false;
  }

  function calculateIntegral(op){
    var node = preview();
    if (!node) { el("fx").focus(); return; }
    try {
      if (op === "integ") runInteg(node);
      else runDefint(node);
    } catch (err){
      show('<p class="msgerr">' + escapeIntegralText(err.message || "积分计算失败，请检查函数和积分区间。") + "</p>");
    }
    if (el("out").childElementCount && window.matchMedia("(max-width:850px)").matches){
      var panel = el("out").closest("section");
      if (panel.getBoundingClientRect().bottom > window.innerHeight) {
        panel.scrollIntoView({block:"nearest",behavior:"instant"});
      }
    }
  }

  function runInteg(node){
    var r = C.integrate(node, "x", {explain:true});
    if (!r.ok){
      show('<p class="msgerr">当前积分规则无法求出这个函数的初等原函数。若只需要区间上的积分值，请选择「定积分」并填写上下限。</p>');
      return;
    }
    var sign = r.displayText.includes("…") ? " ≈ " : " = ";
    var h = '<div class="answer-line math"><span class="lhs"><i>F</i>(<i>x</i>)' +
      sign + "</span>" + mathHTML(r.displayText) + "</div>";
    lastReport = "∫(" + el("fx").value.trim() + ") dx" + sign + r.displayText;
    if (!r.steps.length) { show(h); return; }
    var last = r.steps[r.steps.length - 1];
    var method = last.method || last.rule;
    var combine = !!last.method;
    var count = r.steps.length + (combine ? 0 : 1);
    h += '<details class="derivation"><summary><span class="method">' + escapeIntegralText(method) +
      '</span><span class="step-count"><span class="more">查看推导 · ' + count +
      ' 步</span><span class="less">收起推导</span></span></summary><ol class="steps integ-steps">';
    r.steps.forEach(function(step){
      var finish = combine && step === last;
      h += "<li><strong>" + escapeIntegralText(step.rule) + (finish ? "并加上积分常数" : "") + "</strong>" +
        (step.detail ? "<div>" + mathHTML(step.detail) + "</div>" : "") +
        '<div class="integ-equation math">' + mathHTML(step.equation + (finish ? " + C" : "")) + "</div></li>";
    });
    if (!combine) h += "<li>加上任意积分常数 <i>C</i>。</li>";
    show(h + "</ol></details>");
  }

  function runDefint(node){
    var pa = readPoint(el("intA"), "积分下限");
    var pb = readPoint(el("intB"), "积分上限");
    var validA = checkBound(el("intA"), pa);
    var validB = checkBound(el("intB"), pb);
    if (!validA || !validB){
      el(validA ? "intB" : "intA").focus();
      return;
    }
    var r = C.definiteIntegral(node, pa.a, pb.a);
    var exact = r.exact && Array.from(r.exact.matchAll(/\/(\d+)\b/g)).every(function(match){
      return Number(match[1]) <= 10000;
    });
    var value = r.divergent ? "发散" : exact ? r.exact : fmt(r.numeric, 10);
    var sign = r.divergent ? "　" : exact ? " = " : " ≈ ";
    var interval = boundedIntegral(pa.text, pb.text);
    var h = '<div class="answer-line math"><span class="lhs">' + interval +
      " <i>f</i>(<i>x</i>) d<i>x</i>" + sign + "</span>" + mathHTML(value) + "</div>";
    if (r.note) h += '<p class="answer-note">' + escapeIntegralText(r.note) + "</p>";
    if (exact && !r.divergent && r.exact !== r.approxText) {
      h += '<p class="answer-note">数值核对　' + escapeIntegralText(r.approxText) + "</p>";
    }
    show(h);
    lastReport = "∫[" + pa.text + ", " + pb.text + "] (" + el("fx").value.trim() + ") dx" + sign + value;

    var a = pa.num, b = pb.num;
    if (!r.divergent){
      PLOT.overlay = {type:"area", a:a, b:b};
      PLOT.label = isFinite(a) && isFinite(b) ? "阴影标出积分区间" : "阴影仅展示当前范围内的积分区间";
    }
    fitIntegralInterval(a, b);
  }

  function fitIntegralInterval(a, b){
    var left = isFinite(a) ? a : (isFinite(b) ? b : 0) + Math.sign(a) * 8;
    var right = isFinite(b) ? b : (isFinite(a) ? a : 0) + Math.sign(b) * 8;
    var pad = Math.max(Math.abs(right - left) * 0.25, 1);
    PLOT.xmin = Math.min(left, right) - pad;
    PLOT.xmax = Math.max(left, right) + pad;
    autoY();
    plotDraw();
  }

  function drawIntegralTicks(g, w, height, X, Y, stepX, stepY){
    var xAxis = Math.min(height - 24, Math.max(16, Y(0)));
    var yAxis = Math.min(w - 16, Math.max(36, X(0)));
    g.save();
    g.font = '12px "Segoe UI", sans-serif';
    g.textAlign = "center";
    var firstX = Math.ceil(PLOT.xmin / stepX), previousRight = 0;
    for (var i = 0; i <= 10; i++){
      var x = (firstX + i) * stepX;
      if (x > PLOT.xmax) break;
      var label = fmt(x, 4);
      var half = g.measureText(label).width / 2 + 3;
      var px = X(x);
      if (px < previousRight + half || px >= w - half || Math.abs(px - yAxis) < half + 8) continue;
      var curveY = PLOT.node ? Y(safeEval(PLOT.node, x)) : NaN;
      var offset = xAxis > 22 && curveY > xAxis && curveY < xAxis + 23 ? -8 : 16;
      g.fillText(label, px, xAxis + offset);
      previousRight = px + half;
    }
    g.textAlign = "right";
    var firstY = Math.ceil(PLOT.ymin / stepY);
    for (var j = 0; j <= 7; j++){
      var y = (firstY + j) * stepY;
      if (y > PLOT.ymax) break;
      if (Math.abs(Y(y) - xAxis) > 16) g.fillText(fmt(y, 4), yAxis - 8, Y(y) + 4);
    }
    if (X(0) === yAxis && Y(0) === xAxis) g.fillText("0", yAxis - 7, xAxis + 16);
    g.restore();
  }

  function updateIntegralLegend(){
    var info = el("plotinfo");
    var description = PLOT.node ? "f(x) = " + el("fx").value.trim() : "";
    info.innerHTML = description
      ? '<span class="line-key"><span class="math">' + mathHTML(description) + "</span></span>" : "";
    if (PLOT.showDeriv && PLOT.node){
      info.innerHTML += '<span class="line-key derivative"><span class="math">f′(<i>x</i>)</span></span>';
      description += " 和导数曲线";
    }
    if (PLOT.label) info.innerHTML += "<span>" + escapeIntegralText(PLOT.label) + "</span>";
    el("plot").setAttribute("aria-label", description || "等待输入有效函数");
  }
