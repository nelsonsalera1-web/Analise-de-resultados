/* =========================================================
   Análise de Resultados · GPS — camada de tela
   O que faz conta está em engine.js (ENG). Aqui só desenhamos.
   ========================================================= */
"use strict";
var E = ENG;

/* ---------- atalhos ---------- */
function $(id){ return document.getElementById(id); }
function esc(s){
  return String(s==null?"":s).replace(/[&<>"']/g,function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
  });
}
function toast(msg, ms){
  var t=$("toast"); t.textContent=msg; t.classList.add("show");
  clearTimeout(t._t); t._t=setTimeout(function(){t.classList.remove("show");}, ms||2800);
}

/* =========================================================
   ESTADO
   ========================================================= */
var SENHA = "Sordile.321";
var CHAVE_COMENT = "arGPS.coment.v1";
var CHAVE_CFG = "arGPS.cfgMC.v1";

var APP = {
  previa:  { re:null, compras:null, ajustes:null, sra:null },  // o que a importação leu
  re:[], compras:[], ajustes:[], sra:[],                        // linhas padronizadas
  comps:[],                                                     // todas as competências do 07.5 (asc)
  dic:{ pec:new Map(), cr:new Map(), sup:new Map(), conta:new Map() },
  overrides:{},
  filtro:{ comps:new Set(), pecs:new Set(), crs:new Set(), sups:new Set(), contas:new Set() },
  sens:"media",
  tab:"destaques",
  mtx:{ metrica:"liquido", abertos:new Set() },
  ord:{},
  coment:{ geral:{}, escopo:{} },
  escAtual:null,
  pecExpandido:false
};

var ARQUIVOS = {
  re: {
    titulo:"07.5 · Receitas e Despesas",
    desc:"Resultado por competência e centro de custo (PEC e CR). É a base para ROB, ROL, Imposto e MC.",
    esperado:["PEC","CR","CC. SUP","CONTA","VL_REALIZADO_"],
    assinatura:["PEC","CC. SUP","VL_REALIZADO_"]
  },
  compras: {
    titulo:"Compras",
    desc:"Despesas com fornecedores por competência. Ajuda a explicar variações por fornecedor, além do centro de custo.",
    esperado:["FORNECEDOR","PEC","CR","CONTA","Tot. VL. Contábil"],
    assinatura:["FORNECEDOR","Tot. VL. Contábil"]
  },
  ajustes: {
    titulo:"Ajustes Gerenciais",
    desc:"Realocações de competência entre receita e despesa. Só os ATIVOS entram na conta.",
    esperado:["DESCRICAO","CONTA_CONTABIL","VALOR_CALC","COMPETENCIA","PEC","STATUS"],
    assinatura:["VALOR_CALC","STATUS","COMPETENCIA"]
  },
  sra: {
    titulo:"SRA · Quadro de pessoas",
    desc:"Colaboradores por CR. Usamos salário, admissão e demissão para estimar custo de pessoal e variação de headcount.",
    esperado:["CR","Dt Admissao","RA ANTEAUM","Situacao"],
    assinatura:["Dt Admissao","Dt Demissao","CR"]
  }
};

/* =========================================================
   LOGIN
   ========================================================= */
function tryLogin(){
  var val=$("pw").value, err=$("loginErr");
  if(val===SENHA){
    $("login").style.display="none";
    $("app").style.display="block";
    err.textContent="";
  }else{
    err.textContent="Senha incorreta. Tente novamente.";
    $("pw").select();
  }
}
$("loginBtn").addEventListener("click",tryLogin);
$("pw").addEventListener("keydown",function(e){ if(e.key==="Enter") tryLogin(); });
$("logout").addEventListener("click",function(){
  $("app").style.display="none";
  $("login").style.display="flex";
  $("pw").value=""; $("pw").focus();
});

/* =========================================================
   IMPORTAÇÃO — 4 quadros
   ========================================================= */
var ICON_FILE='<svg viewBox="0 0 24 24" fill="none"><path d="M14 3v4a1 1 0 0 0 1 1h4M8 13h8M8 17h5M9 3h5l5 5v11a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
var ICON_UP='<svg class="di" viewBox="0 0 24 24" fill="none"><path d="M12 15V4m0 0 4 4m-4-4L8 8m-4 8v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
var ICON_CHECK='<svg viewBox="0 0 24 24" fill="none"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function buildCards(){
  var wrap=$("cards"); wrap.innerHTML="";
  Object.keys(ARQUIVOS).forEach(function(key){
    var cfg=ARQUIVOS[key];
    var card=document.createElement("div");
    card.className="card"; card.id="card-"+key;
    card.innerHTML=
      '<div class="card-head">'+
        '<div class="file-ico">'+ICON_FILE+'</div>'+
        '<div style="flex:1;min-width:0"><h3>'+cfg.titulo+'</h3><p class="desc">'+cfg.desc+'</p></div>'+
        '<span class="status-pill empty" id="pill-'+key+'"><span class="dot"></span>Aguardando</span>'+
      '</div>'+
      '<div class="card-body">'+
        '<div class="drop" id="drop-'+key+'">'+ICON_UP+
          '<p><b>Clique para selecionar</b> ou arraste aqui</p><small>Arquivo Excel (.xlsx)</small>'+
          '<input type="file" id="input-'+key+'" accept=".xlsx,.xls">'+
        '</div>'+
        '<div class="readout" id="readout-'+key+'" style="display:none"></div>'+
      '</div>';
    wrap.appendChild(card);

    var input=card.querySelector("#input-"+key), drop=card.querySelector("#drop-"+key);
    drop.addEventListener("click",function(){ input.click(); });
    input.addEventListener("change",function(e){ if(e.target.files[0]) lerArquivo(key,e.target.files[0]); });
    drop.addEventListener("dragover",function(e){ e.preventDefault(); drop.classList.add("dragover"); });
    drop.addEventListener("dragleave",function(){ drop.classList.remove("dragover"); });
    drop.addEventListener("drop",function(e){
      e.preventDefault(); drop.classList.remove("dragover");
      if(e.dataTransfer.files[0]) lerArquivo(key,e.dataTransfer.files[0]);
    });
  });
}
buildCards();

function setPill(key,tipo,texto){
  var p=$("pill-"+key);
  p.className="status-pill "+tipo;
  p.innerHTML='<span class="dot"></span>'+texto;
}

function lerArquivo(key,file){
  setPill(key,"empty",'<span class="spin"></span>Lendo…');
  var reader=new FileReader();
  reader.onload=function(ev){
    try{
      var wb=XLSX.read(new Uint8Array(ev.target.result),{type:"array"});
      var ws=wb.Sheets[wb.SheetNames[0]];
      var linhas=XLSX.utils.sheet_to_json(ws,{defval:null,raw:true});
      var headers=linhas.length?Object.keys(linhas[0]):[];
      processar(key,file.name,headers,linhas);
    }catch(err){
      console.error(err);
      setPill(key,"err","Erro ao ler");
      toast("Não consegui ler "+file.name+". Confira se é um Excel válido.");
    }
  };
  reader.readAsArrayBuffer(file);
}

function processar(key,fileName,headers,linhas){
  var cfg=ARQUIVOS[key];
  var assinBate=cfg.assinatura.filter(function(c){return E.hasCol(headers,c);}).length;
  var pareceCerto=assinBate>=Math.ceil(cfg.assinatura.length*0.6);
  var faltando=cfg.esperado.filter(function(c){return !E.hasCol(headers,c);});

  var res={ fileName:fileName, headers:headers, brutas:linhas, total:linhas.length,
            comps:new Set(), pecs:new Set(), crs:new Set(), warns:[], pareceCerto:pareceCerto, faltando:faltando };

  if(key==="re"){
    var rows=E.lerRE(linhas); res.rows=rows; var soma=0;
    rows.forEach(function(r){
      res.comps.add(r.comp);
      if(r.pec) res.pecs.add(r.pec);
      if(r.cr) res.crs.add(r.cr);
      soma+=r.valor;
    });
    res.soma=soma;
    res.temCR=E.hasCol(headers,"CR");
    res.semPec=linhas.length-rows.filter(function(r){return r.pec;}).length;
    if(!res.temCR) res.warns.push(["w","Este 07.5 não tem a coluna CR — o resultado ficará só no nível PEC. Reexporte com CR para o detalhe por centro de custo."]);
    if(res.semPec>0) res.warns.push(["i","<b>"+E.fmtInt(res.semPec)+"</b> linha(s) sem código numérico de PEC ficam fora do agrupamento por PEC (mas continuam no total geral)."]);
  }
  else if(key==="compras"){
    var rc=E.lerCompras(linhas); res.rows=rc; var s2=0, forn=new Set();
    rc.forEach(function(r){ res.comps.add(r.comp); if(r.pec)res.pecs.add(r.pec); if(r.cr)res.crs.add(r.cr); if(r.fornecedor)forn.add(r.fornecedor); s2+=r.valor; });
    res.soma=s2; res.fornecedores=forn.size;
  }
  else if(key==="ajustes"){
    var ra=E.lerAjustes(linhas); res.rows=ra; var ativos=0,inativos=0,sa=0;
    ra.forEach(function(r){ res.comps.add(r.comp); if(r.pec)res.pecs.add(r.pec); if(r.cr)res.crs.add(r.cr);
      if(r.ativo){ativos++; sa+=r.valor;} else inativos++; });
    res.ativos=ativos; res.inativos=inativos; res.somaAtivo=sa;
  }
  else if(key==="sra"){
    var rs=E.lerSRA(linhas); res.rows=rs; var comSal=0,comAdm=0,comDem=0,somaSal=0;
    rs.forEach(function(p){ if(p.cr) res.crs.add(p.cr);
      if(p.salario>0){comSal++; somaSal+=p.salario;}
      if(p.adm)comAdm++; if(p.dem)comDem++; });
    res.comSalario=comSal; res.comAdm=comAdm; res.comDem=comDem; res.somaSal=somaSal;
    res.warns.push(["i","O salário é lido da coluna <b>RA ANTEAUM</b> (a coluna “SALARIO” vem zerada nesta exportação)."]);
    if(comSal===0) res.warns.push(["e","Nenhum salário encontrado. Confira se a coluna <b>RA ANTEAUM</b> existe nesta exportação."]);
  }

  if(!pareceCerto) res.warns.unshift(["e","Este arquivo não parece ser o <b>"+cfg.titulo+"</b>. Confira se subiu no quadro certo."]);
  if(faltando.length && pareceCerto) res.warns.push(["w","Colunas esperadas que não encontrei: "+faltando.join(", ")+"."]);

  APP.previa[key]=res;
  renderReadout(key,res);
  renderResumoImport();
}

function faixaCobertura(comps, ref){
  var arr=Array.from(comps).sort(function(a,b){return a-b;});
  if(!ref || ref.min==null){ if(!arr.length) return {html:"",meses:[]}; ref={min:arr[0],max:arr[arr.length-1]}; }
  var meses=E.compSeq(ref.min, ref.max);
  var ticks=meses.map(function(mm){
    return '<div class="cover-tick '+(comps.has(mm)?"on":"")+'" title="'+E.compLabel(mm)+'"></div>';
  }).join("");
  return { html:ticks, meses:meses };
}

