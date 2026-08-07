/* =========================================================
   smoke.js — testes do motor de cálculo
   Rode com:  node smoke.js
   Cada regra do ESCOPO.md vira pelo menos um teste aqui.
   ========================================================= */
"use strict";
var E = require("./engine.js");

var ok = 0, bad = 0, grupoAtual = "";
function grupo(n){ grupoAtual = n; console.log("\n[1m" + n + "[0m"); }
function t(nome, real, esperado){
  var igual = JSON.stringify(real) === JSON.stringify(esperado);
  if (igual) { ok++; console.log("  [32m✔[0m " + nome); }
  else { bad++; console.log("  [31m✖[0m " + nome + "\n      esperado: " + JSON.stringify(esperado) + "\n      obtido:   " + JSON.stringify(real)); }
}
function tPerto(nome, real, esperado, tol){
  tol = tol == null ? 0.005 : tol;
  var d = Math.abs(real - esperado);
  if (d <= tol) { ok++; console.log("  [32m✔[0m " + nome); }
  else { bad++; console.log("  [31m✖[0m " + nome + "\n      esperado: " + esperado + " (±" + tol + ")\n      obtido:   " + real); }
}

/* ---------------------------------------------------------
   1. TEXTO E NÚMEROS
   --------------------------------------------------------- */
grupo("1. Leitura de texto e números");
t("norm tira acento, espaço e pontuação", E.norm("CC. SUP"), "ccsup");
t("norm com acento", E.norm("Descrição Função"), "descricaofuncao");
t("pick aceita variação do nome da coluna", E.pick({"CC. SUP":"31201 - IMPOSTOS"}, "CC SUP"), "31201 - IMPOSTOS");
t("pick tenta os nomes na ordem dada", E.pick({"VL_REALIZADO":10}, "VL_REALIZADO_", "VL_REALIZADO"), 10);
t("pick devolve undefined quando não acha", E.pick({A:1}, "B"), undefined);
t("hasCol encontra ignorando formato", E.hasCol(["Tot. VL. Contábil"], "tot vl contabil"), true);

t("num de número puro", E.num(1234.56), 1234.56);
t("num em formato brasileiro", E.num("1.234,56"), 1234.56);
t("num só com vírgula decimal", E.num("0,5"), 0.5);
t("num negativo entre parênteses", E.num("(1.234,56)"), -1234.56);
t("num com R$", E.num("R$ 10,00"), 10);
t("num de vazio é zero", E.num(""), 0);
t("num de texto inválido é zero", E.num("abc"), 0);
t("num de null é zero", E.num(null), 0);

/* ---------------------------------------------------------
   2. COMPETÊNCIAS
   --------------------------------------------------------- */
grupo("2. Competências");
t("parseComp de 'MAI 2026'", E.parseComp("MAI 2026"), 202605);
t("parseComp de 'jun 2026' minúsculo", E.parseComp("jun 2026"), 202606);
t("parseComp de inteiro 202605", E.parseComp(202605), 202605);
t("parseComp de '2026-05'", E.parseComp("2026-05"), 202605);
t("parseComp de '05/2026'", E.parseComp("05/2026"), 202605);
t("parseComp de mês inválido", E.parseComp("XXX 2026"), null);
t("parseComp de mês 13 recusado", E.parseComp(202613), null);
t("parseComp de vazio", E.parseComp(""), null);
t("compLabel", E.compLabel(202605), "MAI 2026");
t("compCurto", E.compCurto(202605), "MAI/26");
t("compAdd soma um mês", E.compAdd(202605, 1), 202606);
t("compAdd vira o ano", E.compAdd(202612, 1), 202701);
t("compAdd volta o ano", E.compAdd(202601, -1), 202512);
t("compAdd volta 12 meses", E.compAdd(202605, -12), 202505);
t("compSeq lista contínua", E.compSeq(202511, 202602), [202511, 202512, 202601, 202602]);

/* ---------------------------------------------------------
   3. DATAS E CÓDIGOS
   --------------------------------------------------------- */
