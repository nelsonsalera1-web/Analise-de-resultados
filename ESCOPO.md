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

- **Sem build, sem framework.** Quatro arquivos servidos direto pelo Netlify:
  - `index.html` — estrutura das telas
  - `styles.css` — aparência
  - `engine.js` — **só faz conta**, não conhece a tela (roda também no Node)
  - `app.js` — desenha as telas e trata os cliques
  - `smoke.js` — testes do motor (`node smoke.js`)
  - A separação existe para que cada regra de negócio possa ser testada fora do navegador.
- Leitura de Excel via **SheetJS (xlsx 0.18.5)** por CDN (cdnjs).
- **Sem backend.** Comentários persistem em **localStorage** (MVP). Evolução futura:
  Supabase para multi-dispositivo/compartilhado (requer URL + anon key do projeto de homolog).
- Deploy no **Netlify**, **homolog primeiro**, validação, depois produção.
- Acesso protegido por senha (SHA-256 no futuro; hoje comparação simples). Senha atual: `Sordile.321`.
- Paleta petróleo/teal (`--brand #0E7C7B`), fonte system + mono para números.
- **Nunca misturar ambientes de homolog e produção.**

### Ritual de desenvolvimento (ClusterOps)
Claude Code propõe → diff mostrado → `node smoke.js` (deve passar **158 ✔ / 0 ✖**) →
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
1. A diferença de ~**R$ 660** vs Power BI vem de duas linhas especiais ("APRENDIZ – INDIRETO" e
   "CONQUISTAS – FIELD MARKETING") que não têm código de PEC numérico.
   **Nesta versão elas não somem mais**: entram no total e aparecem agrupadas como
   "Sem código de PEC" na matriz, e a tela de importação avisa quantas linhas estão nessa situação.
   Falta decidir se devem virar um PEC próprio com código.
2. 07.5 de teste vai só até MAI/2026.
3. **Os valores desta tabela ainda não foram conferidos contra a versão atual do código** — as
   planilhas reais não estavam disponíveis no ambiente onde ela foi construída. É a primeira coisa
   a fazer na validação (seção 10).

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

## 7. Estado atual (construído e verificado)

**Importação**
- Os 4 arquivos com prévia de validação: cobertura de meses, contagens, avisos e cruzamento CR/PEC.
- Aviso explícito das linhas sem código numérico de PEC (o caso dos R$ 660).

**Motor de cálculo (`engine.js`, coberto por `node smoke.js`)**
- ROB / Imposto / ROL / MC / MC% / Resultado líquido, com MC% só quando ROL > 0.
- Classificação por CC.SUP com reclassificação manual pela tela "Configurar MC" (salva no navegador).
- Anomalia por Z-score modificado (MAD, escala 0,6745, corte 3,5, mínimo 4 pontos).
- Materialidade pela regra **OU** — com teste de regressão travando essa regra.
- Decomposição do ΔMC por conta/CR/PEC que **fecha 100%**, mais separação entre efeito volume e efeito margem.
- Regra dos 5 dias para pessoas ativas, com o salário lido de `RA ANTEAUM`.

**Filtro global (vale para as 4 telas)**
- Competências em chips (padrão: últimas 6) + "selecionar tudo".
- **PEC em blocos clicáveis.**
- **CR, Conta Sup. e Conta digitáveis**, com busca por código ou nome, navegação por teclado e cascata.
- **Sensibilidade global e dinâmica** — muda cartões, tabelas e matriz na hora.

**① Destaques** — KPIs com Δ vs mês anterior; cartões de insight ordenados por impacto, nomeando sempre
o PEC responsável, com narrativa automática, valores realçados, barras dos 3 maiores drivers e chips de
cruzamento (anomalia, headcount, fornecedor, ajustes, comentado). Três tabelas "quem mais variou"
(CRs, Contas, Fornecedores) com **duas comparações** (mês anterior e média de até 12 meses),
cores e setas por sensibilidade, e **ordenação por clique no cabeçalho**.

**② Consolidado** — gráfico com **eixo secundário** (o imposto não fica mais esmagado), colunas largas,
**rótulos de dados**, **ordem invertida** (mês mais recente à esquerda) e balão que mostra o
**PEC de maior variação** e as contas que mais mexeram. Matriz PEC → Conta Sup. → Conta com
métrica selecionável, **formatação condicional por sensibilidade** e **competências invertidas**.

**③ Pessoas & Compras** — resultado × headcount por CR (regra dos 5 dias), folha estimada do SRA
contra o custo de pessoal do 07.5, custo por pessoa, fornecedores da competência e ajustes ativos do recorte.

**④ Resumo** — ROB/Imposto/ROL/MC/MC% por competência, **anotação geral editável por competência**,
**comentários de escopo consolidados** e impressão/PDF.

**Comentários** — painel lateral fixo, sempre acessível, ligado à competência em análise; popup por
escopo (PEC/CR) com decomposição, pessoas e ajustes. Tudo em `localStorage` (`arGPS.coment.v1`).

**Verificação** — `node smoke.js` (158 asserções sobre as regras de negócio) e um roteiro de ponta a ponta
num navegador headless que carrega dados sintéticos e percorre as 4 telas sem erro de execução.

---

## 8. Backlog

### Entregue nesta versão
Filtros 1–3 · Destaques 4–6 · Tabelas 7–9 · Gráfico 10–14 · Matriz 15–16 · Comentários 17–18.

### Em aberto
19. Tornar a **inclusão de ajustes** mais dinâmica (baixa prioridade / a definir).
20. **Validar contra as planilhas reais** — os números da seção 5 ainda não foram conferidos
    nesta versão porque os arquivos não estavam disponíveis no ambiente de desenvolvimento.
21. Decidir o tratamento dos **PECs sem código numérico** (hoje aparecem agrupados como
    "Sem código de PEC" na matriz, e não são mais descartados silenciosamente).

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