function renderReadout(key,res){
  var box=$("readout-"+key), drop=$("drop-"+key);
  drop.style.display="none"; box.style.display="block";

  var temErro=res.warns.some(function(w){return w[0]==="e";});
  var temWarn=res.warns.some(function(w){return w[0]==="w";});
  setPill(key, temErro?"err":temWarn?"warn":"ok", temErro?"Confira o arquivo":temWarn?"Lido com avisos":"Lido com sucesso");

  var compArr=Array.from(res.comps).sort(function(a,b){return a-b;});
  var compRange=compArr.length ? E.compLabel(compArr[0])+" → "+E.compLabel(compArr[compArr.length-1]) : "—";

  var statsHtml="";
  if(key==="re"){
    statsHtml='<div class="stat"><div class="k">Linhas</div><div class="v num">'+E.fmtInt(res.total)+'</div></div>'+
      '<div class="stat"><div class="k">PECs</div><div class="v num">'+E.fmtInt(res.pecs.size)+'</div></div>'+
      '<div class="stat"><div class="k">CRs</div><div class="v num">'+(res.temCR?E.fmtInt(res.crs.size):"—")+'</div></div>';
  } else if(key==="compras"){
    statsHtml='<div class="stat"><div class="k">Linhas</div><div class="v num">'+E.fmtInt(res.total)+'</div></div>'+
      '<div class="stat"><div class="k">Fornecedores</div><div class="v num">'+E.fmtInt(res.fornecedores)+'</div></div>'+
      '<div class="stat"><div class="k">CRs</div><div class="v num">'+E.fmtInt(res.crs.size)+'</div></div>';
  } else if(key==="ajustes"){
    statsHtml='<div class="stat"><div class="k">Ajustes</div><div class="v num">'+E.fmtInt(res.total)+'</div></div>'+
      '<div class="stat"><div class="k">Ativos</div><div class="v num">'+E.fmtInt(res.ativos)+'</div></div>'+
      '<div class="stat"><div class="k">Inativos</div><div class="v num">'+E.fmtInt(res.inativos)+'</div></div>';
  } else {
    statsHtml='<div class="stat"><div class="k">Pessoas</div><div class="v num">'+E.fmtInt(res.total)+'</div></div>'+
      '<div class="stat"><div class="k">Com salário</div><div class="v num">'+E.fmtInt(res.comSalario)+'</div></div>'+
      '<div class="stat"><div class="k">CRs</div><div class="v num">'+E.fmtInt(res.crs.size)+'</div></div>';
  }

  var coverHtml="";
  if(key!=="sra" && res.comps.size){
    var ref=APP.previa.re && APP.previa.re.comps.size ?
      { min:Math.min.apply(null,Array.from(APP.previa.re.comps)), max:Math.max.apply(null,Array.from(APP.previa.re.comps)) } : null;
    var fx=faixaCobertura(res.comps, ref);
    coverHtml='<div class="cover"><div class="cover-label"><span class="t">Cobertura de competências</span>'+
      '<span class="r">'+res.comps.size+' '+(res.comps.size===1?"mês":"meses")+'</span></div>'+
      '<div class="cover-strip">'+fx.html+'</div><div class="cover-legend">'+compRange+'</div></div>';
  }

  var warnHtml = res.warns.length ? '<div class="warns">'+res.warns.map(function(w){
    var t=w[0], txt=w[1];
    var ico = t==="e" ? '<svg viewBox="0 0 24 24" fill="none"><path d="M12 8v5m0 3h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      : t==="w" ? '<svg viewBox="0 0 24 24" fill="none"><path d="M12 9v4m0 3h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none"><path d="M12 16v-4m0-4h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    return '<div class="warn-item '+t+'">'+ico+'<div>'+txt+'</div></div>';
  }).join("")+'</div>' : "";

  box.innerHTML='<div class="filename">'+ICON_CHECK+'<span>'+esc(res.fileName)+'</span></div>'+
    '<div class="stats">'+statsHtml+'</div>'+coverHtml+warnHtml+
    '<div class="replace-row"><button class="mini-btn" data-trocar="'+key+'">Trocar arquivo</button></div>';

  box.querySelector("[data-trocar]").addEventListener("click",function(){ trocar(key); });
}

function trocar(key){
  APP.previa[key]=null;
  $("readout-"+key).style.display="none"; $("readout-"+key).innerHTML="";
  $("drop-"+key).style.display="block"; $("input-"+key).value="";
  setPill(key,"empty","Aguardando");
  renderResumoImport();
}

function renderResumoImport(){
  var d=APP.previa;
  var algum=Object.keys(d).some(function(k){return d[k];});
  $("summary").style.display=algum?"block":"none";
  $("ctaRow").style.display=algum?"flex":"none";
  if(!algum) return;

  var items=[];
  if(d.re && d.re.comps.size){
    var arr=Array.from(d.re.comps).sort(function(a,b){return a-b;});
    items.push({cls:"",ct:"Período do resultado (07.5)",
      cv:E.compLabel(arr[0])+" → "+E.compLabel(arr[arr.length-1])+" <small>· "+arr.length+" meses</small>"});
  }
  if(d.re && d.compras && d.re.temCR){
    var o1=Array.from(d.compras.crs).filter(function(c){return !d.re.crs.has(c);});
    items.push({cls:o1.length?"attn":"good",ct:"CRs do Compras vs. 07.5",
      cv:o1.length? o1.length+" CR fora do 07.5 <small>de "+d.compras.crs.size+"</small>" : "Todos batem <small>· "+d.compras.crs.size+" CRs</small>"});
  }
  if(d.re && d.sra && d.re.temCR){
    var o2=Array.from(d.sra.crs).filter(function(c){return !d.re.crs.has(c);});
    items.push({cls:o2.length?"attn":"good",ct:"CRs do SRA vs. 07.5",
      cv:o2.length? o2.length+" CR fora do 07.5 <small>de "+d.sra.crs.size+"</small>" : "Todos batem <small>· "+d.sra.crs.size+" CRs</small>"});
  }
  if(d.re && d.compras && d.re.comps.size && d.compras.comps.size){
    var comum=Array.from(d.compras.comps).filter(function(c){return d.re.comps.has(c);}).sort(function(a,b){return a-b;});
    if(comum.length) items.push({cls:"",ct:"Período com Compras e Resultado",
      cv:E.compLabel(comum[0])+" → "+E.compLabel(comum[comum.length-1])+" <small>· "+comum.length+" meses</small>"});
  }
  if(d.ajustes) items.push({cls:"",ct:"Ajustes ativos",
    cv:E.fmtInt(d.ajustes.ativos)+" <small>de "+E.fmtInt(d.ajustes.total)+" lançamentos</small>"});

  $("crossGrid").innerHTML=items.map(function(it){
    return '<div class="cross '+it.cls+'"><div class="ct">'+it.ct+'</div><div class="cv num">'+it.cv+'</div></div>';
  }).join("");

  var btn=$("goCalc"), note=$("ctaNote");
  var faltam=Object.keys(ARQUIVOS).filter(function(k){return !d[k];}).map(function(k){return ARQUIVOS[k].titulo;});
  var reOk = d.re && !d.re.warns.some(function(w){return w[0]==="e";});
  if(faltam.length===0 && reOk){
    btn.disabled=false;
    note.textContent="Tudo lido. Pode analisar.";
  }else{
    btn.disabled=true;
    note.textContent = faltam.length ? "Faltam: "+faltam.join(", ")+"." : "Confira o arquivo 07.5 antes de continuar.";
  }
}

/* =========================================================
   PREPARAÇÃO DOS DADOS  (importação -> análise)
   ========================================================= */
$("goCalc").addEventListener("click", function(){
  prepararDados();
  $("viewImport").classList.add("hidden");
  $("viewAnalise").classList.remove("hidden");
  $("stepBadge").textContent="Etapa 2 de 2 · Análise";
  $("voltarImport").classList.remove("hidden");
  window.scrollTo(0,0);
});
$("voltarImport").addEventListener("click", function(){
  $("viewAnalise").classList.add("hidden");
  $("viewImport").classList.remove("hidden");
  $("stepBadge").textContent="Etapa 1 de 2 · Importação";
  $("voltarImport").classList.add("hidden");
  window.scrollTo(0,0);
});

function prepararDados(){
  APP.re      = APP.previa.re ? APP.previa.re.rows : [];
  APP.compras = APP.previa.compras ? APP.previa.compras.rows : [];
  APP.ajustes = APP.previa.ajustes ? APP.previa.ajustes.rows.filter(function(a){return a.ativo;}) : [];
  APP.sra     = APP.previa.sra ? APP.previa.sra.rows : [];

  carregarCfg();
  E.classificarLinhas(APP.re, APP.overrides);

  // dicionários para filtros e rótulos
  var dic={ pec:new Map(), cr:new Map(), sup:new Map(), conta:new Map() };
  APP.re.forEach(function(r){
    if(r.pec && !dic.pec.has(r.pec)) dic.pec.set(r.pec,{cod:r.pec,nome:E.rotulo(r.pecTxt),total:0});
    if(r.cr && !dic.cr.has(r.cr)) dic.cr.set(r.cr,{cod:r.cr,nome:E.rotulo(r.crTxt),pec:r.pec});
    if(r.sup && !dic.sup.has(r.sup)) dic.sup.set(r.sup,{cod:r.sup,nome:E.rotulo(r.supTxt)});
    if(r.conta && !dic.conta.has(r.conta)) dic.conta.set(r.conta,{cod:r.conta,nome:E.rotulo(r.contaTxt),sup:r.sup});
    if(r.pec) dic.pec.get(r.pec).total += r.valor;
  });
  APP.dic=dic;

  var cs=new Set(); APP.re.forEach(function(r){ cs.add(r.comp); });
  APP.comps=Array.from(cs).sort(function(a,b){return a-b;});

  // padrão: últimas 6 competências
  APP.filtro.comps=new Set(APP.comps.slice(-6));
  APP.filtro.pecs.clear(); APP.filtro.crs.clear(); APP.filtro.sups.clear(); APP.filtro.contas.clear();

  carregarComentarios();
  montarFiltros();
  render();
}

/* =========================================================
   CONFIGURAÇÃO DE MC (localStorage)
   ========================================================= */
function carregarCfg(){
  try{ APP.overrides = JSON.parse(localStorage.getItem(CHAVE_CFG)||"{}") || {}; }
  catch(e){ APP.overrides={}; }
}
function salvarCfg(){
  try{ localStorage.setItem(CHAVE_CFG, JSON.stringify(APP.overrides)); }catch(e){}
}

/* =========================================================
   FILTRO GLOBAL
   ========================================================= */
function montarFiltros(){
  montarChipsComp();
  montarChipsPec();
  ["cr","sup","conta"].forEach(montarBusca);
}

function montarChipsComp(){
  var box=$("compChips");
  box.innerHTML=APP.comps.slice().sort(function(a,b){return b-a;}).map(function(c){
    return '<button class="chip '+(APP.filtro.comps.has(c)?"on":"")+'" data-comp="'+c+'">'+E.compLabel(c)+'</button>';
  }).join("");
  Array.prototype.forEach.call(box.querySelectorAll("[data-comp]"),function(b){
    b.addEventListener("click",function(){
      var c=+b.dataset.comp;
      if(APP.filtro.comps.has(c)){
        if(APP.filtro.comps.size<=1){ toast("Deixe pelo menos uma competência selecionada."); return; }
        APP.filtro.comps.delete(c);
      } else APP.filtro.comps.add(c);
      montarChipsComp(); render();
    });
  });
}
$("compAll").addEventListener("click",function(){ APP.filtro.comps=new Set(APP.comps); montarChipsComp(); render(); });
$("comp6").addEventListener("click",function(){ APP.filtro.comps=new Set(APP.comps.slice(-6)); montarChipsComp(); render(); });