grupo("3. Datas e códigos");
t("parseData dd/mm/aaaa", E.parseData("05/03/2026").ord, 20260305);
t("parseData monta o ym", E.parseData("05/03/2026").ym, 202603);
t("parseData com um dígito", E.parseData("5/3/2026").ord, 20260305);
t("parseData ISO", E.parseData("2026-03-05").ord, 20260305);
t("parseData serial do Excel", E.parseData(46086).ord, 20260305);
t("parseData de mês inválido", E.parseData("05/13/2026"), null);
t("parseData de vazio", E.parseData(""), null);
t("codigo do PEC", E.codigo("284645 (SP) - PEPSICO (ALS)"), "284645");
t("codigo do CR", E.codigo("33132-SP - FLD - PEPSICO (CLT) (ALS)"), "33132");
t("codigo quando não é numérico", E.codigo("APRENDIZ - INDIRETO"), null);
t("rotulo tira o código da frente", E.rotulo("31201 - IMPOSTOS S/FATURAMENTO"), "IMPOSTOS S/FATURAMENTO");
t("rotulo do PEC preserva a praça", E.rotulo("284645 (SP) - PEPSICO (ALS)"), "(SP) - PEPSICO (ALS)");
t("rotulo do CR tira só o código", E.rotulo("33132-SP - FLD - PEPSICO"), "SP - FLD - PEPSICO");
t("rotulo mantém texto sem código", E.rotulo("CONQUISTAS"), "CONQUISTAS");

/* ---------------------------------------------------------
   4. CLASSIFICAÇÃO DA MC (escopo 4.1)
   --------------------------------------------------------- */
grupo("4. Classificação da Margem de Contribuição");
t("31101 é ROB", E.classificar("31101"), "ROB");
t("31201 é IMPOSTO", E.classificar("31201"), "IMPOSTO");
t("41901 fica FORA", E.classificar("41901"), "FORA");
t("41902 fica FORA", E.classificar("41902"), "FORA");
t("43101 fica FORA", E.classificar("43101"), "FORA");
t("44101 fica FORA", E.classificar("44101"), "FORA");
t("41101 é DESPESA", E.classificar("41101"), "DESPESA");
t("41999 é DESPESA", E.classificar("41999"), "DESPESA");
t("32101 fica FORA", E.classificar("32101"), "FORA");
t("vazio fica FORA", E.classificar(null), "FORA");
t("override troca a classificação", E.classificar("41901", {"41901": "DESPESA"}), "DESPESA");
t("override não afeta os outros", E.classificar("41101", {"41901": "DESPESA"}), "DESPESA");

/* ---------------------------------------------------------
   5. LEITURA DAS PLANILHAS
   --------------------------------------------------------- */
grupo("5. Leitura das 4 planilhas");
var re = E.lerRE([
  {PEC:"284645 (SP) - PEPSICO (ALS)", CR:"33132-SP - FLD - PEPSICO", "CC. SUP":"31101 - RECEITA", CONTA:"31101001 - SERVICOS", DS_MES_ANO:"MAI 2026", VL_REALIZADO_:1000},
  {PEC:"284645 (SP) - PEPSICO (ALS)", CR:"33132-SP - FLD - PEPSICO", "CC. SUP":"31201 - IMPOSTOS", CONTA:"31201006 - PIS", DS_MES_ANO:"MAI 2026", VL_REALIZADO_:-100},
  {PEC:"284645 (SP) - PEPSICO (ALS)", CR:"33132-SP - FLD - PEPSICO", "CC. SUP":"41101 - PESSOAL", CONTA:"41101001 - SALARIOS", DS_MES_ANO:"MAI 2026", VL_REALIZADO_:-600},
  {PEC:"APRENDIZ - INDIRETO", CR:null, "CC. SUP":"41101 - PESSOAL", CONTA:"41101001 - SALARIOS", DS_MES_ANO:"MAI 2026", VL_REALIZADO_:-660},
  {PEC:"284645 (SP) - PEPSICO (ALS)", CR:"33132-SP - FLD - PEPSICO", "CC. SUP":"31101 - RECEITA", CONTA:"31101001 - SERVICOS", DS_MES_ANO:"SEM COMPETENCIA", VL_REALIZADO_:9999}
]);
t("lerRE descarta linha sem competência", re.length, 4);
t("lerRE extrai o código do PEC", re[0].pec, "284645");
t("lerRE extrai o código do CR", re[0].cr, "33132");
t("lerRE extrai o código do CC. SUP", re[0].sup, "31101");
t("lerRE extrai o código da conta", re[1].conta, "31201006");
t("lerRE guarda a competência", re[0].comp, 202605);
t("lerRE mantém o sinal do valor", re[1].valor, -100);
t("lerRE deixa PEC sem código como null", re[3].pec, null);

