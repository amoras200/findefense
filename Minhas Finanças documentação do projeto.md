# Minhas Finanças: documentação do projeto

Planejador financeiro por objetivos (método das “caixinhas”) para um casal · versão 1.0 · 18/12/2026

## 1. Visão geral

**Problema.** Quem está começando a organizar as finanças precisa saber quanto separar por mês para cada objetivo, sem planilhas complicadas, e ver o plano se ajustar sozinho quando a renda ou os gastos mudam.

**Solução.** Uma aplicação web em que cada objetivo é uma caixinha com valor, prazo opcional e prioridade. Todo mês o sistema divide o dinheiro disponível entre as caixinhas por ordem de prioridade. O usuário lança receitas e gastos manualmente e o plano é recalculado. Existe um extrato de tudo o que aconteceu.

**Usuários.** Duas pessoas (um casal) compartilhando os mesmos dados, com acesso privado.

**Princípios**

- Simplicidade: poucas categorias (6 a 8) e lançamento manual no fim do mês, para o sistema não ser abandonado.
- Uma única fonte da verdade: a regra de cálculo existe em um só lugar (o backend).
- Dinheiro em centavos, como inteiro, nunca em ponto flutuante.
- Tudo que mexe em saldo deixa rastro no extrato (auditável e reversível).
- Verde para o que está dentro do plano ou é ganho, vermelho para perda ou o que ficou abaixo do ideal.

## 2. Cenário inicial (configuração padrão)

Valores usados no protótipo, todos editáveis:

| Item | Valor |
| --- | --- |
| Salário do estágio | R$ 2.000 |
| VR (alimentação) | R$ 1.188 |
| Almoço nos dias presenciais (VR) | R$ 450 |
| Mercado de casa (resto do VR) | R$ 738 |
| **Disponível para objetivos** | **R$ 2.000** |

O transporte é coberto pelo VT, então não entra como gasto.

Objetivos iniciais, em ordem de prioridade:

| Prio. | Objetivo | Meta | Regra |
| --- | --- | --- | --- |
| 1 | Dívida do banco | R$ 2.000 | Prazo de 5 meses |
| 2 | Reserva inicial | R$ 1.200 | 10% do disponível |
| 3 | Conserto do carro | R$ 3.500 | 20% do disponível |
| 4 | Reserva completa (carro e vida) | R$ 2.300 | 5% do disponível |
| 5 | Roupas novas | R$ 600 | 5% do disponível |
| 6 | Perfume bom | R$ 400 | 5% do disponível |
| 7 | Lazer do casal | sem teto | 10% do disponível |

Com esses números, o plano separa cerca de R$ 1.500 por mês e deixa cerca de R$ 500 de sobra livre.

Observação sobre a dívida: antes de parcelar, vale pedir o valor à vista ou em poucas parcelas, porque bancos costumam dar desconto na quitação.

## 3. Regras de negócio

### 3.1 Tipos de objetivo

- **Com prazo** (`months` preenchido): valor mensal ideal = (meta − guardado) ÷ meses.
- **Sem prazo** (`months` vazio): valor mensal ideal = porcentagem × dinheiro disponível. O sistema mostra a previsão de meses até a meta nesse ritmo.
- **Sem teto** (`target = 0`): só aplica a porcentagem e não tem barra de progresso (ex.: lazer).

### 3.2 Prioridade e corte

Os objetivos são atendidos em ordem crescente de prioridade (1 é o mais importante). Quando o dinheiro acaba, os de prioridade menos importante recebem menos ou nada e aparecem em vermelho, com o valor ideal e o quanto faltou.

### 3.3 Gastos do mês

- **Imprevistos** (valor solto): reduzem o disponível do mês.
- **Gastos pontuais** (ex.: perfume de R$ 300): têm nome, valor e origem.
  - *Do dinheiro do mês*: reduz o disponível e o plano se redistribui.
  - *Da caixinha*: reduz o saldo guardado daquele objetivo e não mexe no disponível.
- Gastos pontuais pertencem a um único mês. Quando o mês é fechado, eles somem das finanças do mês seguinte e permanecem só no extrato.

### 3.4 Fechamento do mês

Ao confirmar os aportes, o sistema registra a receita e um aporte por objetivo, soma os aportes ao saldo guardado, zera imprevistos e gastos pontuais e abre o mês seguinte. O fechamento deve poder ser desfeito (reabrir) enquanto o mês seguinte não for fechado.

### 3.5 Decisões em aberto

- Gasto da caixinha maior que o saldo dela: recusar ou permitir saldo negativo (em vermelho)?
- Meta com prazo que já venceu e continua aberta: sinalizar como “atrasada”.
- Prazo por data (“até março”) em vez de número de meses.
- Arredondamento: sempre para baixo, e o resto vai para a sobra livre.