/* --- PEC em blocos clicáveis (backlog 1) --- */
function montarChipsPec(){
  var box=$("pecChips");
  box.classList.toggle("expanded", APP.pecExpandido);
  var lista=Array.from(APP.dic.pec.values());
  // ordena pelo tamanho (receita bruta) para os grandes aparecerem primeiro
  lista.sort(function(a,b){ return Math.abs(b.total)-Math.abs(a.total); });
  box.innerHTML=lista.map(function(p){
    return '<button class="chip pec '+(APP.filtro.pecs.has(p.cod)?"on":"")+'" data-pec="'+p.cod+'" title="'+esc(p.nome)+'">'+
      esc(p.nome.length>26?p.nome.slice(0,26)+"…":p.nome)+'<span class="pecval">'+p.cod+'</span></button>';
  }).join("");
  Array.prototype.forEach.call(box.querySelectorAll("[data-pec]"),function(b){
    b.addEventListener("click",function(){
      var c=b.dataset.pec;
      if(APP.filtro.pecs.has(c)) APP.filtro.pecs.delete(c); else APP.filtro.pecs.add(c);
      montarChipsPec(); render();
    });
  });
}
$("pecClear").addEventListener("click",function(){ APP.filtro.pecs.clear(); montarChipsPec(); render(); });
$("pecMore").addEventListener("click",function(){
  APP.pecExpandido=!APP.pecExpandido;
  $("pecMore").textContent=APP.pecExpandido?"ver menos":"ver todos";
  montarChipsPec();
});

/* --- CR / Conta Sup / Conta digitáveis (backlog 2) --- */
var MAPA_BUSCA={ cr:{input:"buscaCR",tags:"tagsCR",set:"crs",dic:"cr"},
                 sup:{input:"buscaSup",tags:"tagsSup",set:"sups",dic:"sup"},
                 conta:{input:"buscaConta",tags:"tagsConta",set:"contas",dic:"conta"} };

function opcoesDe(dim){
  var d=APP.dic[MAPA_BUSCA[dim].dic];
  var lista=Array.from(d.values());
  // cascata: CR limitado aos PECs marcados; Conta limitada às Contas Sup marcadas
  if(dim==="cr" && APP.filtro.pecs.size) lista=lista.filter(function(o){ return APP.filtro.pecs.has(o.pec); });
  if(dim==="conta" && APP.filtro.sups.size) lista=lista.filter(function(o){ return APP.filtro.sups.has(o.sup); });
  return lista;
}

function montarBusca(dim){
  var cfg=MAPA_BUSCA[dim], inp=$(cfg.input), wrap=inp.parentNode, lista=null, idx=-1;

  function fecha(){ if(lista){ lista.remove(); lista=null; idx=-1; } }
  function abre(){
    fecha();
    var termo=E.norm(inp.value);
    var ops=opcoesDe(dim).filter(function(o){
      if(APP.filtro[cfg.set].has(o.cod)) return false;
      if(!termo) return true;
      return E.norm(o.cod).indexOf(termo)>-1 || E.norm(o.nome).indexOf(termo)>-1;
    }).slice(0,60);
    lista=document.createElement("div"); lista.className="ac-list";
    lista.innerHTML = ops.length ? ops.map(function(o,i){
      return '<div class="ac-item" data-cod="'+esc(o.cod)+'" data-i="'+i+'"><span class="cod">'+esc(o.cod)+'</span><span class="nm">'+esc(o.nome)+'</span></div>';
    }).join("") : '<div class="ac-empty">Nada encontrado</div>';
    wrap.appendChild(lista);
    Array.prototype.forEach.call(lista.querySelectorAll("[data-cod]"),function(el){
      el.addEventListener("mousedown",function(ev){ ev.preventDefault(); seleciona(el.dataset.cod); });
    });
  }
  function seleciona(cod){
    APP.filtro[cfg.set].add(cod);
    inp.value=""; fecha(); montarTags(dim); render();
  }

  inp.addEventListener("focus",abre);
  inp.addEventListener("input",abre);
  inp.addEventListener("blur",function(){ setTimeout(fecha,120); });
  inp.addEventListener("keydown",function(e){
    if(!lista) return;
    var itens=lista.querySelectorAll("[data-cod]");
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();
      idx += e.key==="ArrowDown"?1:-1;
      if(idx<0) idx=itens.length-1; if(idx>=itens.length) idx=0;
      Array.prototype.forEach.call(itens,function(el,i){ el.classList.toggle("sel",i===idx); });
      if(itens[idx]) itens[idx].scrollIntoView({block:"nearest"});
    } else if(e.key==="Enter"){
      e.preventDefault();
      var alvo = idx>=0 ? itens[idx] : itens[0];
      if(alvo) seleciona(alvo.dataset.cod);
    } else if(e.key==="Escape") fecha();
  });
  montarTags(dim);
}

function montarTags(dim){
  var cfg=MAPA_BUSCA[dim], box=$(cfg.tags), d=APP.dic[cfg.dic];
  box.innerHTML=Array.from(APP.filtro[cfg.set]).map(function(cod){
    var o=d.get(cod);
    var nome=o?o.nome:cod;
    return '<span class="tag" title="'+esc(nome)+'">'+esc(cod)+' · '+esc(nome.length>16?nome.slice(0,16)+"…":nome)+
      '<button data-rm="'+esc(cod)+'">×</button></span>';
  }).join("");
  Array.prototype.forEach.call(box.querySelectorAll("[data-rm]"),function(b){
    b.addEventListener("click",function(){
      APP.filtro[cfg.set].delete(b.dataset.rm);
      montarTags(dim); render();
    });
  });
}

/* --- sensibilidade global e dinâmica (backlog 3) --- */
Array.prototype.forEach.call($("segSens").querySelectorAll("button"),function(b){
  b.addEventListener("click",function(){
    APP.sens=b.dataset.s;
    Array.prototype.forEach.call($("segSens").querySelectorAll("button"),function(x){ x.classList.toggle("on",x===b); });
    render();   // recalcula cartões, tabelas e matriz na hora
  });
});

$("btnLimparTudo").addEventListener("click",function(){
  APP.filtro.pecs.clear(); APP.filtro.crs.clear(); APP.filtro.sups.clear(); APP.filtro.contas.clear();
  APP.filtro.comps=new Set(APP.comps.slice(-6));
  montarFiltros(); render();
});

/* --- abas --- */
Array.prototype.forEach.call(document.querySelectorAll(".tab"),function(b){
  b.addEventListener("click",function(){
    APP.tab=b.dataset.tab;
    Array.prototype.forEach.call(document.querySelectorAll(".tab"),function(x){ x.classList.toggle("on",x===b); });
    ["destaques","consolidado","pessoas","resumo"].forEach(function(t){
      $("tab-"+t).classList.toggle("hidden", t!==APP.tab);
    });
    render();
  });
});

/* =========================================================
   CONTEXTO — tudo que as telas precisam, calculado uma vez
   ========================================================= */
function serie(rows, keyFn, valFn, labelFn){
  var m=new Map();
  for(var i=0;i<rows.length;i++){
    var r=rows[i], k=keyFn(r);
    if(k==null||k==="") continue;
    var e=m.get(k);
    if(!e){ e={chave:k, rotulo:labelFn?labelFn(r):k, por:new Map()}; m.set(k,e); }
    e.por.set(r.comp,(e.por.get(r.comp)||0)+valFn(r));
  }
  return m;
}
function valMC(r){ return r.classe==="FORA" ? 0 : r.valor; }
function valTudo(r){ return r.valor; }

function ctx(){
  var f=APP.filtro;
  // base = tudo que passa nos filtros MENOS competência (precisamos do histórico p/ média 12m)
  var base=E.filtrar(APP.re,{pecs:f.pecs,crs:f.crs,sups:f.sups,contas:f.contas});
  var comps=Array.from(f.comps).sort(function(a,b){return a-b;});
  var fatos=base.filter(function(r){ return f.comps.has(r.comp); });

  var compA=comps.length?comps[comps.length-1]:null;              // último mês filtrado
  var compB=comps.length>1?comps[comps.length-2]:null;            // penúltimo

  var porComp=new Map();
  fatos.forEach(function(r){
    var a=porComp.get(r.comp);
    if(!a){ a=E.resumoVazio(); porComp.set(r.comp,a); }
    a.n++;
    if(r.classe==="ROB") a.rob+=r.valor;
    else if(r.classe==="IMPOSTO") a.imposto+=r.valor;
    else if(r.classe==="DESPESA") a.despesa+=r.valor;
    else a.fora+=r.valor;
  });
  porComp.forEach(E.fecharResumo);

  var linhasA=fatos.filter(function(r){return r.comp===compA;});
  var linhasB=compB?fatos.filter(function(r){return r.comp===compB;}):[];

  // 12 meses anteriores ao compA que existam na base de dados
  var doze=APP.comps.filter(function(c){ return c<compA && c>=E.compAdd(compA,-12); });

  return {
    base:base, fatos:fatos, comps:comps, compA:compA, compB:compB,
    porComp:porComp, resA:E.resumir(linhasA), resB:E.resumir(linhasB),
    linhasA:linhasA, linhasB:linhasB, doze:doze,
    sens:APP.sens, lim:E.SENSIBILIDADE[APP.sens]
  };
}

function mediaDoze(ent, doze){
  if(!doze.length) return null;
  var s=0,n=0;
  doze.forEach(function(c){ if(ent.por.has(c)){ s+=ent.por.get(c); n++; } });
  if(!n) return null;
  return s/n;
}

/* =========================================================
   RENDER PRINCIPAL
   ========================================================= */
function render(){
  if(!APP.re.length) return;
  _cacheTip={};
  var c=ctx();
  atualizarHint(c);
  $("cfSens").textContent=E.SENSIBILIDADE[APP.sens].nome;
  atualizarBadgeComent(c);
  if(APP.tab==="destaques"){ renderKPIs(c); renderInsights(c); renderTriTabelas(c); }
  else if(APP.tab==="consolidado"){ renderGrafico(c); renderMatriz(c); }
  else if(APP.tab==="pessoas"){ renderPessoas(c); }
  else if(APP.tab==="resumo"){ renderResumoFinal(c); }
}

function atualizarHint(c){
  var f=APP.filtro, p=[];
  p.push("<b>"+c.comps.length+"</b> competência(s)");
  if(f.pecs.size) p.push("<b>"+f.pecs.size+"</b> PEC");
  if(f.crs.size) p.push("<b>"+f.crs.size+"</b> CR");
  if(f.sups.size) p.push("<b>"+f.sups.size+"</b> conta sup.");
  if(f.contas.size) p.push("<b>"+f.contas.size+"</b> conta");
  p.push("<b>"+E.fmtInt(c.fatos.length)+"</b> linhas");
  p.push("análise em <b>"+E.compLabel(c.compA)+"</b>"+(c.compB?" vs "+E.compLabel(c.compB):""));
  $("filterHint").innerHTML=p.join(" · ");
}

/* ---------------------------------------------------------
   ① DESTAQUES — KPIs
   --------------------------------------------------------- */
