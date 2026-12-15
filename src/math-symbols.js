  var SYMS = [
    { t: "x", v: "x" }, { t: "+", v: "+" }, { t: "−", v: "-" }, { t: "×", v: "*" }, { t: "÷", v: "/" },
    { t: "^", v: "^" }, { t: "(", v: "(" }, { t: ")", v: ")" }, { t: "x²", v: "^2" },
    { t: "π", v: "pi" }, { t: "e", v: "e" }, { t: "e^x", v: "e^" },
    { t: "sin", v: "sin(", fn: true }, { t: "cos", v: "cos(", fn: true }, { t: "tan", v: "tan(", fn: true },
    { t: "csc", v: "csc(", fn: true }, { t: "sec", v: "sec(", fn: true }, { t: "cot", v: "cot(", fn: true },
    { t: "arcsin", v: "asin(", fn: true }, { t: "arccos", v: "acos(", fn: true }, { t: "arctan", v: "atan(", fn: true },
    { t: "ln", v: "ln(", fn: true }, { t: "√", v: "sqrt(", fn: true }, { t: "|x|", v: "abs(", fn: true }
  ];
  // 所有数学输入共用同一插入规则，光标、选区和输入事件留给当前输入框。
  function insertMathKey(inp, v){
    if (!inp || inp.disabled || inp.readOnly) return;
    var a=inp.selectionStart, b=inp.selectionEnd;
    if (typeof a !== "number") a=b=inp.value.length;
    var selected=inp.value.slice(a,b);
    if (v==="⌫"){v="";if(a===b)a=Math.max(0,a-1);}
    else if(selected&&v.endsWith("("))v+=selected+")";
    else if(selected&&(v==="^2"||v==="^3"))v="("+selected+")"+v;
    if(inp.maxLength>0&&inp.value.length-b+a+v.length>inp.maxLength){
      inp.setCustomValidity("输入太长，请先化简一部分再插入。");
      inp.reportValidity();
      inp.setCustomValidity("");
      return;
    }
    inp.focus({preventScroll:true});
    inp.setRangeText(v,a,b,"end");
    var caret=a+v.length;
    inp.setSelectionRange(caret, caret);
    inp.dispatchEvent(new Event("input",{bubbles:true}));
    if(inp.tagName==="TEXTAREA"&&caret===inp.value.length)inp.scrollTop=inp.scrollHeight;
  }
