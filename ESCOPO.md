# Análise de Resultados · GPS — Escopo do Projeto

> Documento de contexto para o Claude Code. Descreve o objetivo, os dados, as regras
> de negócio confirmadas, o estado atual da ferramenta e o backlog de melhorias.
> **Idioma de trabalho: português. O dono (Nelson) é leigo em programação** —
> explicar em linguagem simples, passo a passo, e validar números contra dados reais.

---

## 1. Objetivo

Ferramenta interna que **substitui a análise manual feita hoje no portal Power BI do Grupo GPS**.
A função central é **encontrar divergências de receita/despesa por competência sem o usuário
precisar procurar linha por linha**, justificar a Margem de Contribuição (MC) de cada contrato,
e permitir comentários salvos para apresentar à diretoria.

Princípio de design (baseado em boas práticas de FP&A): **entregar insights prontos** —
decompor automaticamente as variações em drivers, ranquear por impacto (Pareto),
gerar narrativa em linguagem natural e focar nos poucos itens materiais.

---

## 2. Stack e convenções

- **Arquivo único HTML** (`analise-resultados-gps.html`), vanilla JS, sem build.
- Leitura de Excel via **SheetJS (xlsx 0.18.5)** por CDN (cdnjs).
- **Sem backend.** Comentários persistem em **localStorage** (MVP). Evolução futura:
  Supabase para multi-dispositivo/compartilhado (requer URL + anon key do projeto de homolog).
- Deploy no **Netlify**, **homolog primeiro**, validação, depois produção.
- Acesso protegido por senha (SHA-256 no futuro; hoje comparação simples). Senha atual: `Sordile.321`.
- Paleta petróleo/teal (`--brand #0E7C7B`), fonte system + mono para números.
- **Nunca misturar ambientes de homolog e produção.**

### Ritual de desenvolvimento (ClusterOps)
Claude Code propõe → diff mostrado → `node smoke.js` (deve passar 125 ✔ / 0 ❌) →
Nelson aprova com "pode commitar" → commit → PR merge → Netlify publica → Nelson valida no homolog.
Repositório privado; guia do projeto em `CLAUDE.md` na raiz.

---

## 3. Fontes de dados (4 planilhas Excel)

O usuário sobe 4 arquivos. Cruzamento **sempre por CR; se não houver CR, por PEC**
(um CR pertence a exatamente um PEC).

### 3.1. 07.5 — Receitas e Despesas (base do resultado)
Colunas: `PEC, CR, CC. SUP, CONTA, DS_MES_ANO, NU_ANO, VL_REALIZADO_`.
- `PEC`: ex. `284645 (SP) - PEPSICO (ALS)` → código = `284645`.
- `CR`: ex. `33132-SP - FLD - PEPSICO (CLT) (ALS)`.
- `CC. SUP`: grupo de conta, ex. `31201 - IMPOSTOS S/FATURAMENTO` → código = `31201`.
- `CONTA`: conta detalhada, ex. `31201006 - CREDITO DE PIS`.
- `DS_MES_ANO`: competência no formato `MAI 2026`.
- `VL_REALIZADO_`: valor. **Sinais já vêm corretos**: receita positiva, imposto/despesas negativos → somáveis diretamente.
- **Pegadinha:** o arquivo de teste vai só até **MAI/2026** (JUN/2026 aparece zerado). Exportações mais novas trazem meses adicionais.

### 3.2. COMPRAS
Colunas: `FORNECEDOR, PRODUTO, EMPRESA, CONTA, NOTA, PEC, CR, CFOP, TES, Tot. VL. Contábil, DS_MES_ANO_CR, NU_ANO`.
- Competência em `DS_MES_ANO_CR` (`MAI 2026`).
- Valor em `Tot. VL. Contábil`.
- `CONTA` → os 5 primeiros dígitos casam com o `CC. SUP` do 07.5 (para ligar fornecedor ao grupo de despesa).
- Explica variações por fornecedor.

### 3.3. AJUSTES_GERENCIAIS
Colunas: `DESCRICAO, TIPO_AJUSTE, CONTA_CONTABIL, TIPO(C/D), VALOR, COMPETENCIA(YYYYMM int), CR, PEC, USER, VALOR_CALC(já com sinal), STATUS(ATIVO/INATIVO)`.
- **Usar `VALOR_CALC`** (já vem com sinal correto).
- **Só os ATIVOS contam.**
- `COMPETENCIA` é inteiro `202605`.
- Representam realocações de competência (timing) — **já explicam parte da variação**; devem aparecer no popup de comentário do escopo.

### 3.4. SRA — Documentação e Funcionais (quadro de pessoas)
Colunas-chave: `CR, RA ANTEAUM, Dt Admissao, Dt Demissao, Situacao, Nome, Descricao Funcao`.
- **CRÍTICO: o salário está na coluna `RA ANTEAUM` (a coluna `SALARIO` vem zerada).**
- Datas no formato `dd/mm/yyyy`.
- Usado para nº de pessoas ativas e folha estimada por CR/competência.