// Os sinais já vêm corretos do 07.5 (imposto e despesa negativos), então
// "mais positivo é melhor" vale para todos os KPIs, inclusive o imposto:
// um Δ negativo no imposto significa imposto maior, e isso é vermelho.
function kpiDelta(a,b){
  if(b==null||!isFinite(b)||b===0) return '<div class="d flat">sem mês anterior</div>';
  var d=a-b;
  var cls = d===0?"flat":(d>0?"up":"down");
  var ar = d>0?"▲":d<0?"▼":"—";
  var pct = b!==0 ? Math.abs(d/b) : null;
  return '<div class="d '+cls+'">'+ar+" "+E.fmtCurto(d)+(pct!=null?' <span style="color:var(--ink-3);font-weight:600">('+E.fmtPct(pct,1)+")</span>":"")+"</div>";
}

function renderKPIs(c){
  var A=c.resA, B=c.resB, temB=!!c.compB;
  var mcPctD = (A.mcPct!=null && B.mcPct!=null) ? A.mcPct-B.mcPct : null;
  var cards=[
    {k:"ROB · Receita bruta", v:E.fmtMoeda(A.rob), d:temB?kpiDelta(A.rob,B.rob):""},
    {k:"Imposto", v:E.fmtMoeda(A.imposto), d:temB?kpiDelta(A.imposto,B.imposto):""},
    {k:"ROL · Receita líquida", v:E.fmtMoeda(A.rol), d:temB?kpiDelta(A.rol,B.rol):""},
    {k:"MC · Margem", v:E.fmtMoeda(A.mc), d:temB?kpiDelta(A.mc,B.mc):"", cls:"mc"},
    {k:"MC %", v:A.mcPct!=null?E.fmtPct(A.mcPct,1):"—",
     d: mcPctD!=null ? '<div class="d '+(mcPctD>0?"up":mcPctD<0?"down":"flat")+'">'+(mcPctD>0?"▲":mcPctD<0?"▼":"—")+" "+E.fmtPP(mcPctD,1)+"</div>" : '<div class="d flat">—</div>', cls:"mc"}
  ];
  $("kpis").innerHTML=cards.map(function(x){
    return '<div class="kpi '+(x.cls||"")+'"><div class="k">'+x.k+'</div><div class="v num">'+x.v+"</div>"+(x.d||"")+"</div>";
  }).join("");
}

/* ---------------------------------------------------------
   ① DESTAQUES — cartões de insight
   --------------------------------------------------------- */
// Realce dos valores dentro da narrativa (backlog 5).
// `bom` diz se aquele movimento é bom para o resultado; o texto mostrado
// é sempre o tamanho do movimento, porque o verbo já indica a direção.
function hi(valor, bom, texto){
  return '<span class="'+(bom?"hi-pos":"hi-neg")+'">'+(texto!=null?texto:E.fmtCurto(valor))+"</span>";
}

function narrativa(nome, dec, A, B, vm){
  var dMC=A.mc-B.mc;
  var dRol=A.rol-B.rol, dDesp=A.despesa-B.despesa;
  var partes=[];
  partes.push("A MC de <b>"+esc(nome)+"</b> "+(dMC>=0?"subiu":"caiu")+" "+
    hi(dMC, dMC>=0, E.fmtCurto(Math.abs(dMC)))+
    ", de "+E.fmtCurto(B.mc)+" para <b>"+E.fmtCurto(A.mc)+"</b>.");
  var frase=[];
  if(Math.abs(dRol)>1)
    frase.push("a receita líquida "+(dRol>=0?"cresceu":"recuou")+" "+hi(dRol, dRol>=0, E.fmtCurto(Math.abs(dRol))));
  if(Math.abs(dDesp)>1)
    frase.push("as despesas "+(dDesp<0?"aumentaram":"diminuíram")+" "+hi(dDesp, dDesp>=0, E.fmtCurto(Math.abs(dDesp))));
  if(frase.length) partes.push("No detalhe, "+frase.join(" e ")+".");
  if(dec.length){
    var t=dec[0];
    partes.push("O maior peso veio de <b>"+esc(t.rotulo)+"</b> ("+
      hi(t.delta, t.delta>=0, (t.delta>0?"+":"−")+E.fmtCurto(Math.abs(t.delta)))+").");
  }
  if(vm && Math.abs(vm.total)>1){
    var pv=Math.round(100*vm.volume/vm.total), pm=100-pv;
    if(isFinite(pv) && pv>=0 && pv<=100)
      partes.push("Cerca de <b>"+pv+"%</b> disso é volume (ROL) e <b>"+pm+"%</b> é rentabilidade.");
  }
  return partes.join(" ");
}

function renderInsights(c){
  var box=$("insights");
  if(!c.compB){
    box.innerHTML='<div class="empty-state" style="grid-column:1/-1"><b>Selecione pelo menos duas competências</b>'+
      "Os cartões comparam o último mês selecionado com o anterior.</div>";
    $("insSub").textContent="";
    return;
  }

  // Se houver PEC filtrado, o recorte vira CR. Senão, PEC.
  var porCR = APP.filtro.pecs.size>0;
  var keyFn = porCR ? function(r){return r.cr;} : function(r){return r.pec;};
  var labFn = porCR ? function(r){return E.rotulo(r.crTxt);} : function(r){return E.rotulo(r.pecTxt);};

  var mA=E.resumirPor(c.linhasA, keyFn, labFn), mB=E.resumirPor(c.linhasB, keyFn, labFn);
  var chaves=new Set(); mA.forEach(function(_,k){chaves.add(k);}); mB.forEach(function(_,k){chaves.add(k);});

  var itens=[];
  chaves.forEach(function(k){
    var A=mA.get(k)||E.fecharResumo(E.resumoVazio());
    var B=mB.get(k)||E.fecharResumo(E.resumoVazio());
    var dMC=A.mc-B.mc;
    var dPct=(A.mcPct!=null&&B.mcPct!=null)?A.mcPct-B.mcPct:null;
    if(!E.material(dMC,dPct,APP.sens)) return;                 // regra OU (backlog 4.4)
    itens.push({ cod:k, nome:(A.rotulo||B.rotulo||k), A:A, B:B, dMC:dMC, dPct:dPct });
  });
  itens.sort(function(a,b){ return Math.abs(b.dMC)-Math.abs(a.dMC); });   // Pareto

  $("insSub").textContent = itens.length
    ? itens.length+" "+(porCR?"CR":"PEC")+"(s) acima do corte de sensibilidade "+E.SENSIBILIDADE[APP.sens].nome.toLowerCase()+
      " — "+E.compLabel(c.compA)+" vs "+E.compLabel(c.compB)
    : "";

  if(!itens.length){
    box.innerHTML='<div class="empty-state" style="grid-column:1/-1"><b>Nada acima do corte</b>'+
      "Nenhuma variação atingiu "+E.fmtMoeda(c.lim.rs)+" ou "+(c.lim.pp*100).toFixed(1)+" p.p. "+
      "Aumente a sensibilidade para ver mais.</div>";
    return;
  }

  var top=itens.slice(0,8);
  box.innerHTML=top.map(function(it){ return cartaoInsight(it, c, porCR); }).join("");
  Array.prototype.forEach.call(box.querySelectorAll("[data-esc]"),function(b){
    b.addEventListener("click",function(){ abrirEscopo(b.dataset.tipo, b.dataset.esc, b.dataset.nome); });
  });
}

function cartaoInsight(it, c, porCR){
  var tipo = porCR ? "CR" : "PEC";
  var filtroEsc = porCR ? {crs:new Set([it.cod])} : {pecs:new Set([it.cod])};
  var lA=E.filtrar(c.linhasA,filtroEsc), lB=E.filtrar(c.linhasB,filtroEsc);
  var dec=E.decompor(lA,lB,function(r){return r.conta;},function(r){return E.rotulo(r.contaTxt);});
  var vm=E.efeitoVolumeMargem(it.A,it.B);

  // barras dos 3 maiores drivers
  var top3=dec.slice(0,3);
  var maxAbs=Math.max.apply(null,top3.map(function(d){return Math.abs(d.delta);}).concat([1]));
  var barras=top3.map(function(d){
    var w=Math.round(100*Math.abs(d.delta)/maxAbs);
    var cor=d.delta>=0?"var(--pos)":"var(--neg)";
    return '<div class="ins-bar"><span class="lb" title="'+esc(d.rotulo)+'">'+esc(d.rotulo)+'</span>'+
      '<span class="vl" style="color:'+cor+'">'+(d.delta>0?"+":"")+E.fmtCurto(d.delta)+"</span>"+
      '<span class="track"><span class="fill" style="width:'+w+'%;background:'+cor+'"></span></span></div>';
  }).join("");

  // chips de cruzamento
  var chips=[];
  var ser=serie(E.filtrar(c.base,filtroEsc),function(r){return "x";},valMC);
  var hist=[]; var ent=ser.get("x");
  if(ent) APP.comps.forEach(function(cc){ if(ent.por.has(cc) && cc<c.compA) hist.push(ent.por.get(cc)); });
  if(E.ehAnomalia(it.A.mc, hist, 3.5, 4)) chips.push('<span class="ichip anom">⚡ fora do padrão histórico</span>');

  var pes=pessoasDoEscopo(tipo,it.cod,c.compA), pesB=pessoasDoEscopo(tipo,it.cod,c.compB);
  if(pes.pessoas || pesB.pessoas){
    var dp=pes.pessoas-pesB.pessoas;
    chips.push('<span class="ichip people">👥 '+pes.pessoas+" pessoas"+(dp?" ("+(dp>0?"+":"")+dp+")":"")+"</span>");
  }
  var fv=fornecedorTop(tipo,it.cod,c.compA,c.compB);
  if(fv) chips.push('<span class="ichip forn">🏷 '+esc(fv.nome.slice(0,22))+" "+(fv.delta>0?"+":"")+E.fmtCurto(fv.delta)+"</span>");
  var aj=ajustesDoEscopo(tipo,it.cod,c.compA);
  if(aj.length) chips.push('<span class="ichip adj">↹ '+aj.length+" ajuste(s) "+E.fmtCurto(aj.reduce(function(s,a){return s+a.valor;},0))+"</span>");
  if(comentarioEscopo(c.compA,tipo,it.cod)) chips.push('<span class="ichip com">✓ comentado</span>');

  return '<div class="ins '+(it.dMC>=0?"pos":"neg")+'">'+
    '<div class="ins-head"><div class="ins-title">'+
      '<div class="who"><span class="cod">'+esc(it.cod)+'</span>'+esc(it.nome)+'</div>'+
      '<div class="scope">'+tipo+' · MC '+E.fmtMoeda(it.B.mc)+" → "+E.fmtMoeda(it.A.mc)+'</div>'+
    '</div><div class="ins-delta">'+
      '<div class="dv" style="color:'+(it.dMC>=0?"var(--pos)":"var(--neg)")+'">'+(it.dMC>0?"+":"")+E.fmtCurto(it.dMC)+"</div>"+
      '<div class="dp">'+(it.dPct!=null?E.fmtPP(it.dPct,1):"MC% n/d")+"</div>"+
    "</div></div>"+
    '<p class="ins-narr">'+narrativa(it.nome,dec,it.A,it.B,vm)+"</p>"+
    '<div class="ins-bars">'+barras+"</div>"+
    '<div class="ins-chips">'+chips.join("")+
      '<span class="ins-act"><button class="ins-btn" data-esc="'+esc(it.cod)+'" data-tipo="'+tipo+'" data-nome="'+esc(it.nome)+'">Detalhar e comentar</button></span>'+
    "</div></div>";
}

