  /* 积分页专用交互，由 build-calculus.mjs 内联到共享页面脚本。 */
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
      show('<p class="msgerr">' + escapeCalcText(err.message || "积分计算失败，请检查函数和积分区间。") + "</p>");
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
    h += '<details class="derivation"><summary><span class="method">' + escapeCalcText(method) +
      '</span><span class="step-count"><span class="more">查看推导 · ' + count +
      ' 步</span><span class="less">收起推导</span></span></summary><ol class="steps integ-steps">';
    r.steps.forEach(function(step){
      var finish = combine && step === last;
      h += "<li><strong>" + escapeCalcText(step.rule) + (finish ? "并加上积分常数" : "") + "</strong>" +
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
    if (r.note) h += '<p class="answer-note">' + escapeCalcText(r.note) + "</p>";
    if (exact && !r.divergent && r.exact !== r.approxText) {
      h += '<p class="answer-note">数值核对　' + escapeCalcText(r.approxText) + "</p>";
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