---

## 4. Regras de negócio confirmadas

### 4.1. Margem de Contribuição
- Classificação por código `CC. SUP`:
  - `31101` → **ROB** (receita bruta)
  - `31201` → **IMPOSTO**
  - `41901, 41902, 43101, 44101` → **FORA** (financeiras, receita não operacional, não dedutíveis)
  - começa com `41` (demais) → **DESPESA** (entra na MC)
  - resto → **FORA**
- `ROL = ROB + IMPOSTO` (imposto negativo).
- `MC = ROL + DESPESAS` (despesas negativas).
- `MC% = MC ÷ ROL` — **só calcular quando ROL > 0**.
- Tela de configuração permite **reclassificar cada grupo CC.SUP** manualmente; ao aplicar, tudo recalcula.

### 4.2. Nº de pessoas ativas — regra dos 5 dias
Uma pessoa conta como ativa em um mês se ficou presente **≥ 5 dias** no mês
(considerando admissão e demissão). Função `ativoNoMes(adm, dem, aaaamm, minDias=5)`.

### 4.3. Detecção de anomalia — Z-score modificado por MAD
- Usar **mediana + MAD (Median Absolute Deviation)**, escala `0.6745`, threshold `3.5`, mínimo 4 pontos.
- Motivo: com < 30 meses de histórico, desvio-padrão comum é instável; MAD é robusto a outliers.

### 4.4. Materialidade (para os insights)
- **REGRA CORRIGIDA: material se `|ΔMC| ≥ limiarR$` OU `|ΔMC%| ≥ limiar%`** (OU, não E).
- A regra antiga (E) escondia PECs grandes que variavam muito em R$ mas pouco em % (ex.: PEPSICO). **Não regredir para AND.**
- Limiares por sensibilidade (Alta/Média/Baixa) — controle global, dinâmico.
- Ranquear por `|ΔMC|` (Pareto).

### 4.5. Cruzamento entre tabelas
Sempre por **CR** (se o escopo é um CR) **ou por PEC** (se o escopo é um PEC, agregando seus CRs).
Ajustes casam por CR (se filtrando CR) senão por PEC.

---

## 5. Números validados (referência de conferência)

Calculados via script Node contra os dados reais — devem bater sempre:

| Métrica | Valor esperado |
|---|---|
| Consolidado MAI/2026 — ROB | 9.171.152 |
| Consolidado MAI/2026 — Imposto | −487.986 |
| Consolidado MAI/2026 — ROL | 8.683.166 |
| Consolidado MAI/2026 — MC | 1.433.172 |
| Consolidado MAI/2026 — MC% | 16,5% |
| Resultado líquido PEPSICO (284645) — MAI/2026 | 624.503 |
| Resultado líquido PEPSICO — ABR/2026 | 389.016 |
| ΔMC PEPSICO MAI vs ABR (decomposição fecha 100%) | 234.966 |
| SRA — total de pessoas / CRs distintos | 1.883 / 142 |

**Observações conhecidas:**
1. O total geral fica ~**R$ 660 acima** do Power BI porque duas linhas especiais
   ("APRENDIZ – INDIRETO" e "CONQUISTAS – FIELD MARKETING") não têm código de PEC numérico
   e são descartadas. Decidir se devem entrar como bucket próprio.
2. 07.5 de teste vai só até MAI/2026.

---

## 6. Arquitetura — filtro global + 4 telas

**Filtro global (barra fixa, vale para todas as telas):**
- **Competências**: seleção múltipla por checkbox (padrão: últimas 6). "Selecionar tudo".
- **PEC, CR, Conta Sup, Conta** em cascata.
- **Sensibilidade** (Alta / Média / Baixa) — deve ser global e recalcular tudo ao mudar.
- Botão **Configurar MC**.

**① Destaques (tela principal).** KPIs (ROB, ROL, Imposto, MC, MC%) com Δ vs mês anterior.
Cartões de insight ordenados por impacto na MC, com narrativa automática (decomposição de drivers),
selo de anomalia (MAD) e chips de cruzamento (headcount SRA, fornecedor Compras, ajustes, comentado).
Três tabelas "quem mais variou": CRs, Contas, Fornecedores.

**② Consolidado.** Gráfico (colunas ROB e Imposto + linha MC) com balão no hover;
matriz dinâmica **PEC → Conta Sup → Conta** (expand/collapse), métrica selecionável
(Resultado líquido / ROB / Imposto / MC).

**③ Pessoas & Compras.** Resultado × nº de pessoas por CR (regra 5 dias, custo de PESSOAL do 07.5
vs headcount + folha do SRA); fornecedores por competência.