/* ---------- cruzamentos usados nos chips ---------- */
function crsDoPec(pec){
  var out=[];
  APP.dic.cr.forEach(function(o){ if(o.pec===pec) out.push(o.cod); });
  return out;
}
function pessoasDoEscopo(tipo,cod,comp){
  if(!comp) return {pessoas:0,folha:0};
  var alvo = tipo==="CR" ? [cod] : crsDoPec(cod);
  var set=new Set(alvo), p=0, f=0;
  APP.sra.forEach(function(x){
    if(!x.cr || !set.has(x.cr)) return;
    if(E.ativoNoMes(x.adm,x.dem,comp)) { p++; f+=x.salario||0; }
  });
  return {pessoas:p, folha:f};
}
function fornecedorTop(tipo,cod,compA,compB){
  if(!APP.compras.length||!compB) return null;
  var campo = tipo==="CR" ? "cr" : "pec";
  var m=new Map();
  APP.compras.forEach(function(r){
    if(r[campo]!==cod) return;
    if(r.comp!==compA && r.comp!==compB) return;
    var e=m.get(r.fornecedor)||{a:0,b:0};
    if(r.comp===compA) e.a+=r.valor; else e.b+=r.valor;
    m.set(r.fornecedor,e);
  });
  var melhor=null;
  m.forEach(function(v,k){
    var d=v.a-v.b;
    if(!melhor||Math.abs(d)>Math.abs(melhor.delta)) melhor={nome:k,delta:d,a:v.a,b:v.b};
  });
  return melhor && Math.abs(melhor.delta)>0 ? melhor : null;
}
function ajustesDoEscopo(tipo,cod,comp){
  return APP.ajustes.filter(function(a){
    if(a.comp!==comp) return false;
    return tipo==="CR" ? a.cr===cod : a.pec===cod;
  });
}

/* ---------------------------------------------------------
   ① DESTAQUES — três tabelas "quem mais variou"
   --------------------------------------------------------- */
function classeDelta(v){
  var s=E.SENSIBILIDADE[APP.sens], a=Math.abs(v||0);
  if(!a || a < s.rs*0.25) return "d0";
  var sg=v>0?"pos":"neg";
  if(a>=s.rs*3) return "d"+sg+"3";
  if(a>=s.rs)   return "d"+sg+"2";
  return "d"+sg+"1";
}
function celDelta(v){
  if(v==null||!isFinite(v)) return '<span class="delta d0">—</span>';
  var ar=v>0?"▲":v<0?"▼":"–";
  return '<span class="delta '+classeDelta(v)+'"><span class="ar">'+ar+"</span>"+(v>0?"+":"")+E.fmtCurto(v)+"</span>";
}

function tabelaVariacao(id,titulo,hint,linhas){
  if(!APP.ord[id]) APP.ord[id]={col:"d1",dir:-1};
  var o=APP.ord[id];
  var arr=linhas.slice().sort(function(a,b){
    var x=a[o.col], y=b[o.col];
    if(o.col==="nome") return o.dir*String(x).localeCompare(String(y),"pt-BR");
    // nas colunas de variação o que interessa é o tamanho do desvio, não o sinal
    var porTamanho = o.col==="d1" || o.col==="d12";
    x=(x==null||!isFinite(x)) ? -Infinity : (porTamanho?Math.abs(x):x);
    y=(y==null||!isFinite(y)) ? -Infinity : (porTamanho?Math.abs(y):y);
    return o.dir*(x-y);
  }).slice(0,12);

  function th(col,rot,cls){
    var on=o.col===col;
    return '<th class="'+(cls||"")+' sortable '+(on?"sorted":"")+'" data-col="'+col+'">'+rot+
      '<span class="arw">'+(on?(o.dir<0?"▼":"▲"):"↕")+"</span></th>";
  }
  var html='<div class="tbl-wrap"><div class="tbl-head"><h4>'+titulo+'</h4><span class="hint">'+hint+"</span></div>"+
    '<div class="tbl-scroll"><table class="tbl" data-id="'+id+'"><thead><tr>'+
    th("nome","Nome","l")+th("a","Último mês")+th("d1","vs ant.")+th("d12","vs 12m")+
    "</tr></thead><tbody>"+
    (arr.length?arr.map(function(r){
      return "<tr>"+
        '<td class="l" title="'+esc(r.nome)+'"><div class="cellname"><span class="n1">'+esc(r.nome)+"</span>"+
          (r.cod?'<span class="n2">'+esc(r.cod)+"</span>":"")+"</div></td>"+
        '<td class="num">'+E.fmtCurto(r.a)+"</td>"+
        "<td>"+celDelta(r.d1)+"</td>"+
        "<td>"+celDelta(r.d12)+"</td>"+
      "</tr>";
    }).join("") : '<tr><td colspan="4" style="text-align:center;color:var(--ink-3);padding:20px">Sem dados no recorte atual</td></tr>')+
    "</tbody></table></div></div>";
  return html;
}

function ligarOrdenacao(){
  Array.prototype.forEach.call(document.querySelectorAll("table.tbl th.sortable"),function(th){
    th.addEventListener("click",function(){
      var id=th.closest("table").dataset.id, col=th.dataset.col;
      var o=APP.ord[id];
      if(o.col===col) o.dir=-o.dir; else { o.col=col; o.dir=-1; }
      render();
    });
  });
}

function linhasDeSerie(ser, c){
  var out=[];
  ser.forEach(function(ent){
    var a=ent.por.get(c.compA)||0;
    var b=c.compB!=null?(ent.por.get(c.compB)||0):null;
    var m12=mediaDoze(ent,c.doze);
    if(!a && !b && m12==null) return;
    out.push({ cod:ent.chave, nome:ent.rotulo, a:a,
               d1: b==null?null:a-b,
               d12: m12==null?null:a-m12 });
  });
  return out;
}

function renderTriTabelas(c){
  var serCR=serie(c.base,function(r){return r.cr;},valMC,function(r){return E.rotulo(r.crTxt);});
  var serCT=serie(c.base,function(r){return r.conta;},valTudo,function(r){return E.rotulo(r.contaTxt);});
  var comprasFiltradas=APP.compras.filter(function(r){
    if(APP.filtro.pecs.size && !APP.filtro.pecs.has(r.pec)) return false;
    if(APP.filtro.crs.size && !APP.filtro.crs.has(r.cr)) return false;
    if(APP.filtro.sups.size && !APP.filtro.sups.has(r.sup)) return false;
    return true;
  });
  var serFR=serie(comprasFiltradas,function(r){return r.fornecedor;},valTudo,function(r){return r.fornecedor;});

  // no fornecedor o "código" é o próprio nome, então não repetimos embaixo
  var linhasFR=linhasDeSerie(serFR,c).map(function(l){ l.cod=""; return l; });

  // "vs ant." = último mês contra o anterior. "vs 12m" = último mês contra a
  // média dos até 12 meses anteriores que existirem na base.
  $("triSub").textContent="Cada linha compara o último mês ("+E.compLabel(c.compA)+") com o mês anterior e com a média dos "+
    c.doze.length+" meses anteriores. Clique no cabeçalho para reordenar.";
  $("triTables").innerHTML=
    tabelaVariacao("crs","CRs que mais variaram","MC",linhasDeSerie(serCR,c))+
    tabelaVariacao("contas","Contas que mais variaram","realizado",linhasDeSerie(serCT,c))+
    tabelaVariacao("forn","Fornecedores que mais variaram","comprado",linhasFR);
  ligarOrdenacao();
}

/* ---------------------------------------------------------
   ② CONSOLIDADO — gráfico
   --------------------------------------------------------- */
function renderGrafico(c){
  var comps=c.comps.slice().sort(function(a,b){return b-a;});   // mais recente à esquerda (backlog 13)
  if(!comps.length){ $("chart").innerHTML=""; return; }

  var dados=comps.map(function(cc){
    var r=c.porComp.get(cc)||E.fecharResumo(E.resumoVazio());
    return {comp:cc, rob:r.rob, imp:r.imposto, impAbs:Math.abs(r.imposto), rol:r.rol, mc:r.mc, mcPct:r.mcPct};
  });

  var padL=70,padR=76,padT=32,padB=58, step=116, barW=40, gap=8, H=338;
  var plotH=H-padT-padB;
  var W=Math.max(padL+padR+dados.length*step, 720);

  var robMax=Math.max.apply(null,dados.map(function(d){return d.rob;}).concat([1]))*1.16;
  var rMin=Math.min(0, Math.min.apply(null,dados.map(function(d){return d.mc;})));
  var rMax=Math.max.apply(null,dados.map(function(d){return Math.max(d.impAbs,d.mc);}).concat([1]))*1.18;
  function yL(v){ return padT+plotH-(v/robMax)*plotH; }
  function yR(v){ return padT+plotH-((v-rMin)/(rMax-rMin))*plotH; }

  var s=['<svg width="'+W+'" height="'+H+'" viewBox="0 0 '+W+" "+H+'" style="display:block">'];

  // grades + eixos
  for(var i=0;i<=4;i++){
    var yy=padT+plotH*(i/4);
    s.push('<line x1="'+padL+'" y1="'+yy+'" x2="'+(W-padR)+'" y2="'+yy+'" stroke="#EAEEF2" stroke-width="1"/>');
    s.push('<text x="'+(padL-8)+'" y="'+(yy+4)+'" text-anchor="end" font-size="10" fill="#8A94A1" font-family="ui-monospace,monospace">'+
      E.fmtCurto(robMax*(1-i/4))+"</text>");
    s.push('<text x="'+(W-padR+8)+'" y="'+(yy+4)+'" font-size="10" fill="#8A94A1" font-family="ui-monospace,monospace">'+
      E.fmtCurto(rMin+(rMax-rMin)*(1-i/4))+"</text>");
  }
  if(rMin<0) s.push('<line x1="'+padL+'" y1="'+yR(0)+'" x2="'+(W-padR)+'" y2="'+yR(0)+'" stroke="#CDD5DE" stroke-dasharray="3 3"/>');

  var pts=[];
  dados.forEach(function(d,i){
    var cx=padL+i*step+step/2;
    var x1=cx-barW-gap/2, x2=cx+gap/2;

    // ROB (eixo esquerdo)
    var yr=yL(d.rob), hr=Math.max(1,padT+plotH-yr);
    s.push('<rect x="'+x1+'" y="'+yr+'" width="'+barW+'" height="'+hr+'" rx="4" fill="#0E7C7B"/>');
    s.push('<text x="'+(x1+barW/2)+'" y="'+(yr-7)+'" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0A5E5D" font-family="ui-monospace,monospace">'+E.fmtCurto(d.rob)+"</text>");

    // Imposto em valor absoluto (eixo direito)
    var yi=yR(d.impAbs), hi2=Math.max(1,yR(Math.max(0,rMin))-yi);
    s.push('<rect x="'+x2+'" y="'+yi+'" width="'+barW+'" height="'+hi2+'" rx="4" fill="#C43D3D"/>');
    s.push('<text x="'+(x2+barW/2)+'" y="'+(yi-6)+'" text-anchor="middle" font-size="10.5" font-weight="700" fill="#94211F" font-family="ui-monospace,monospace">'+E.fmtCurto(d.imp)+"</text>");

    pts.push({x:cx, y:yR(d.mc), d:d});

    // mês e, logo abaixo, o valor da MC — assim o rótulo da linha não briga com a coluna
    s.push('<text x="'+cx+'" y="'+(H-36)+'" text-anchor="middle" font-size="11" font-weight="700" fill="#586372">'+E.compLabel(d.comp)+"</text>");
    s.push('<text x="'+cx+'" y="'+(H-17)+'" text-anchor="middle" font-size="10.5" font-weight="700" fill="#8a5709" font-family="ui-monospace,monospace">'+
      E.fmtCurto(d.mc)+(d.mcPct!=null?" · "+E.fmtPct(d.mcPct,1):"")+"</text>");
    // área de captura do mouse
    s.push('<rect class="hitzone" data-i="'+i+'" x="'+(cx-step/2)+'" y="'+padT+'" width="'+step+'" height="'+plotH+'" fill="transparent" style="cursor:crosshair"/>');
  });

  // linha da MC
  s.push('<polyline fill="none" stroke="#B8720C" stroke-width="2.5" stroke-linejoin="round" points="'+
    pts.map(function(p){return p.x+","+p.y;}).join(" ")+'"/>');
  pts.forEach(function(p){
    s.push('<circle cx="'+p.x+'" cy="'+p.y+'" r="4.5" fill="#fff" stroke="#B8720C" stroke-width="2.5"/>');
  });

  s.push("</svg>");
  $("chart").innerHTML=s.join("");

  // tooltip com PEC de maior variação (backlog 14)
  var tip=$("chartTip"), card=$("chart").closest(".chart-card");
  Array.prototype.forEach.call($("chart").querySelectorAll(".hitzone"),function(z){
    z.addEventListener("mousemove",function(ev){
      var d=dados[+z.dataset.i];
      tip.innerHTML=tooltipComp(d,c);
      tip.classList.add("show");
      var rect=card.getBoundingClientRect();
      var x=ev.clientX-rect.left+16, y=ev.clientY-rect.top-10;
      if(x+260>rect.width) x=ev.clientX-rect.left-256;
      tip.style.left=Math.max(6,x)+"px"; tip.style.top=Math.max(6,y)+"px";
    });
    z.addEventListener("mouseleave",function(){ tip.classList.remove("show"); });
  });
}