var cp = E.lerCompras([
  {FORNECEDOR:"FORNEC A", PEC:"284645 - PEPSICO", CR:"33132 - FLD", CONTA:"41101002 - UNIFORMES", DS_MES_ANO_CR:"MAI 2026", "Tot. VL. Contábil":250},
  {FORNECEDOR:"FORNEC B", PEC:"284645 - PEPSICO", CR:"33132 - FLD", CONTA:"41101002 - UNIFORMES", DS_MES_ANO_CR:"ABR 2026", "Tot. VL. Contábil":100}
]);
t("lerCompras lê o valor contábil", cp[0].valor, 250);
t("lerCompras liga a conta ao CC. SUP pelos 5 dígitos", cp[0].sup, "41101");
t("lerCompras usa DS_MES_ANO_CR", cp[1].comp, 202604);

var aj = E.lerAjustes([
  {DESCRICAO:"Reclass maio", TIPO_AJUSTE:"COMPETENCIA", CONTA_CONTABIL:"41101001 - SALARIOS", VALOR:100, COMPETENCIA:202605, CR:"33132", PEC:"284645", VALOR_CALC:-100, STATUS:"ATIVO"},
  {DESCRICAO:"Cancelado", TIPO_AJUSTE:"COMPETENCIA", CONTA_CONTABIL:"41101001 - SALARIOS", VALOR:50, COMPETENCIA:202605, CR:"33132", PEC:"284645", VALOR_CALC:-50, STATUS:"INATIVO"}
]);
t("lerAjustes usa VALOR_CALC com o sinal pronto", aj[0].valor, -100);
t("lerAjustes marca o ativo", aj[0].ativo, true);
t("lerAjustes marca o inativo", aj[1].ativo, false);
t("lerAjustes converte a competência inteira", aj[0].comp, 202605);

var sra = E.lerSRA([
  {CR:"33132 - FLD", Nome:"FULANO", "Descricao Funcao":"REPOSITOR", "RA ANTEAUM":2500, SALARIO:0, "Dt Admissao":"01/03/2026", "Dt Demissao":null, Situacao:"ATIVO"},
  {CR:"33132 - FLD", Nome:"CICRANO", "Descricao Funcao":"REPOSITOR", "RA ANTEAUM":3000, SALARIO:0, "Dt Admissao":"10/01/2026", "Dt Demissao":"03/05/2026", Situacao:"DEMITIDO"}
]);
t("lerSRA pega o salário em RA ANTEAUM (SALARIO vem zerada)", sra[0].salario, 2500);
t("lerSRA lê a admissão", sra[0].adm.ord, 20260301);
t("lerSRA lê a demissão", sra[1].dem.ord, 20260503);
t("lerSRA aceita sem demissão", sra[0].dem, null);

/* ---------------------------------------------------------
   6. MÉTRICAS: ROB, ROL, MC (escopo 4.1)
   --------------------------------------------------------- */
grupo("6. ROB / Imposto / ROL / MC");
E.classificarLinhas(re, {});
var r = E.resumir(re);
t("ROB soma só o 31101", r.rob, 1000);
t("Imposto soma só o 31201", r.imposto, -100);
t("ROL = ROB + Imposto", r.rol, 900);
t("Despesa soma os 41 que entram na MC", r.despesa, -1260);
t("MC = ROL + Despesas", r.mc, -360);
t("Resultado líquido soma tudo", r.liquido, -360);

