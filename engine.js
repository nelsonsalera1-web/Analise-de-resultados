/* =========================================================
   MOTOR DE CÁLCULO — Análise de Resultados · GPS
   ---------------------------------------------------------
   Este arquivo NÃO mexe na tela. Ele só faz conta.
   Por isso pode ser testado fora do navegador com `node smoke.js`.
   ========================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ENG = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------------------------------------------------------
     1. TEXTO, NÚMEROS E DATAS
     --------------------------------------------------------- */

  var MESES = { JAN:1, FEV:2, MAR:3, ABR:4, MAI:5, JUN:6, JUL:7, AGO:8, SET:9, OUT:10, NOV:11, DEZ:12 };
  var MESES_NOME = ["", "JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];

  // Tira acentos, espaços e maiúsculas para comparar nomes de coluna com folga.
  function norm(s) {
    return String(s == null ? "" : s).trim().toLowerCase()
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  }

  // Lê uma coluna aceitando variações de nome ("CC. SUP", "CC SUP", "cc.sup"...).
  function pick(obj, ...cands) {
    var keys = Object.keys(obj);
    for (var i = 0; i < cands.length; i++) {
      var alvo = norm(cands[i]);
      for (var j = 0; j < keys.length; j++) {
        if (norm(keys[j]) === alvo) return obj[keys[j]];
      }
    }
    return undefined;
  }

  function hasCol(headers, name) {
    var nn = norm(name);
    return headers.some(function (h) { return norm(h) === nn; });
  }

  // Converte qualquer coisa em número. Aceita 1.234,56 / (1.234,56) / "R$ 10".
  function num(v) {
    if (v == null || v === "") return 0;
    if (typeof v === "number") return isFinite(v) ? v : 0;
    var s = String(v).trim().replace(/\s/g, "").replace(/r\$/i, "");
    var neg = /^\(.*\)$/.test(s);
    if (neg) s = s.slice(1, -1);
    if (s.indexOf(",") > -1 && s.indexOf(".") > -1) s = s.replace(/\./g, "").replace(",", ".");
    else if (s.indexOf(",") > -1) s = s.replace(",", ".");
    var n = parseFloat(s);
    if (!isFinite(n)) return 0;
    return neg ? -n : n;
  }

  // Competência -> AAAAMM. Aceita "MAI 2026", 202605, "2026-05".
  function parseComp(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") {
      if (v >= 190001 && v <= 299912 && v % 100 >= 1 && v % 100 <= 12) return Math.trunc(v);
      return null;
    }
    var s = String(v).trim().toUpperCase();
    var m = s.match(/^([A-ZÇ]{3})[\s\/\-.]+(\d{4})$/);
    if (m) { var mm = MESES[m[1]]; if (mm) return (+m[2]) * 100 + mm; }
    m = s.match(/^(\d{4})[\/\-]?(\d{2})$/);
    if (m) { var mo = +m[2]; if (mo >= 1 && mo <= 12) return (+m[1]) * 100 + mo; }
    m = s.match(/^(\d{2})[\/\-](\d{4})$/); // 05/2026
    if (m) { var mo2 = +m[1]; if (mo2 >= 1 && mo2 <= 12) return (+m[2]) * 100 + mo2; }
    return null;
  }

  function compLabel(aaaamm) {
    if (!aaaamm) return "—";
    return MESES_NOME[aaaamm % 100] + " " + Math.floor(aaaamm / 100);
  }
  function compCurto(aaaamm) {
    if (!aaaamm) return "—";
    return MESES_NOME[aaaamm % 100] + "/" + String(Math.floor(aaaamm / 100)).slice(2);
  }
  // Soma (ou subtrai) meses de uma competência AAAAMM.
  function compAdd(aaaamm, n) {
    var idx = Math.floor(aaaamm / 100) * 12 + (aaaamm % 100) - 1 + n;
    return Math.floor(idx / 12) * 100 + (idx % 12) + 1;
  }
  // Lista contínua de competências entre duas pontas.
  function compSeq(min, max) {
    var out = [], c = min;
    while (c <= max) { out.push(c); c = compAdd(c, 1); }
    return out;
  }

  // Data dd/mm/aaaa (ou serial do Excel) -> {ord: aaaammdd, ym: aaaamm}
  function parseData(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") {
      if (v < 1 || v > 80000) return null;
      var d0 = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
      return montaData(d0.getUTCDate(), d0.getUTCMonth() + 1, d0.getUTCFullYear());
    }
    var s = String(v).trim();
    var m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
    if (m) return montaData(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); // ISO
    if (m) return montaData(+m[3], +m[2], +m[1]);
    return null;
  }
  function montaData(d, mo, y) {
    if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return null;
    return { d: d, mo: mo, y: y, ym: y * 100 + mo, ord: y * 10000 + mo * 100 + d };
  }

  // Código numérico no começo do texto: "284645 (SP) - PEPSICO" -> "284645"
  function codigo(v) {
    var m = String(v == null ? "" : v).match(/^\s*(\d+)/);
    return m ? m[1] : null;
  }
  // Nome sem o código na frente, para exibir bonito.
  // "31201 - IMPOSTOS"        -> "IMPOSTOS"
  // "284645 (SP) - PEPSICO"   -> "(SP) - PEPSICO"
  // "33132-SP - FLD"          -> "SP - FLD"
  function rotulo(v) {
    var s = String(v == null ? "" : v).trim();
    return s.replace(/^\s*\d+\s*[-–]?\s*/, "") || s;
  }

  /* ---------------------------------------------------------
     2. CLASSIFICAÇÃO DA MARGEM DE CONTRIBUIÇÃO
     --------------------------------------------------------- */

  var CLASSES = ["ROB", "IMPOSTO", "DESPESA", "FORA"];
  var FORA_FIXO = ["41901", "41902", "43101", "44101"];

  // Regra confirmada no escopo (seção 4.1). `overrides` vem da tela "Configurar MC".
  function classificar(codSup, overrides) {
    var c = String(codSup == null ? "" : codSup);
    if (overrides && Object.prototype.hasOwnProperty.call(overrides, c)) return overrides[c];
    if (c === "31101") return "ROB";
    if (c === "31201") return "IMPOSTO";
    if (FORA_FIXO.indexOf(c) > -1) return "FORA";
    if (c.indexOf("41") === 0) return "DESPESA";
    return "FORA";
  }

  /* ---------------------------------------------------------
     3. LEITURA DAS 4 PLANILHAS -> LINHAS PADRONIZADAS
     --------------------------------------------------------- */

  function lerRE(linhas) {
    var out = [];
    for (var i = 0; i < linhas.length; i++) {
      var r = linhas[i];
      var comp = parseComp(pick(r, "DS_MES_ANO", "DS MES ANO", "COMPETENCIA", "DATA"));
      if (!comp) continue;
      var pecTxt = pick(r, "PEC");
      var crTxt = pick(r, "CR");
      var supTxt = pick(r, "CC. SUP", "CC SUP", "CCSUP");
      var contaTxt = pick(r, "CONTA");
      out.push({
        comp: comp,
        pec: codigo(pecTxt), pecTxt: String(pecTxt == null ? "" : pecTxt).trim(),
        cr: codigo(crTxt), crTxt: String(crTxt == null ? "" : crTxt).trim(),
        sup: codigo(supTxt), supTxt: String(supTxt == null ? "" : supTxt).trim(),
        conta: codigo(contaTxt), contaTxt: String(contaTxt == null ? "" : contaTxt).trim(),
        valor: num(pick(r, "VL_REALIZADO_", "VL_REALIZADO", "VL REALIZADO"))
      });
    }
    return out;
  }

  function lerCompras(linhas) {
    var out = [];
    for (var i = 0; i < linhas.length; i++) {
      var r = linhas[i];
      var comp = parseComp(pick(r, "DS_MES_ANO_CR", "DS_MES_ANO", "COMPETENCIA", "DATA"));
      if (!comp) continue;
      var contaTxt = pick(r, "CONTA");
      var cod = codigo(contaTxt);
      out.push({
        comp: comp,
        fornecedor: String(pick(r, "FORNECEDOR") || "").trim(),
        produto: String(pick(r, "PRODUTO") || "").trim(),
        pec: codigo(pick(r, "PEC")),
        cr: codigo(pick(r, "CR")),
        conta: cod,
        contaTxt: String(contaTxt == null ? "" : contaTxt).trim(),
        sup: cod ? cod.slice(0, 5) : null,   // 5 primeiros dígitos casam com o CC. SUP do 07.5
        valor: num(pick(r, "Tot. VL. Contábil", "Tot VL Contabil", "TOT VL CONTABIL", "VL CONTABIL"))
      });
    }
    return out;
  }

  function lerAjustes(linhas) {
    var out = [];
    for (var i = 0; i < linhas.length; i++) {
      var r = linhas[i];
      var comp = parseComp(pick(r, "COMPETENCIA", "COMPETÊNCIA"));
      if (!comp) continue;
      var st = String(pick(r, "STATUS") || "").trim().toUpperCase();
      out.push({
        comp: comp,
        descricao: String(pick(r, "DESCRICAO", "DESCRIÇÃO") || "").trim(),
        tipoAjuste: String(pick(r, "TIPO_AJUSTE") || "").trim(),
        conta: codigo(pick(r, "CONTA_CONTABIL")),
        contaTxt: String(pick(r, "CONTA_CONTABIL") || "").trim(),
        pec: codigo(pick(r, "PEC")),
        cr: codigo(pick(r, "CR")),
        usuario: String(pick(r, "USER", "USUARIO") || "").trim(),
        valor: num(pick(r, "VALOR_CALC")),   // já vem com o sinal certo
        ativo: st === "ATIVO",
        status: st
      });
    }
    return out;
  }

  function lerSRA(linhas) {
    var out = [];
    for (var i = 0; i < linhas.length; i++) {
      var r = linhas[i];
      var crTxt = pick(r, "CR");
      out.push({
        cr: codigo(crTxt), crTxt: String(crTxt == null ? "" : crTxt).trim(),
        nome: String(pick(r, "Nome", "NOME") || "").trim(),
        funcao: String(pick(r, "Descricao Funcao", "Descrição Função", "FUNCAO") || "").trim(),
        // CRÍTICO: o salário está em RA ANTEAUM. A coluna SALARIO vem zerada.
        salario: num(pick(r, "RA ANTEAUM", "RA ANTEUM", "RA_ANTEAUM")) || num(pick(r, "SALARIO")),
        adm: parseData(pick(r, "Dt Admissao", "Dt Admissão", "DT ADMISSAO")),
        dem: parseData(pick(r, "Dt Demissao", "Dt Demissão", "DT DEMISSAO")),
        situacao: String(pick(r, "Situacao", "Situação") || "").trim()
      });
    }
    return out;
  }

  /* ---------------------------------------------------------
     4. AGREGAÇÃO E MÉTRICAS
     --------------------------------------------------------- */

  // Aplica a classificação em cada linha do 07.5 (chamado sempre que a config de MC muda).
  function classificarLinhas(linhas, overrides) {
    for (var i = 0; i < linhas.length; i++) linhas[i].classe = classificar(linhas[i].sup, overrides);
    return linhas;
  }

  function resumoVazio() {
    return { rob: 0, imposto: 0, despesa: 0, fora: 0, rol: 0, mc: 0, mcPct: null, liquido: 0, n: 0 };
  }

  function fecharResumo(a) {
    a.rol = a.rob + a.imposto;                 // imposto é negativo
    a.mc = a.rol + a.despesa;                  // despesa é negativa
    a.mcPct = a.rol > 0 ? a.mc / a.rol : null; // só faz sentido com ROL positivo
    a.liquido = a.rob + a.imposto + a.despesa + a.fora;
    return a;
  }

  // Soma um conjunto de linhas já classificadas.
  function resumir(linhas) {
    var a = resumoVazio();
    for (var i = 0; i < linhas.length; i++) {
      var l = linhas[i], v = l.valor;
      a.n++;
      if (l.classe === "ROB") a.rob += v;
      else if (l.classe === "IMPOSTO") a.imposto += v;
      else if (l.classe === "DESPESA") a.despesa += v;
      else a.fora += v;
    }
    return fecharResumo(a);
  }

  // Agrupa linhas por uma chave e devolve Map(chave -> resumo), com rótulo guardado.
  function resumirPor(linhas, keyFn, labelFn) {
    var m = new Map();
    for (var i = 0; i < linhas.length; i++) {
      var l = linhas[i];
      var k = keyFn(l);
      if (k == null) continue;
      var a = m.get(k);
      if (!a) { a = resumoVazio(); a.chave = k; a.rotulo = labelFn ? labelFn(l) : k; m.set(k, a); }
      a.n++;
      if (l.classe === "ROB") a.rob += l.valor;
      else if (l.classe === "IMPOSTO") a.imposto += l.valor;
      else if (l.classe === "DESPESA") a.despesa += l.valor;
      else a.fora += l.valor;
    }
    m.forEach(fecharResumo);
    return m;
  }

  function filtrar(linhas, f) {
    if (!f) return linhas;
    return linhas.filter(function (l) {
      if (f.comps && f.comps.size && !f.comps.has(l.comp)) return false;
      if (f.pecs && f.pecs.size && !f.pecs.has(l.pec)) return false;
      if (f.crs && f.crs.size && !f.crs.has(l.cr)) return false;
      if (f.sups && f.sups.size && !f.sups.has(l.sup)) return false;
      if (f.contas && f.contas.size && !f.contas.has(l.conta)) return false;
      return true;
    });
  }

  /* ---------------------------------------------------------
     5. ESTATÍSTICA — ANOMALIA POR MAD (seção 4.3)
     --------------------------------------------------------- */

  function mediana(arr) {
    if (!arr.length) return null;
    var a = arr.slice().sort(function (x, y) { return x - y; });
    var meio = Math.floor(a.length / 2);
    return a.length % 2 ? a[meio] : (a[meio - 1] + a[meio]) / 2;
  }

  function mad(arr) {
    var med = mediana(arr);
    if (med == null) return null;
    return mediana(arr.map(function (x) { return Math.abs(x - med); }));
  }

  // Z-score modificado. Devolve null quando não dá para julgar (< minPontos).
  function zScoreMAD(valor, serie, minPontos) {
    minPontos = minPontos || 4;
    if (!serie || serie.length < minPontos) return null;
    var med = mediana(serie);
    var d = mad(serie);
    if (d === 0 || d == null) {
      // MAD zerado (série muito repetida): cai para o desvio médio absoluto.
      var mad2 = serie.reduce(function (s, x) { return s + Math.abs(x - med); }, 0) / serie.length;
      if (!mad2) return 0;
      return (valor - med) / (1.253314 * mad2);
    }
    return 0.6745 * (valor - med) / d;
  }

  function ehAnomalia(valor, serie, limiar, minPontos) {
    var z = zScoreMAD(valor, serie, minPontos || 4);
    if (z == null) return false;
    return Math.abs(z) >= (limiar || 3.5);
  }

  /* ---------------------------------------------------------
     6. MATERIALIDADE (seção 4.4) — regra é OU, nunca E
     --------------------------------------------------------- */

  var SENSIBILIDADE = {
    alta:  { rs: 25000,  pp: 0.010, nome: "Alta",  desc: "Mostra mais coisas (≥ R$ 25 mil ou ≥ 1,0 p.p.)" },
    media: { rs: 75000,  pp: 0.025, nome: "Média", desc: "Equilíbrio (≥ R$ 75 mil ou ≥ 2,5 p.p.)" },
    baixa: { rs: 200000, pp: 0.050, nome: "Baixa", desc: "Só o muito relevante (≥ R$ 200 mil ou ≥ 5,0 p.p.)" }
  };

  // ATENÇÃO: é OU, não E. A regra antiga (E) escondia PECs grandes. Não regredir.
  function material(deltaMC, deltaMCpct, sens) {
    var s = typeof sens === "string" ? (SENSIBILIDADE[sens] || SENSIBILIDADE.media) : (sens || SENSIBILIDADE.media);
    var porValor = Math.abs(deltaMC || 0) >= s.rs;
    var porPct = deltaMCpct != null && isFinite(deltaMCpct) && Math.abs(deltaMCpct) >= s.pp;
    return porValor || porPct;
  }

  /* ---------------------------------------------------------
     7. DECOMPOSIÇÃO DA VARIAÇÃO
     --------------------------------------------------------- */

  // Decompõe ΔMC por uma chave qualquer (conta, CR, fornecedor...).
  // A soma dos deltas devolvidos fecha exatamente com o ΔMC total.
  function decompor(linhasA, linhasB, keyFn, labelFn) {
    var mA = resumirPor(linhasA.filter(soMC), keyFn, labelFn);
    var mB = resumirPor(linhasB.filter(soMC), keyFn, labelFn);
    var chaves = new Set();
    mA.forEach(function (_, k) { chaves.add(k); });
    mB.forEach(function (_, k) { chaves.add(k); });
    var out = [];
    chaves.forEach(function (k) {
      var a = mA.get(k), b = mB.get(k);
      var va = a ? a.mc : 0, vb = b ? b.mc : 0;
      out.push({
        chave: k,
        rotulo: (a && a.rotulo) || (b && b.rotulo) || k,
        a: va, b: vb, delta: va - vb,
        robA: a ? a.rob : 0, robB: b ? b.rob : 0,
        despA: a ? a.despesa : 0, despB: b ? b.despesa : 0
      });
    });
    out.sort(function (x, y) { return Math.abs(y.delta) - Math.abs(x.delta); });
    return out;
  }
  function soMC(l) { return l.classe !== "FORA"; }

  // Separa o ΔMC em "efeito volume" (vendi mais/menos) e "efeito margem" (rentabilidade).
  // MC = ROL × m  ->  ΔMC = m_B·ΔROL + ROL_B·Δm + ΔROL·Δm
  function efeitoVolumeMargem(a, b) {
    var mB = b.rol > 0 ? b.mc / b.rol : 0;
    var mA = a.rol > 0 ? a.mc / a.rol : 0;
    var dRol = a.rol - b.rol, dM = mA - mB;
    return {
      volume: mB * dRol,
      margem: b.rol * dM,
      misto: dRol * dM,
      total: a.mc - b.mc
    };
  }

  /* ---------------------------------------------------------
     8. PESSOAS — REGRA DOS 5 DIAS (seção 4.2)
     --------------------------------------------------------- */

  function ativoNoMes(adm, dem, aaaamm, minDias) {
    if (minDias == null) minDias = 5;
    var y = Math.floor(aaaamm / 100), mo = aaaamm % 100;
    var ultimoDia = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    var ini = y * 10000 + mo * 100 + 1, fim = y * 10000 + mo * 100 + ultimoDia;
    var a = adm ? adm.ord : -Infinity;
    var d = dem ? dem.ord : Infinity;
    var iniEf = Math.max(a, ini), fimEf = Math.min(d, fim);
    if (iniEf > fimEf) return false;
    var dias = (fimEf % 100) - (iniEf % 100) + 1;
    return dias >= minDias;
  }

  // Headcount e folha estimada por CR numa competência.
  function pessoasPorCR(sra, comp, minDias) {
    var m = new Map();
    for (var i = 0; i < sra.length; i++) {
      var p = sra[i];
      if (!p.cr) continue;
      if (!ativoNoMes(p.adm, p.dem, comp, minDias)) continue;
      var a = m.get(p.cr);
      if (!a) { a = { cr: p.cr, crTxt: p.crTxt, pessoas: 0, folha: 0 }; m.set(p.cr, a); }
      a.pessoas++; a.folha += p.salario || 0;
    }
    return m;
  }

  /* ---------------------------------------------------------
     9. FORMATAÇÃO (usada pela tela e pelos testes)
     --------------------------------------------------------- */

  function fmtInt(n) {
    if (n == null || !isFinite(n)) return "—";
    return Math.round(n).toLocaleString("pt-BR");
  }
  function fmtMoeda(n, casas) {
    if (n == null || !isFinite(n)) return "—";
    return n.toLocaleString("pt-BR", {
      style: "currency", currency: "BRL",
      minimumFractionDigits: casas || 0, maximumFractionDigits: casas || 0
    });
  }
  // Números grandes viram 9,2 mi / 487,9 mil — para caber em rótulo de gráfico.
  function fmtCurto(n) {
    if (n == null || !isFinite(n)) return "—";
    var s = n < 0 ? "-" : "", v = Math.abs(n);
    if (v >= 1e6) return s + (v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mi";
    if (v >= 1e3) return s + (v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 0 }) + " mil";
    return s + v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
  }
  function fmtPct(x, casas) {
    if (x == null || !isFinite(x)) return "—";
    return (x * 100).toLocaleString("pt-BR", {
      minimumFractionDigits: casas == null ? 1 : casas,
      maximumFractionDigits: casas == null ? 1 : casas
    }) + "%";
  }
  function fmtPP(x, casas) {
    if (x == null || !isFinite(x)) return "—";
    var v = x * 100;
    return (v > 0 ? "+" : "") + v.toLocaleString("pt-BR", {
      minimumFractionDigits: casas == null ? 1 : casas,
      maximumFractionDigits: casas == null ? 1 : casas
    }) + " p.p.";
  }
  function fmtDelta(n) {
    if (n == null || !isFinite(n)) return "—";
    return (n > 0 ? "+" : "") + fmtMoeda(n);
  }

  return {
    MESES: MESES, MESES_NOME: MESES_NOME, CLASSES: CLASSES, SENSIBILIDADE: SENSIBILIDADE,
    norm: norm, pick: pick, hasCol: hasCol, num: num,
    parseComp: parseComp, compLabel: compLabel, compCurto: compCurto, compAdd: compAdd, compSeq: compSeq,
    parseData: parseData, codigo: codigo, rotulo: rotulo,
    classificar: classificar, classificarLinhas: classificarLinhas,
    lerRE: lerRE, lerCompras: lerCompras, lerAjustes: lerAjustes, lerSRA: lerSRA,
    resumir: resumir, resumirPor: resumirPor, resumoVazio: resumoVazio, fecharResumo: fecharResumo,
    filtrar: filtrar, soMC: soMC,
    mediana: mediana, mad: mad, zScoreMAD: zScoreMAD, ehAnomalia: ehAnomalia,
    material: material, decompor: decompor, efeitoVolumeMargem: efeitoVolumeMargem,
    ativoNoMes: ativoNoMes, pessoasPorCR: pessoasPorCR,
    fmtInt: fmtInt, fmtMoeda: fmtMoeda, fmtCurto: fmtCurto, fmtPct: fmtPct, fmtPP: fmtPP, fmtDelta: fmtDelta
  };
});