var _cacheTip={};   // zerado a cada render(), então basta a competência como chave
function tooltipComp(d,c){
  var chave=String(d.comp);
  if(_cacheTip[chave]) return _cacheTip[chave];

  var ant=E.compAdd(d.comp,-1);
  var temAnt=APP.comps.indexOf(ant)>-1;
  var lA=c.base.filter(function(r){return r.comp===d.comp;});
  var lB=temAnt?c.base.filter(function(r){return r.comp===ant;}):[];

  var linhas=[
    ["ROB",E.fmtMoeda(d.rob)],["Imposto",E.fmtMoeda(d.imp)],["ROL",E.fmtMoeda(d.rol)],
    ["MC",E.fmtMoeda(d.mc)],["MC %",d.mcPct!=null?E.fmtPct(d.mcPct,1):"—"]
  ].map(function(x){ return '<div class="tr"><span>'+x[0]+"</span><span>"+x[1]+"</span></div>"; }).join("");

  var extra="";
  if(temAnt){
    var decPec=E.decompor(lA,lB,function(r){return r.pec;},function(r){return E.rotulo(r.pecTxt);});
    var decCt =E.decompor(lA,lB,function(r){return r.conta;},function(r){return E.rotulo(r.contaTxt);});
    if(decPec.length){
      var p=decPec[0];
      extra+='<div class="tsec">PEC de maior variação vs '+E.compLabel(ant)+
        "<b>"+esc(p.rotulo)+" · "+(p.delta>0?"+":"")+E.fmtCurto(p.delta)+"</b></div>";
    }
    if(decCt.length){
      extra+='<div class="tsec">Contas que mais mexeram<b>'+
        decCt.slice(0,2).map(function(x){ return esc(x.rotulo)+" "+(x.delta>0?"+":"")+E.fmtCurto(x.delta); }).join("<br>")+"</b></div>";
    }
  }
  var html='<div class="tt">'+E.compLabel(d.comp)+"</div>"+linhas+extra;
  _cacheTip[chave]=html;
  return html;
}

/* ---------------------------------------------------------
   ② CONSOLIDADO — matriz dinâmica
   --------------------------------------------------------- */
function novoNo(rot){ return {rotulo:rot, por:new Map(), filhos:new Map()}; }
function acumula(no, r){
  var a=no.por.get(r.comp);
  if(!a){ a=E.resumoVazio(); no.por.set(r.comp,a); }
  if(r.classe==="ROB") a.rob+=r.valor;
  else if(r.classe==="IMPOSTO") a.imposto+=r.valor;
  else if(r.classe==="DESPESA") a.despesa+=r.valor;
  else a.fora+=r.valor;
}
function metricaDe(a, m){
  if(!a) return 0;
  E.fecharResumo(a);
  return a[m]!=null?a[m]:0;
}

// "IMPOSTOS (31201)" — mas sem parênteses vazios quando não há código numérico
function rotuloCod(rot, chave){
  return /^\d+$/.test(String(chave)) ? rot+"  ("+chave+")" : rot;
}

function renderMatriz(c){
  var comps=c.comps.slice().sort(function(a,b){return b-a;});    // invertida (backlog 16)
  var m=APP.mtx.metrica;

  var raiz=new Map();
  c.fatos.forEach(function(r){
    var kp=r.pec||"(sem PEC)";
    var np=raiz.get(kp); if(!np){ np=novoNo(r.pec?E.rotulo(r.pecTxt):"Sem código de PEC"); raiz.set(kp,np); }
    acumula(np,r);
    var ks=r.sup||"(sem)";
    var ns=np.filhos.get(ks); if(!ns){ ns=novoNo(r.sup?E.rotulo(r.supTxt):"Sem conta sup."); np.filhos.set(ks,ns); }
    acumula(ns,r);
    var kc=r.conta||"(sem)";
    var nc=ns.filhos.get(kc); if(!nc){ nc=novoNo(r.conta?E.rotulo(r.contaTxt):"Sem conta"); ns.filhos.set(kc,nc); }
    acumula(nc,r);
  });

  var totalGeral=new Map();
  c.fatos.forEach(function(r){
    var a=totalGeral.get(r.comp); if(!a){ a=E.resumoVazio(); totalGeral.set(r.comp,a); }
    if(r.classe==="ROB") a.rob+=r.valor; else if(r.classe==="IMPOSTO") a.imposto+=r.valor;
    else if(r.classe==="DESPESA") a.despesa+=r.valor; else a.fora+=r.valor;
  });

  var head='<thead><tr><th class="l">PEC → Conta Sup. → Conta</th>'+
    comps.map(function(cc){ return "<th>"+E.compLabel(cc)+"</th>"; }).join("")+"</tr></thead>";

  var corpo=[];
  corpo.push(linhaMatriz("__tot__","Total do recorte",totalGeral,comps,m,0,false,false));

  var pecs=Array.from(raiz.entries()).sort(function(a,b){
    return Math.abs(metricaDe(b[1].por.get(comps[0]),m))-Math.abs(metricaDe(a[1].por.get(comps[0]),m));
  });
  pecs.forEach(function(ep){
    var kp=ep[0], np=ep[1], idp="p:"+kp, abertoP=APP.mtx.abertos.has(idp);
    corpo.push(linhaMatriz(idp,rotuloCod(np.rotulo,kp),np.por,comps,m,0,true,abertoP));
    if(!abertoP) return;
    var sups=Array.from(np.filhos.entries()).sort(function(a,b){
      return Math.abs(metricaDe(b[1].por.get(comps[0]),m))-Math.abs(metricaDe(a[1].por.get(comps[0]),m));
    });
    sups.forEach(function(es){
      var ks=es[0], ns=es[1], ids=idp+"|s:"+ks, abertoS=APP.mtx.abertos.has(ids);
      corpo.push(linhaMatriz(ids,rotuloCod(ns.rotulo,ks),ns.por,comps,m,1,true,abertoS));
      if(!abertoS) return;
      var contas=Array.from(ns.filhos.entries()).sort(function(a,b){
        return Math.abs(metricaDe(b[1].por.get(comps[0]),m))-Math.abs(metricaDe(a[1].por.get(comps[0]),m));
      });
      contas.forEach(function(ec){
        corpo.push(linhaMatriz(ids+"|c:"+ec[0],rotuloCod(ec[1].rotulo,ec[0]),ec[1].por,comps,m,2,false,false));
      });
    });
  });

  $("mtx").innerHTML=head+"<tbody>"+corpo.join("")+"</tbody>";
  Array.prototype.forEach.call($("mtx").querySelectorAll("[data-no]"),function(el){
    el.addEventListener("click",function(){
      var id=el.dataset.no;
      if(APP.mtx.abertos.has(id)) APP.mtx.abertos.delete(id); else APP.mtx.abertos.add(id);
      renderMatriz(ctx());
    });
  });
}

function linhaMatriz(id,rot,por,comps,m,nivel,temFilho,aberto){
  var tds=comps.map(function(cc,i){
    var v=metricaDe(por.get(cc),m);
    // comparação com o mês anterior — que, com a ordem invertida, é a coluna à direita
    var ant = i<comps.length-1 ? metricaDe(por.get(comps[i+1]),m) : null;
    var cls = ant!=null ? classeCF(v-ant) : "";
    return '<td class="'+cls+'" title="'+(ant!=null?"vs "+E.compLabel(comps[i+1])+": "+(v-ant>0?"+":"")+E.fmtMoeda(v-ant):"")+'">'+E.fmtInt(v)+"</td>";
  }).join("");
  var label = temFilho
    ? '<span class="tw '+(aberto?"open":"")+'" data-no="'+esc(id)+'"><span class="car">▶</span><span class="txt">'+esc(rot)+"</span></span>"
    : '<span class="txt">'+esc(rot)+"</span>";
  return '<tr class="lv'+nivel+'"><td class="l">'+label+"</td>"+tds+"</tr>";
}

// formatação condicional pela sensibilidade (backlog 15)
function classeCF(d){
  var s=E.SENSIBILIDADE[APP.sens], a=Math.abs(d||0);
  if(!a || a<s.rs*0.5) return "";
  var sg=d<0?"neg":"pos";
  if(a>=s.rs*3) return "cf-"+sg+"3";
  if(a>=s.rs)   return "cf-"+sg+"2";
  return "cf-"+sg+"1";
}

$("mtxMetrica").addEventListener("change",function(){ APP.mtx.metrica=this.value; renderMatriz(ctx()); });
$("mtxCollapse").addEventListener("click",function(){ APP.mtx.abertos.clear(); renderMatriz(ctx()); });

/* ---------------------------------------------------------
   ③ PESSOAS & COMPRAS
   --------------------------------------------------------- */