var vazio = E.fecharResumo(E.resumoVazio());
t("MC% é null quando ROL é zero", vazio.mcPct, null);
var negativo = E.fecharResumo({rob:-10, imposto:0, despesa:0, fora:0});
t("MC% é null quando ROL é negativo", negativo.mcPct, null);
var positivo = E.fecharResumo({rob:1000, imposto:-100, despesa:-600, fora:0});
tPerto("MC% = MC ÷ ROL", positivo.mcPct, 300 / 900, 1e-9);

// Confere a cadeia de contas com os números validados do consolidado (ESCOPO seção 5).
var consolidado = E.fecharResumo({ rob: 9171152, imposto: -487986, despesa: -7249994, fora: 0 });
t("consolidado MAI/2026 — ROL bate", Math.round(consolidado.rol), 8683166);
t("consolidado MAI/2026 — MC bate", Math.round(consolidado.mc), 1433172);
tPerto("consolidado MAI/2026 — MC% bate (16,5%)", consolidado.mcPct * 100, 16.5, 0.05);

grupo("7. Agrupamento e filtro");
var porPec = E.resumirPor(re, function(x){ return x.pec; }, function(x){ return E.rotulo(x.pecTxt); });
t("resumirPor ignora chave nula", porPec.size, 1);
t("resumirPor soma o grupo", porPec.get("284645").mc, 300);
t("resumirPor guarda o rótulo", porPec.get("284645").rotulo, "(SP) - PEPSICO (ALS)");
t("filtrar por competência", E.filtrar(re, {comps:new Set([202605])}).length, 4);
t("filtrar por competência inexistente", E.filtrar(re, {comps:new Set([202601])}).length, 0);
t("filtrar por PEC", E.filtrar(re, {pecs:new Set(["284645"])}).length, 3);
t("filtrar por conta sup", E.filtrar(re, {sups:new Set(["41101"])}).length, 2);
t("filtro vazio não filtra", E.filtrar(re, {}).length, 4);

/* ---------------------------------------------------------
   8. ANOMALIA POR MAD (escopo 4.3)
   --------------------------------------------------------- */
grupo("8. Detecção de anomalia (MAD)");
t("mediana de lista ímpar", E.mediana([3, 1, 2]), 2);
t("mediana de lista par", E.mediana([1, 2, 3, 4]), 2.5);
t("mediana de lista vazia", E.mediana([]), null);
t("MAD de série constante é zero", E.mad([5, 5, 5, 5]), 0);
t("MAD de série simples", E.mad([1, 2, 3, 4, 5]), 1);
t("z-score exige o mínimo de pontos", E.zScoreMAD(10, [1, 2, 3], 4), null);
t("z-score de série vazia", E.zScoreMAD(10, [], 4), null);
tPerto("z-score do próprio centro é zero", E.zScoreMAD(3, [1, 2, 3, 4, 5]), 0, 1e-9);
tPerto("z-score usa escala 0.6745", E.zScoreMAD(5, [1, 2, 3, 4, 5]), 0.6745 * 2 / 1, 1e-9);
t("valor normal não é anomalia", E.ehAnomalia(4, [1, 2, 3, 4, 5], 3.5, 4), false);
t("valor muito fora é anomalia", E.ehAnomalia(50, [1, 2, 3, 4, 5], 3.5, 4), true);
t("série curta nunca acusa anomalia", E.ehAnomalia(999, [1, 2, 3], 3.5, 4), false);
t("MAD zerado cai para o desvio médio", E.ehAnomalia(100, [5, 5, 5, 5, 5, 6], 3.5, 4), true);

/* ---------------------------------------------------------
   9. MATERIALIDADE (escopo 4.4) — a regra é OU, nunca E
   --------------------------------------------------------- */