## 4. Cálculo do plano

Função pura, sem acesso a banco (fácil de testar). Todos os valores em centavos.

```
available = max(0, receita_do_mes - soma(fixos) - extra - soma(pontuais do dinheiro do mes))
restante  = available

para cada goal ordenado por priority:
    falta   = target > 0 ? max(0, target - saved) : infinito
    ideal   = months ? falta / months : pct/100 * available
    ideal   = min(ideal, falta)
    alocado = min(ideal, restante)
    restante -= alocado
    eta     = (alocado > 0 e falta finito) ? ceil(falta / alocado) : null
    abaixo_do_ideal = alocado < ideal
```

Saídas: `available`, `restante` (sobra livre), `bal` (receita − fixos − extras, que pode ser negativo e fica vermelho) e, por objetivo, `{ ideal, alocado, eta, abaixo_do_ideal }`.

O saldo guardado de cada objetivo é **derivado do extrato**:

```
saved(goal) = opening_balance
            + soma(aportes do goal)
            - soma(gastos pagos pela caixinha do goal)
```

## 5. Modelo de dados (Postgres)

```
users            id, email, password_hash, name
households       id, name
members          household_id, user_id, role
income_sources   id, household_id, name, amount_cents, active
fixed_expenses   id, household_id, name, amount_cents, active
goals            id, household_id, name, category, target_cents (0 = sem teto),
                 months (null = sem prazo), pct (null se tiver prazo),
                 priority, archived_at, opening_balance_cents, version
months           household_id, ym ('2026-12'), actual_income_cents (null = esperado),
                 extra_cents, closed_at          -- unique (household_id, ym)
one_off_spends   id, household_id, ym, name, amount_cents,
                 goal_id (null = dinheiro do mes)
ledger           id, household_id, ym, kind ('income'|'spend'|'contribution'),
                 goal_id, description, amount_cents, created_by, created_at,
                 ref_id (liga ao one_off_spend para poder desfazer)
invites          id, household_id, token_hash, expires_at, used_at
```

Observações: valores monetários são inteiros em centavos; toda tabela de dados leva `household_id`; o extrato nunca é editado, só recebe lançamentos novos ou remoção do lançamento ligado a um gasto desfeito.

## 6. Backend

### 6.1 Fechar o mês (transação única e idempotente)

1. Trava o registro do mês (`SELECT ... FOR UPDATE`).
2. Se `closed_at` já existe, devolve erro (evita clique duplo).
3. Recalcula o plano no servidor, sem confiar nos valores enviados pelo front.
4. Grava no extrato a receita e um aporte por objetivo.
5. Marca `closed_at`.
6. Cria o mês seguinte vazio (sem pontuais, `extra = 0`).

**Reabrir**: remove os lançamentos do fechamento e limpa `closed_at`, só se o mês seguinte ainda estiver aberto.

### 6.2 Gastos pontuais

- Criar: insere em `one_off_spends` e no extrato (`kind = spend`) com `ref_id`.
- Excluir: remove o gasto e a linha do extrato ligada a ele; o saldo da caixinha volta sozinho, por ser derivado.
- Validar no servidor a regra definida para saldo insuficiente na caixinha.

### 6.3 API (REST)

```
POST   /auth/login | /auth/logout | /auth/accept-invite
GET    /me

GET    /months/:ym                  dados do mes + plano calculado
PATCH  /months/:ym                  receita real, extra
POST   /months/:ym/spends           DELETE /spends/:id
POST   /months/:ym/close            POST /months/:ym/reopen

CRUD   /income-sources, /fixed-expenses, /goals
GET    /ledger?from=&to=&goal_id=   extrato com filtros
GET    /export                      JSON com tudo (backup)
POST   /import
```

`GET /months/:ym` já devolve o plano pronto, para que o front nunca reimplemente a regra.

### 6.4 Concorrência (duas pessoas editando)

- Dados em linhas separadas (e não um único bloco), para evitar que a última gravação apague a do outro.
- Campo `version` nas linhas editáveis: `UPDATE ... WHERE version = :v`. Se a versão mudou, responde 409 e o front recarrega.
- Opcional: polling a cada poucos segundos ou WebSocket para ver a edição do outro.

### 6.5 Segurança

- Autorização em toda consulta: `WHERE household_id = <do usuario logado>`, via middleware. Um id trocado na URL não pode expor outro casal.
- Cadastro fechado: sem rota pública de registro. O primeiro usuário cria o casal e gera um convite de uso único e com validade para o segundo.
- Senha com argon2 ou bcrypt (ou link mágico por e-mail). Cookie de sessão `HttpOnly`, `Secure`, `SameSite=Lax`.
- HTTPS obrigatório, rate limit no login, validação de entrada (valores positivos, `ym` válido).
- Backups automáticos do banco e um teste de restauração.