function renderPessoas(c){
  var compA=c.compA, compB=c.compB;

  // custo de pessoal vindo do 07.5 (grupos cujo nome fala de pessoal/folha/mão de obra)
  function ehPessoal(r){
    var n=E.norm(r.supTxt);
    return n.indexOf("pessoal")>-1 || n.indexOf("folha")>-1 || n.indexOf("maodeobra")>-1 || n.indexOf("salario")>-1;
  }

  var porCR=new Map();
  c.fatos.forEach(function(r){
    if(!r.cr) return;
    var e=porCR.get(r.cr);
    if(!e){ e={cod:r.cr,nome:E.rotulo(r.crTxt),mcA:0,mcB:0,pesA:0,pesB:0}; porCR.set(r.cr,e); }
    var vmc=valMC(r);
    if(r.comp===compA){ e.mcA+=vmc; if(ehPessoal(r)) e.pesA+=r.valor; }
    else if(r.comp===compB){ e.mcB+=vmc; if(ehPessoal(r)) e.pesB+=r.valor; }
  });

  var hcA=E.pessoasPorCR(APP.sra,compA), hcB=compB?E.pessoasPorCR(APP.sra,compB):new Map();
  var linhas=[];
  porCR.forEach(function(e){
    var a=hcA.get(e.cod), b=hcB.get(e.cod);
    linhas.push({
      cod:e.cod, nome:e.nome, mc:e.mcA, dmc:compB?e.mcA-e.mcB:null,
      pessoas:a?a.pessoas:0, dpessoas:compB?((a?a.pessoas:0)-(b?b.pessoas:0)):null,
      folha:a?a.folha:0, custo:e.pesA,
      custoPorPessoa: a&&a.pessoas ? Math.abs(e.pesA)/a.pessoas : null
    });
  });
  linhas.sort(function(x,y){ return Math.abs(y.dmc||0)-Math.abs(x.dmc||0); });

  var totPessoas=0, totFolha=0, totCusto=0;
  linhas.forEach(function(l){ totPessoas+=l.pessoas; totFolha+=l.folha; totCusto+=l.custo; });

  $("boxPessoas").innerHTML=
    '<div class="tbl-wrap"><div class="tbl-head"><h4>Resultado × pessoas por CR</h4>'+
    '<span class="hint">'+E.compLabel(compA)+" · regra dos 5 dias</span></div>"+
    '<div style="padding:12px 16px 0"><div class="mini-kpis" style="grid-template-columns:repeat(3,1fr)">'+
      '<div class="mini-kpi"><div class="k">Pessoas ativas</div><div class="v num">'+E.fmtInt(totPessoas)+"</div></div>"+
      '<div class="mini-kpi"><div class="k">Folha estimada (SRA)</div><div class="v num">'+E.fmtCurto(totFolha)+"</div></div>"+
      '<div class="mini-kpi"><div class="k">Custo de pessoal (07.5)</div><div class="v num">'+E.fmtCurto(totCusto)+"</div></div>"+
    "</div></div>"+
    '<div class="tbl-scroll"><table class="tbl"><thead><tr>'+
      '<th class="l">CR</th><th>MC</th><th>Δ MC</th><th>Pessoas</th><th>Δ pes.</th><th>Custo pessoal</th><th>Custo/pessoa</th>'+
    "</tr></thead><tbody>"+
    (linhas.length?linhas.slice(0,25).map(function(l){
      return "<tr>"+
        '<td class="l"><div class="cellname"><span class="n1">'+esc(l.nome)+'</span><span class="n2">'+esc(l.cod)+"</span></div></td>"+
        '<td class="num">'+E.fmtCurto(l.mc)+"</td><td>"+celDelta(l.dmc)+"</td>"+
        '<td class="num">'+E.fmtInt(l.pessoas)+"</td>"+
        '<td class="num" style="color:'+(l.dpessoas>0?"var(--pos)":l.dpessoas<0?"var(--neg)":"var(--ink-3)")+'">'+
          (l.dpessoas==null?"—":(l.dpessoas>0?"+":"")+l.dpessoas)+"</td>"+
        '<td class="num">'+E.fmtCurto(l.custo)+"</td>"+
        '<td class="num">'+(l.custoPorPessoa!=null?E.fmtMoeda(l.custoPorPessoa):"—")+"</td>"+
      "</tr>";
    }).join(""):'<tr><td colspan="7" style="text-align:center;color:var(--ink-3);padding:20px">Sem CRs no recorte</td></tr>')+
    "</tbody></table></div></div>";

  // fornecedores da competência
  var cf=APP.compras.filter(function(r){
    if(APP.filtro.pecs.size && !APP.filtro.pecs.has(r.pec)) return false;
    if(APP.filtro.crs.size && !APP.filtro.crs.has(r.cr)) return false;
    return true;
  });
  var fA=new Map(), fB=new Map();
  cf.forEach(function(r){
    if(r.comp===compA) fA.set(r.fornecedor,(fA.get(r.fornecedor)||0)+r.valor);
    else if(r.comp===compB) fB.set(r.fornecedor,(fB.get(r.fornecedor)||0)+r.valor);
  });
  var lf=[];
  fA.forEach(function(v,k){ lf.push({nome:k, a:v, d:compB?v-(fB.get(k)||0):null}); });
  fB.forEach(function(v,k){ if(!fA.has(k)) lf.push({nome:k, a:0, d:compB?-v:null}); });
  lf.sort(function(x,y){ return y.a-x.a; });

  $("boxCompras").innerHTML=
    '<div class="tbl-wrap"><div class="tbl-head"><h4>Fornecedores na competência</h4>'+
    '<span class="hint">'+E.compLabel(compA)+"</span></div>"+
    '<div class="tbl-scroll"><table class="tbl"><thead><tr>'+
      '<th class="l">Fornecedor</th><th>Valor</th><th>vs mês ant.</th>'+
    "</tr></thead><tbody>"+
    (lf.length?lf.slice(0,25).map(function(l){
      return '<tr><td class="l">'+esc(l.nome)+'</td><td class="num">'+E.fmtMoeda(l.a)+"</td><td>"+celDelta(l.d)+"</td></tr>";
    }).join(""):'<tr><td colspan="3" style="text-align:center;color:var(--ink-3);padding:20px">Sem compras no recorte</td></tr>')+
    "</tbody></table></div></div>";

  // ajustes gerenciais do recorte
  var aj=APP.ajustes.filter(function(a){
    if(!c.comps.length || c.comps.indexOf(a.comp)<0) return false;
    if(APP.filtro.pecs.size && !APP.filtro.pecs.has(a.pec)) return false;
    if(APP.filtro.crs.size && !APP.filtro.crs.has(a.cr)) return false;
    return true;
  }).sort(function(x,y){ return Math.abs(y.valor)-Math.abs(x.valor); });

  $("boxFornVar").innerHTML=
    '<div class="tbl-wrap"><div class="tbl-head"><h4>Ajustes gerenciais ativos no recorte</h4>'+
    '<span class="hint">'+aj.length+" lançamento(s) · "+E.fmtMoeda(aj.reduce(function(s,a){return s+a.valor;},0))+"</span></div>"+
    '<div class="tbl-scroll"><table class="tbl"><thead><tr>'+
      '<th class="l">Descrição</th><th class="l">Tipo</th><th>Competência</th><th>PEC</th><th>CR</th><th>Valor</th>'+
    "</tr></thead><tbody>"+
    (aj.length?aj.slice(0,30).map(function(a){
      return "<tr>"+'<td class="l">'+esc(a.descricao)+"</td>"+
        '<td class="l" style="min-width:120px">'+esc(a.tipoAjuste)+"</td>"+
        '<td class="num">'+E.compLabel(a.comp)+'</td><td class="num">'+esc(a.pec||"—")+'</td><td class="num">'+esc(a.cr||"—")+"</td>"+
        '<td class="num" style="color:'+(a.valor>=0?"var(--pos)":"var(--neg)")+'">'+E.fmtMoeda(a.valor)+"</td></tr>";
    }).join(""):'<tr><td colspan="6" style="text-align:center;color:var(--ink-3);padding:20px">Nenhum ajuste ativo neste recorte</td></tr>')+
    "</tbody></table></div></div>";
}

/* ---------------------------------------------------------
   ④ RESUMO / IMPRESSÃO
   --------------------------------------------------------- */
function renderResumoFinal(c){
  var comps=c.comps.slice().sort(function(a,b){return b-a;});
  var hoje=new Date().toLocaleDateString("pt-BR");
  var blocos=comps.map(function(cc){
    var r=c.porComp.get(cc)||E.fecharResumo(E.resumoVazio());
    var geral=APP.coment.geral[cc]||"";
    var escopos=Object.keys(APP.coment.escopo).map(function(k){ return APP.coment.escopo[k]; })
      .filter(function(x){ return x.comp===cc && x.txt; })
      .sort(function(a,b){ return (b.ts||0)-(a.ts||0); });
    return '<div class="comp-block"><h2>'+E.compLabel(cc)+"</h2>"+
      '<div class="comp-nums">'+
        '<div class="comp-num"><div class="k">ROB</div><div class="v num">'+E.fmtCurto(r.rob)+"</div></div>"+
        '<div class="comp-num"><div class="k">Imposto</div><div class="v num">'+E.fmtCurto(r.imposto)+"</div></div>"+
        '<div class="comp-num"><div class="k">ROL</div><div class="v num">'+E.fmtCurto(r.rol)+"</div></div>"+
        '<div class="comp-num"><div class="k">MC</div><div class="v num">'+E.fmtCurto(r.mc)+"</div></div>"+
        '<div class="comp-num"><div class="k">MC %</div><div class="v num">'+(r.mcPct!=null?E.fmtPct(r.mcPct,1):"—")+"</div></div>"+
      "</div>"+
      '<div class="note-edit" contenteditable="true" data-comp="'+cc+'" data-ph="Clique para escrever a análise desta competência…">'+esc(geral)+"</div>"+
      (escopos.length? escopos.map(function(x){
        return '<div class="esc-cmt"><b>'+esc(x.tipo)+" "+esc(x.cod)+" · "+esc(x.nome||"")+"</b><p>"+esc(x.txt)+"</p></div>";
      }).join("") : "")+
    "</div>";
  }).join("");

  var recorte=[];
  if(APP.filtro.pecs.size) recorte.push(APP.filtro.pecs.size+" PEC");
  if(APP.filtro.crs.size) recorte.push(APP.filtro.crs.size+" CR");
  if(APP.filtro.sups.size) recorte.push(APP.filtro.sups.size+" conta sup.");
  if(APP.filtro.contas.size) recorte.push(APP.filtro.contas.size+" conta");

  $("printDoc").innerHTML='<h1>Análise de Resultados · Grupo GPS</h1>'+
    '<div class="meta">Emitido em '+hoje+" · "+comps.length+" competência(s)"+
    (recorte.length?" · recorte: "+recorte.join(", "):" · consolidado (todos os PECs)")+"</div>"+blocos;

  Array.prototype.forEach.call($("printDoc").querySelectorAll(".note-edit"),function(el){
    el.addEventListener("blur",function(){
      APP.coment.geral[el.dataset.comp]=el.innerText.trim();
      salvarComentarios(); atualizarBadgeComent(ctx());
      toast("Anotação de "+E.compLabel(+el.dataset.comp)+" salva.");
    });
  });
}
$("btnPrint").addEventListener("click",function(){ window.print(); });

/* =========================================================
   COMENTÁRIOS
   ========================================================= */