grupo("9. Materialidade (regra OU)");
t("Média: passa só pelo valor em R$", E.material(100000, 0.001, "media"), true);
t("Média: passa só pelo percentual", E.material(1000, 0.05, "media"), true);
t("Média: não passa em nenhum dos dois", E.material(1000, 0.001, "media"), false);
t("REGRESSÃO: PEC grande com ΔR$ alto e Δ% baixo continua aparecendo", E.material(234966, 0.002, "media"), true);
t("Materialidade olha o módulo (queda grande conta)", E.material(-234966, -0.002, "media"), true);
t("Alta sensibilidade mostra mais", E.material(30000, 0, "alta"), true);
t("Baixa sensibilidade esconde o mesmo valor", E.material(30000, 0, "baixa"), false);
t("MC% nulo não quebra a regra", E.material(300000, null, "media"), true);
t("MC% nulo sem valor material", E.material(10, null, "media"), false);
t("sensibilidade desconhecida usa Média", E.material(100000, 0, "inexistente"), true);
t("limiares da Alta", [E.SENSIBILIDADE.alta.rs, E.SENSIBILIDADE.alta.pp], [25000, 0.01]);
t("limiares da Média", [E.SENSIBILIDADE.media.rs, E.SENSIBILIDADE.media.pp], [75000, 0.025]);
t("limiares da Baixa", [E.SENSIBILIDADE.baixa.rs, E.SENSIBILIDADE.baixa.pp], [200000, 0.05]);

/* ---------------------------------------------------------
   10. DECOMPOSIÇÃO — precisa fechar 100%
   --------------------------------------------------------- */
grupo("10. Decomposição da variação");
function linha(comp, conta, sup, valor){
  return { comp:comp, pec:"284645", pecTxt:"284645 - PEPSICO", cr:"33132", crTxt:"33132 - FLD",
           sup:sup, supTxt:sup + " - GRUPO", conta:conta, contaTxt:conta + " - CONTA", valor:valor };
}
var mesA = E.classificarLinhas([
  linha(202605, "31101001", "31101", 5000),
  linha(202605, "31201006", "31201", -500),
  linha(202605, "41101001", "41101", -2000),
  linha(202605, "41201001", "41201", -800),
  linha(202605, "43101001", "43101", -3000)   // FORA: não pode entrar na MC
], {});
var mesB = E.classificarLinhas([
  linha(202604, "31101001", "31101", 4000),
  linha(202604, "31201006", "31201", -400),
  linha(202604, "41101001", "41101", -2500),
  linha(202604, "41201001", "41201", -600),
  linha(202604, "43101001", "43101", -1000)
], {});
var rA = E.resumir(mesA), rB = E.resumir(mesB);
t("MC do mês A", rA.mc, 1700);
t("MC do mês B", rB.mc, 500);
t("linhas FORA não entram na MC", rA.liquido, -1300);

var dec = E.decompor(mesA, mesB, function(x){ return x.conta; }, function(x){ return x.contaTxt; });
var somaDec = dec.reduce(function(s, d){ return s + d.delta; }, 0);
tPerto("a decomposição fecha 100% do ΔMC", somaDec, rA.mc - rB.mc, 1e-9);
t("a conta FORA não aparece na decomposição", dec.some(function(d){ return d.chave === "43101001"; }), false);
t("decomposição vem ordenada por impacto", dec[0].chave, "31101001");
t("maior driver com o valor certo", dec[0].delta, 1000);

var vm = E.efeitoVolumeMargem(rA, rB);
tPerto("volume + margem + misto = ΔMC", vm.volume + vm.margem + vm.misto, rA.mc - rB.mc, 1e-9);
t("efeitoVolumeMargem informa o total", vm.total, 1200);

// Item que só existe em um dos meses
var soA = E.classificarLinhas([linha(202605, "41301001", "41301", -900)], {});
var decNovo = E.decompor(soA, [], function(x){ return x.conta; }, function(x){ return x.contaTxt; });
t("conta que só existe no mês atual entra na decomposição", decNovo[0].delta, -900);

/* ---------------------------------------------------------
   11. PESSOAS — regra dos 5 dias (escopo 4.2)
   --------------------------------------------------------- */