**④ Resumo (impressão).** ROB e MC compactos por competência + comentários consolidados; editável; `window.print()`.

**Comentários + Ajustes.** Popup por escopo (PEC/CR) com decomposição, pessoas, **ajustes do escopo**
e caixa de comentário salva. Persistência em localStorage (chave `arGPS.coment.v1`).

---

## 7. Estado atual (já construído e validado)

- Importação das 4 planilhas com prévia de validação (cobertura de meses, avisos, cruzamento CR/PEC).
- Motor de cálculo ROB/ROL/Imposto/MC/MC% por PEC→CR (validado: bate 100% com os números da seção 5).
- Filtro global com checkbox de competências + selects em cascata + Configurar MC.
- Destaques com cartões de insight (decomposição fecha 100% do ΔMC), anomalia MAD, cruzamentos e 3 tabelas top.
- Consolidado com gráfico SVG próprio + matriz pivot PEC→ContaSup→Conta.
- Pessoas & Compras e Resumo/impressão.
- Comentários + ajustes no popup (localStorage).
- **Correção aplicada:** materialidade passou de E para **OU** (PECs grandes não somem mais).

---

## 8. Backlog de melhorias pendentes (prioridade do usuário)

### Filtros
1. **Filtro de PEC em blocos/chips clicáveis** (não dropdown) — clicar no bloco filtra o relatório inteiro.
2. **Filtros de CR, Conta Sup e Conta digitáveis** (busca por nome digitando; datalist/autocomplete).
3. **Sensibilidade no filtro global** e **dinâmica**: ao mudar, recalcular cartões, tabelas e matriz na hora.
   (Hoje o seletor de sensibilidade não estava atualizando os cartões.)

### Destaques — cartões
4. Insights sempre referentes ao **último mês da competência filtrada** (compA = última selecionada; compB = penúltima).
5. Cartões um pouco **maiores**; **realçar valores** (negrito/vermelho/sublinhado) para valores acima/abaixo — chamar atenção. Manter o formato geral, que foi aprovado.
6. **Sempre nomear o PEC responsável** pela variação quando não há PEC filtrado (não basta dizer "variou X").

### Destaques — tabelas "que mais variaram" (CRs, Contas, Fornecedores)
7. Três comparações por linha: **último mês vs mês anterior** e **último mês vs média dos últimos 12 meses** (quando houver histórico).
8. **Formatação condicional** com **cores e setas** para os desvios — destacar visualmente onde aumentou/caiu mais.
9. **Tabelas classificáveis** (ordenar clicando no cabeçalho).

### Consolidado — gráfico de colunas
10. **Colunas proporcionais com dois eixos** (o Imposto ficava esmagado sob o ROB) — usar eixo secundário para o Imposto não ficar minúsculo.
11. **Rótulos de dados** nas colunas.
12. **Colunas mais largas.**
13. **Eixo invertido**: a primeira coluna à esquerda deve ser a **última competência filtrada**, indo até a mais antiga à direita.
14. **Balão (hover)**: além das contas/despesas, mostrar o **PEC que teve maior variação**.

### Consolidado — matriz dinâmica
15. **Formatação condicional** nas células: quedas fortes em **vermelho**, altas fortes em **âmbar/amarelo**, usando o **conceito de sensibilidade**; **dinâmica** ao mudar filtro/sensibilidade.
16. **Ordem das competências invertida**: primeira coluna (à esquerda) = **última competência vigente**.

### Comentários (o que mais incomoda)
17. **Campo de comentário fixo** (cabeçalho ou painel lateral) sempre acessível, para ir digitando durante a análise, **por competência**.
18. Na guia **Resumo**, **consolidar todos os comentários por competência** (anotação geral da competência + comentários de escopo daquela competência).

### Ajustes
19. Tornar a **inclusão de ajustes mais dinâmica/fácil** (o usuário está em dúvida se é necessário agora — **baixa prioridade / a definir**).

---

## 9. Pendências e decisões futuras

- **Supabase para comentários** (multi-dispositivo/compartilhado): requer URL + anon key do projeto de homolog.
- Decidir tratamento dos **PECs sem código numérico** (diferença de R$ 660 vs Power BI).
- Migrar autenticação para **SHA-256**.
- Manter a prática de **validar cada bloco contra dados reais** (script Node com xlsx) antes de promover.

---

## 10. Como validar (checklist rápido)

1. Subir no **homolog do Netlify**.
2. Entrar com a senha, subir as 4 planilhas, clicar em **Analisar resultados**.
3. Conferir os KPIs do consolidado contra a seção 5 (MC MAI/2026 = 1.433.172; MC% 16,5%).
4. Conferir a matriz "Resultado" do PEPSICO (MAI 624.503; ABR 389.016).
5. Testar filtro, sensibilidade dinâmica, ordenação de tabelas, comentários salvos e impressão do Resumo.