function carregarComentarios(){
  try{
    var o=JSON.parse(localStorage.getItem(CHAVE_COMENT)||"{}");
    APP.coment={ geral:o.geral||{}, escopo:o.escopo||{} };
  }catch(e){ APP.coment={geral:{},escopo:{}}; }
}
function salvarComentarios(){
  try{ localStorage.setItem(CHAVE_COMENT, JSON.stringify(APP.coment)); }
  catch(e){ toast("Não consegui salvar o comentário neste navegador."); }
}
function chaveEscopo(comp,tipo,cod){ return comp+"|"+tipo+"|"+cod; }
function comentarioEscopo(comp,tipo,cod){
  var x=APP.coment.escopo[chaveEscopo(comp,tipo,cod)];
  return x&&x.txt?x.txt:"";
}
function atualizarBadgeComent(c){
  var n=0;
  c.comps.forEach(function(cc){ if((APP.coment.geral[cc]||"").trim()) n++; });
  Object.keys(APP.coment.escopo).forEach(function(k){
    var x=APP.coment.escopo[k];
    if(x.txt && c.comps.indexOf(x.comp)>-1) n++;
  });
  $("cmtBadge").textContent=n;
}

/* --- painel lateral sempre acessível (backlog 17) --- */
$("cmtFab").addEventListener("click",abrirDrawer);
$("drawerClose").addEventListener("click",function(){ $("drawer").classList.remove("open"); });

function abrirDrawer(){
  var c=ctx();
  if(!c.compA){ toast("Selecione uma competência."); return; }
  $("drawerTitle").textContent="Anotação de "+E.compLabel(c.compA);
  $("drawerSub").textContent="Vale para a competência inteira. Fica salva neste navegador.";
  var lista=Object.keys(APP.coment.escopo).map(function(k){return APP.coment.escopo[k];})
    .filter(function(x){ return x.comp===c.compA && x.txt; })
    .sort(function(a,b){ return (b.ts||0)-(a.ts||0); });

  $("drawerBody").innerHTML=
    '<textarea class="cmt" id="cmtTxt" placeholder="O que explica o resultado desta competência? Escreva aqui enquanto analisa.">'+
      esc(APP.coment.geral[c.compA]||"")+"</textarea>"+
    '<div class="mini-kpis">'+
      '<div class="mini-kpi"><div class="k">MC</div><div class="v num">'+E.fmtCurto(c.resA.mc)+"</div></div>"+
      '<div class="mini-kpi"><div class="k">MC %</div><div class="v num">'+(c.resA.mcPct!=null?E.fmtPct(c.resA.mcPct,1):"—")+"</div></div>"+
    "</div>"+
    (lista.length?'<div class="dsec"><h4>Comentários de escopo desta competência</h4><div class="cmt-list">'+
      lista.map(function(x){
        return '<div class="cmt-item"><div class="ch"><b>'+esc(x.tipo)+" "+esc(x.cod)+"</b><small>"+esc(x.nome||"")+"</small></div><p>"+esc(x.txt)+"</p></div>";
      }).join("")+"</div></div>":"");

  $("cmtState").textContent="";
  $("drawer").classList.add("open");
  APP.escAtual=null;
  setTimeout(function(){ var t=$("cmtTxt"); if(t) t.focus(); },240);
}
$("cmtSave").addEventListener("click",function(){
  var c=ctx(), t=$("cmtTxt");
  if(!t) return;
  APP.coment.geral[c.compA]=t.value.trim();
  salvarComentarios(); atualizarBadgeComent(c);
  $("cmtState").textContent="Salvo ✓"; $("cmtState").className="save-state ok";
  if(APP.tab==="resumo") renderResumoFinal(c);
});
$("cmtDel").addEventListener("click",function(){
  var c=ctx();
  delete APP.coment.geral[c.compA];
  var t=$("cmtTxt"); if(t) t.value="";
  salvarComentarios(); atualizarBadgeComent(c);
  $("cmtState").textContent="Apagado"; $("cmtState").className="save-state";
});

/* --- popup de escopo (PEC/CR) --- */
function abrirEscopo(tipo,cod,nome){
  var c=ctx();
  APP.escAtual={tipo:tipo,cod:cod,nome:nome,comp:c.compA};
  var f = tipo==="CR" ? {crs:new Set([cod])} : {pecs:new Set([cod])};
  var lA=E.filtrar(c.linhasA,f), lB=E.filtrar(c.linhasB,f);
  var A=E.resumir(lA), B=E.resumir(lB);
  var dec=E.decompor(lA,lB,function(r){return r.conta;},function(r){return E.rotulo(r.contaTxt);});
  var pes=pessoasDoEscopo(tipo,cod,c.compA), pesB=pessoasDoEscopo(tipo,cod,c.compB);
  var aj=ajustesDoEscopo(tipo,cod,c.compA);

  $("escTitle").textContent=tipo+" "+cod+" · "+nome;
  $("escSub").textContent=E.compLabel(c.compA)+(c.compB?" comparado com "+E.compLabel(c.compB):"");

  var soma=dec.reduce(function(s,d){return s+d.delta;},0);
  $("escBody").innerHTML=
    '<div class="mini-kpis" style="grid-template-columns:repeat(4,1fr)">'+
      '<div class="mini-kpi"><div class="k">ROB</div><div class="v num">'+E.fmtCurto(A.rob)+"</div></div>"+
      '<div class="mini-kpi"><div class="k">ROL</div><div class="v num">'+E.fmtCurto(A.rol)+"</div></div>"+
      '<div class="mini-kpi"><div class="k">MC</div><div class="v num">'+E.fmtCurto(A.mc)+"</div></div>"+
      '<div class="mini-kpi"><div class="k">MC %</div><div class="v num">'+(A.mcPct!=null?E.fmtPct(A.mcPct,1):"—")+"</div></div>"+
    "</div>"+
    '<div class="dsec"><h4>Decomposição do ΔMC ('+E.fmtMoeda(A.mc-B.mc)+" · a soma abaixo fecha "+E.fmtMoeda(soma)+")</h4>"+
      '<div class="dlist">'+dec.slice(0,10).map(function(d){
        return '<div class="drow"><span class="dn">'+esc(d.rotulo)+'</span><span class="dv" style="color:'+
          (d.delta>=0?"var(--pos)":"var(--neg)")+'">'+(d.delta>0?"+":"")+E.fmtMoeda(d.delta)+"</span></div>";
      }).join("")+"</div></div>"+
    '<div class="dsec"><h4>Pessoas (regra dos 5 dias)</h4><div class="dlist">'+
      '<div class="drow"><span class="dn">Ativos em '+E.compLabel(c.compA)+'</span><span class="dv">'+pes.pessoas+"</span></div>"+
      (c.compB?'<div class="drow"><span class="dn">Ativos em '+E.compLabel(c.compB)+'</span><span class="dv">'+pesB.pessoas+"</span></div>":"")+
      '<div class="drow"><span class="dn">Folha estimada (SRA)</span><span class="dv">'+E.fmtMoeda(pes.folha)+"</span></div>"+
    "</div></div>"+
    '<div class="dsec"><h4>Ajustes gerenciais ativos em '+E.compLabel(c.compA)+"</h4>"+
      (aj.length?'<div class="dlist">'+aj.map(function(a){
        return '<div class="drow"><span class="dn">'+esc(a.descricao)+" <small style=\"color:var(--ink-3)\">"+esc(a.tipoAjuste)+
          '</small></span><span class="dv" style="color:'+(a.valor>=0?"var(--pos)":"var(--neg)")+'">'+E.fmtMoeda(a.valor)+"</span></div>";
      }).join("")+"</div>":'<div style="font-size:12.5px;color:var(--ink-3)">Nenhum ajuste ativo nesta competência.</div>')+
    "</div>"+
    '<div class="dsec"><h4>Comentário deste escopo</h4>'+
      '<textarea class="cmt" id="escTxt" placeholder="Justifique a variação para a diretoria…">'+
      esc(comentarioEscopo(c.compA,tipo,cod))+"</textarea></div>";

  $("modalEsc").classList.add("open");
}
$("escClose").addEventListener("click",function(){ $("modalEsc").classList.remove("open"); });
$("escCancel").addEventListener("click",function(){ $("modalEsc").classList.remove("open"); });
$("escSave").addEventListener("click",function(){
  var a=APP.escAtual; if(!a) return;
  var txt=$("escTxt").value.trim();
  var k=chaveEscopo(a.comp,a.tipo,a.cod);
  if(txt) APP.coment.escopo[k]={comp:a.comp,tipo:a.tipo,cod:a.cod,nome:a.nome,txt:txt,ts:Date.now()};
  else delete APP.coment.escopo[k];
  salvarComentarios();
  $("modalEsc").classList.remove("open");
  toast("Comentário salvo em "+E.compLabel(a.comp)+".");
  render();
});

/* =========================================================
   MODAL CONFIGURAR MC
   ========================================================= */
$("btnCfgMC").addEventListener("click",abrirCfg);
$("cfgClose").addEventListener("click",function(){ $("modalCfg").classList.remove("open"); });

var _cfgTemp={};
function abrirCfg(){
  _cfgTemp=JSON.parse(JSON.stringify(APP.overrides));
  var tot=new Map();
  APP.re.forEach(function(r){
    if(!r.sup) return;
    var e=tot.get(r.sup); if(!e){ e={cod:r.sup,nome:E.rotulo(r.supTxt),v:0}; tot.set(r.sup,e); }
    e.v+=r.valor;
  });
  var lista=Array.from(tot.values()).sort(function(a,b){ return a.cod.localeCompare(b.cod); });
  $("cfgBody").innerHTML=lista.map(function(o){
    var atual=E.classificar(o.cod,_cfgTemp);
    return '<div class="cfg-row"><div class="nm"><b>'+esc(o.nome)+"</b><small>"+esc(o.cod)+" · "+E.fmtMoeda(o.v)+"</small></div>"+
      '<div class="cfg-seg" data-sup="'+esc(o.cod)+'">'+
      ["ROB","IMPOSTO","DESPESA","FORA"].map(function(cl){
        return '<button data-cl="'+cl+'" class="'+(atual===cl?"on":"")+'">'+cl+"</button>";
      }).join("")+"</div></div>";
  }).join("");
  Array.prototype.forEach.call($("cfgBody").querySelectorAll(".cfg-seg"),function(seg){
    Array.prototype.forEach.call(seg.querySelectorAll("button"),function(b){
      b.addEventListener("click",function(){
        _cfgTemp[seg.dataset.sup]=b.dataset.cl;
        Array.prototype.forEach.call(seg.querySelectorAll("button"),function(x){ x.classList.toggle("on",x===b); });
      });
    });
  });
  $("modalCfg").classList.add("open");
}
$("cfgApply").addEventListener("click",function(){
  APP.overrides=_cfgTemp; salvarCfg();
  E.classificarLinhas(APP.re,APP.overrides);
  _cacheTip={};
  $("modalCfg").classList.remove("open");
  toast("Classificação aplicada. Tudo recalculado.");
  render();
});
$("cfgReset").addEventListener("click",function(){
  APP.overrides={}; salvarCfg();
  E.classificarLinhas(APP.re,APP.overrides);
  _cacheTip={};
  $("modalCfg").classList.remove("open");
  toast("Voltou para a classificação padrão.");
  render();
});

/* fecha modais clicando no fundo */
Array.prototype.forEach.call(document.querySelectorAll(".modal-bg"),function(bg){
  bg.addEventListener("click",function(e){ if(e.target===bg) bg.classList.remove("open"); });
});
document.addEventListener("keydown",function(e){
  if(e.key==="Escape"){
    Array.prototype.forEach.call(document.querySelectorAll(".modal-bg.open"),function(m){ m.classList.remove("open"); });
    $("drawer").classList.remove("open");
  }
});

