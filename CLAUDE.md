# Guia do projeto — Análise de Resultados · GPS

> Leia o `ESCOPO.md` antes de mexer em qualquer coisa: ele tem as regras de negócio
> confirmadas, os números de referência e o backlog.

## Com quem você está falando

O dono do projeto é o **Nelson**, que **não programa**. Fale em **português**, em linguagem
simples, e explique o que mudou em termos de negócio ("a MC agora aparece com a variação vs
média de 12 meses"), não em termos de código ("refatorei o reducer"). Quando houver uma
decisão a tomar, apresente a recomendação e o motivo em uma frase.

## Como o projeto está organizado

| Arquivo | O que faz |
|---|---|
| `index.html` | Estrutura das telas. Só marcação. |
| `styles.css` | Aparência. Paleta petróleo/teal, números em fonte mono. |
| `engine.js` | **Só faz conta.** Não conhece a tela. Roda no navegador e no Node. |
| `app.js` | Desenha as telas, trata cliques, guarda comentários. |
| `smoke.js` | Testes do motor. `node smoke.js` |

**A regra mais importante:** toda regra de negócio (classificação de conta, materialidade,
regra dos 5 dias, anomalia, decomposição) mora no `engine.js` e tem teste no `smoke.js`.
Se você precisar de uma conta nova, ela nasce no `engine.js` **com teste**, não no `app.js`.

## Antes de dizer que terminou

1. `node smoke.js` — precisa dar **158 ✔ / 0 ✖** (ou mais, se você adicionou testes).
2. Abrir a tela e clicar de verdade. Erro de JavaScript não aparece no teste do motor.
3. Se mexeu em conta, conferir contra a **seção 5 do ESCOPO.md**.

## Armadilhas conhecidas (já custaram caro uma vez)

- **Materialidade é `OU`, nunca `E`.** `|ΔMC| ≥ limiar R$` **OU** `|ΔMC%| ≥ limiar %`.
  Com `E`, PECs grandes que variam muito em reais e pouco em percentual (PEPSICO) sumiam da tela.
  Existe um teste chamado "REGRESSÃO" travando isso. Não mexa nele.
- **O salário do SRA está em `RA ANTEAUM`.** A coluna `SALARIO` vem zerada na exportação.
- **Os sinais do 07.5 já vêm corretos** — receita positiva, imposto e despesa negativos.
  Nunca inverta sinal "para ficar bonito": some direto. Por isso "mais positivo é melhor"
  vale para todos os KPIs, inclusive o imposto.
- **`MC%` só existe quando `ROL > 0`.** Fora disso é `null`, não zero.
- **PEC sem código numérico** (APRENDIZ, CONQUISTAS) não pode ser descartado em silêncio —
  é a diferença de R$ 660 contra o Power BI.
- **A competência do Compras está em `DS_MES_ANO_CR`**, não em `DS_MES_ANO`.
- **Ajustes gerenciais: só os `ATIVO`**, e o valor certo é `VALOR_CALC` (já tem o sinal).

## Convenções de tela

- Competência de análise = **a última selecionada no filtro**; a comparação é com a penúltima.
- Sensibilidade é **global**: mudar o seletor recalcula cartões, tabelas e matriz na hora.
- Nas listas de competência, **a mais recente vem primeiro** (à esquerda / no topo).
- Ao mostrar uma variação, **sempre diga de quem é** (nome do PEC ou do CR), nunca só o valor.

## Onde ficam os dados salvos

`localStorage` do navegador:
- `arGPS.coment.v1` — comentários (gerais por competência e por escopo)
- `arGPS.cfgMC.v1` — reclassificações feitas em "Configurar MC"

Nada vai para servidor. Trocar de navegador ou limpar o cache apaga os comentários —
por isso o Supabase está no backlog.