grupo("11. Pessoas ativas (regra dos 5 dias)");
var d = E.parseData;
t("mês inteiro conta", E.ativoNoMes(d("01/01/2020"), null, 202605), true);
t("admitido no dia 27 de maio conta (5 dias)", E.ativoNoMes(d("27/05/2026"), null, 202605), true);
t("admitido no dia 28 de maio não conta (4 dias)", E.ativoNoMes(d("28/05/2026"), null, 202605), false);
t("demitido no dia 5 conta (5 dias)", E.ativoNoMes(d("01/01/2020"), d("05/05/2026"), 202605), true);
t("demitido no dia 3 não conta (3 dias)", E.ativoNoMes(d("01/01/2020"), d("03/05/2026"), 202605), false);
t("admitido depois do mês não conta", E.ativoNoMes(d("10/06/2026"), null, 202605), false);
t("demitido antes do mês não conta", E.ativoNoMes(d("20/04/2026"), d("25/04/2026"), 202605), false);
t("admitido e demitido dentro do mês, 6 dias", E.ativoNoMes(d("10/05/2026"), d("15/05/2026"), 202605), true);
t("admitido e demitido dentro do mês, 2 dias", E.ativoNoMes(d("10/05/2026"), d("11/05/2026"), 202605), false);
t("fevereiro: admitido dia 24 conta (5 dias)", E.ativoNoMes(d("24/02/2026"), null, 202602), true);
t("fevereiro: admitido dia 25 não conta (4 dias)", E.ativoNoMes(d("25/02/2026"), null, 202602), false);
t("sem admissão nem demissão conta", E.ativoNoMes(null, null, 202605), true);
t("tolerância configurável: 1 dia", E.ativoNoMes(d("31/05/2026"), null, 202605, 1), true);

var quadro = E.lerSRA([
  {CR:"33132 - FLD", "RA ANTEAUM":2500, "Dt Admissao":"01/01/2020", "Dt Demissao":null},
  {CR:"33132 - FLD", "RA ANTEAUM":3000, "Dt Admissao":"01/01/2020", "Dt Demissao":"03/05/2026"},
  {CR:"44444 - OUTRO", "RA ANTEAUM":1500, "Dt Admissao":"01/01/2020", "Dt Demissao":null}
]);
var hc = E.pessoasPorCR(quadro, 202605);
t("headcount do CR exclui quem saiu cedo", hc.get("33132").pessoas, 1);
t("folha estimada usa RA ANTEAUM", hc.get("33132").folha, 2500);
t("headcount separa por CR", hc.get("44444").pessoas, 1);
t("headcount do mês anterior inclui quem saiu depois", E.pessoasPorCR(quadro, 202604).get("33132").pessoas, 2);

/* ---------------------------------------------------------
   12. FORMATAÇÃO
   --------------------------------------------------------- */
grupo("12. Formatação para a tela");
t("fmtInt arredonda e usa ponto de milhar", E.fmtInt(1433172.4), "1.433.172");
t("fmtInt de nulo", E.fmtInt(null), "—");
t("fmtCurto em milhões", E.fmtCurto(9171152), "9,2 mi");
t("fmtCurto em milhares", E.fmtCurto(-487986), "-488 mil");
t("fmtCurto de valor pequeno", E.fmtCurto(-360), "-360");
t("fmtPct com uma casa", E.fmtPct(0.165), "16,5%");
t("fmtPct de nulo", E.fmtPct(null), "—");
t("fmtPP mostra o sinal", E.fmtPP(0.021), "+2,1 p.p.");
t("fmtPP negativo", E.fmtPP(-0.021), "-2,1 p.p.");
t("fmtMoeda de nulo", E.fmtMoeda(null), "—");
t("fmtDelta positivo tem sinal", E.fmtDelta(100).charAt(0), "+");

/* ---------------------------------------------------------
   RESULTADO
   --------------------------------------------------------- */
console.log("\n" + "─".repeat(52));
console.log((bad === 0 ? "[32m" : "[31m") + ok + " ✔  /  " + bad + " ✖[0m");
console.log("─".repeat(52) + "\n");
process.exit(bad === 0 ? 0 : 1);