### 6.6 Stack sugerida

- **Mais controle:** Node (Fastify) ou Python (FastAPI) + Postgres, hospedado em Fly.io, Railway ou Render. A lógica do plano fica em um módulo isolado, com testes.
- **Mais rápido:** Supabase (Postgres, login e regras de acesso por linha). Escreve-se só o cálculo e o fechamento do mês.

## 7. Frontend

### 7.1 Estrutura da página (uma tela rolável, boa no celular)

1. **Resumo**: quatro indicadores: receita do mês, gastos fixos + extras, disponível para objetivos (verde se positivo, vermelho se negativo) e sobra livre após o plano.
2. **Este mês**: receita real recebida (o valor esperado aparece como sugestão) e gastos extras.
3. **Receitas esperadas**: lista editável (nome, valor, remover) com “+ receita”.
4. **Gastos fixos mensais**: lista editável com “+ gasto fixo”.
5. **Objetivos**: um cartão por objetivo.
6. **Gastos pontuais do mês**: lista com o botão de remover e um formulário (o que, valor, origem).
7. **Confirmar aportes do mês**: botão que fecha o mês, com histórico resumido.
8. **Extrato**: lançamentos em ordem do mais recente, com filtros por mês e por objetivo.

### 7.2 Cartão de objetivo

- Campos: nome, tipo/categoria, meta, já guardado (somente leitura quando vier do extrato), prazo em meses, % do disponível, prioridade.
- Mostra: barra de progresso (se tiver meta), valor a separar neste mês, previsão de meses para concluir e a porcentagem concluída.
- Estado “abaixo do ideal”: borda e texto em vermelho, com o valor ideal e o quanto faltou.

### 7.3 Cores e comportamento

- Verde: ganhos, valores dentro do plano e receita no extrato. Vermelho: gastos, saldo negativo e metas abaixo do ideal. Neutro: aportes.
- Tema claro e escuro automáticos, a partir de variáveis CSS.
- Valores formatados em real (`pt-BR`, BRL).
- Salvar ao terminar de editar o campo (evento `change`) e redesenhar com o resultado do servidor.
- Se outra pessoa alterou o mesmo dado (erro 409), recarregar e avisar.
- Mobile primeiro: campos que quebram de linha, sem rolagem lateral.

### 7.4 Estado e organização do código

- O front não calcula o plano: consome o resultado de `GET /months/:ym`. (No protótipo o cálculo roda no navegador; no produto final ele vai para o servidor.)
- Escapar todo texto digitado pelo usuário antes de colocá-lo na página (nomes de objetivos, descrições).
- Componentes sugeridos: `Resumo`, `MesAtual`, `ListaEditavel` (receitas e fixos), `CartaoObjetivo`, `GastosPontuais`, `FechamentoMes`, `Extrato`.
- Frameworks possíveis: React ou Svelte; para algo pequeno, HTML + JavaScript puro também serve, como no protótipo.

## 8. Testes

Prioridade para a função do plano, onde um erro silencioso faz guardar o valor errado por meses.

- Mês normal: soma dos aportes nunca passa do disponível.
- Falta de dinheiro: corta primeiro a menor prioridade.
- Meta com prazo e meta sem prazo (porcentagem).
- Meta sem teto.
- Objetivo já concluído (falta = 0) não recebe aporte.
- Arredondamento em centavos.
- Gasto pontual do mês vs. da caixinha.
- Fechamento duas vezes (deve falhar) e fechamento simultâneo.
- Reabrir mês e desfazer gasto: saldos voltam ao valor anterior.
- Autorização: usuário de outro casal não acessa nada.

## 9. Backup e portabilidade

- Exportar tudo em JSON (receitas, fixos, objetivos, extrato) e importar em outra instalação.
- Sugestão de rotina: exportar um backup todo mês, junto com “Confirmar aportes”.

## 10. Roadmap

1. Esquema SQL e função `calcularPlano()` com testes.
2. Fechar e reabrir mês, com teste de concorrência.
3. Autenticação e convite.
4. CRUD (receitas, fixos, objetivos), gastos pontuais e extrato.
5. Front-end completo ligado à API.
6. Exportar e importar dados, backups automáticos.
7. Hospedagem com domínio próprio e HTTPS.

## 11. Estado atual (protótipo)

- Página única em HTML e JavaScript, com cálculo no navegador e dados salvos como um único bloco.
- Já tem: objetivos com prazo ou porcentagem, plano mensal com redistribuição, gastos pontuais, extrato, fechamento do mês, histórico e cores verde e vermelho.
- Limitações a resolver no produto final: saldo guardado editável à mão (deve ser derivado do extrato), gravação por último vence (sem controle de concorrência), sem login próprio e sem exportação de dados.
