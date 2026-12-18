# Minhas Finanças

Planejador financeiro por objetivos (caixinhas) para um casal. Stack: Next.js (App Router) + TypeScript + Prisma + Postgres.

## Como rodar (local)

Requisitos: Node 18+, npm e Docker com `docker compose`.

```bash
# 1) Banco (Postgres na porta 5433)
docker compose up -d

# 2) Ambiente
cp .env.example .env
# .env.example já aponta para localhost:5433

# 3) Instalar, gerar client, aplicar migrations e carregar o demo
npm install
npx prisma generate
npx prisma migrate deploy
npm run prisma:seed        # equivalente: npx prisma db seed

# 4) Aplicação
npm run dev
```

Acesse http://localhost:3000 e entre com:

```
demo@minhasfinancas.local / demo1234
```

> O seed é idempotente: se o e-mail demo já existir, ele não recria os dados.
> Para recomeçar do zero: `docker compose down -v` (apaga o volume), depois rode os passos 3 e 4 novamente.

## Deploy no Render

O arquivo `render.yaml` define o serviço web e o Postgres. O deploy é automático a cada push em `main`.

1. No Render: **New → Blueprint → Connect** no repo `amoras200/findefense`.
2. Confirme o branch `main` e o arquivo `render.yaml`, depois clique em **Deploy Blueprint**.
3. Quando solicitado, informe:
   - `OWNER_EMAIL`: e-mail da conta principal.
   - `OWNER_PASSWORD`: senha da conta principal (mín. 8 caracteres).
   - `OWNER_NAME`: já vem como `Você`; pode ser alterado depois.
4. O Render cria `findefense` (web) e `findefense-db` (Postgres) e, no start, aplica as migrations e roda o bootstrap (idempotente).
5. Acesse `https://findefense.onrender.com` (ou a URL final exibida no serviço) e entre com as credenciais do passo 3.

> O bootstrap é idempotente e cria a casa, o OWNER e o cenário inicial (receitas, gastos fixos e 7 objetivos). Não rode `npm run prisma:seed` em produção.

### Via CLI (opcional)

```bash
render login
render workspace set "My Workspace"
render blueprints validate render.yaml
render ea blueprints create
render ea blueprints approve <BLUEPRINT_ID>
```

Se o Blueprint pedir segredos, preencha `~/.render/state/manual-env-vars/<BLUEPRINT_ID>.json` antes de aprovar e apague o arquivo depois.

> No plano free, o serviço web dorme após inatividade (a primeira requisição pode demorar) e o Postgres tem 1 GB. Para uso contínuo, faça upgrade e configure backups. Comandos úteis: `render services`, `render deploys list`, `render psql <DATABASE_ID>`.

## Como adicionar a outra pessoa do casal

1. Entre como **OWNER** (conta principal) e clique em **Convidar** no topo.
2. Copie o link gerado (ele também é exibido na tela) e envie para a outra pessoa.
   - O link é de **uso único** e expira em **7 dias**.
   - Se precisar, gere outro convite; o anterior deixa de ser necessário.
   - O link usa `APP_URL` se definido; caso contrário, usa o host/protocolo da requisição (funciona com o domínio `.onrender.com`).
3. A outra pessoa abre o link, preenche nome/e-mail/senha (mín. 8 caracteres) e entra automaticamente na mesma casa.

Não existe cadastro público: só é possível criar conta via convite. Login tem rate limit por IP.

## VR (vale-refeição)

- O VR tem um card próprio, separado das receitas, dos gastos fixos e do cálculo de objetivos.
- Valores iniciais: crédito de R$ 1.188; Alimentação R$ 660; Lazer R$ 128; Mercado R$ 400.
- Crédito e valores planejados são editáveis no card (`GET/PATCH /api/vr`) e o planejado pode ser diferente do crédito.
- O gasto VR é lançado no mês, aparece no extrato e desconta apenas o VR; ele não entra em "Disponível para objetivos".
- O saldo é **por mês**: o que sobrou não soma no mês seguinte. "Receita real recebida" passa a representar o salário sem VR.

## Backup e restauração

- **Baixar backup** (card "Backup" no fim da tela): gera um JSON com todos os dados da casa (receitas, gastos, objetivos, meses, gastos pontuais, extrato, convites e vínculos de membros). Senhas e hashes de token **não** são exportados.
- **Importar backup**: substitui **todos** os dados financeiros da casa atual pelo conteúdo do arquivo. Os convites importados ganham tokens novos (os links antigos não voltam a valer) e membros cujos e-mails não existem no banco são ignorados — a lista de e-mails ignorados é retornada pela API.

Para um restore completo (incluindo usuários e senhas), use o backup do próprio Postgres:

```bash
pg_dump "$DATABASE_URL" > backup.sql
psql "$DATABASE_URL" < backup.sql
```

Em produção, agende esse dump diariamente e teste a restauração periodicamente.

## O que está implementado (MVP)

- **Cálculo do plano** (`src/domain/plan.ts`): função pura, centavos inteiros, com testes (`npm test`). Reproduz o cenário da spec (disp. R$2.000, ~R$1.500 alocado, ~R$500 sobra).
- **Modelo** (Prisma/Postgres): users/households/members, receitas/gastos fixos, objetivos, meses, gastos pontuais, ledger (extrato) imutável, convites e sessões.
- **API**: login/logout/aceitar convite, convites (`GET/POST /api/invites`, só OWNER), `GET/PATCH /api/months/:ym` (plano calculado no servidor), CRUD receitas/gastos/objetivos, `GET/PATCH /api/vr`, gastos pontuais (inclusive VR), fechar/reabrir mês (transação + lock + idempotente), extrato, `GET /api/export` e `POST /api/import`.
- **UI**: tela única rolável (mobile-first), resumo, mês, receitas/gastos, card VR com crédito/planejado/gasto/saldo, objetivos (progresso/abaixo-do-ideal/atrasado), gastos pontuais, confirmar aportes, extrato, convite e backup. Valores em BRL, tema claro/escuro.
- **Segurança**: sessão em cookie HttpOnly/Secure (em produção)/SameSite=Lax, senha scrypt, autorização por `household_id` em toda consulta, rate limit em login e aceite de convite, meses fechados protegidos contra edição na API.

## Decisões adotadas (adaptações ao rascunho)

- Gasto de caixinha > saldo guardado: **recusado** (validação no servidor). Saldo = `opening_balance + aportes - gastos_da_caixinha` (derivado do extrato).
- Prazo em `months` + `start_ym`; meta atrasada quando prazo esgotou e falta > 0 (ideal vira quitar o restante).
- Arredondamento: `floor` por objetivo (centavos), resto fica na sobra livre (determinístico).
- Receita do mês = `actualIncomeCents ?? soma(receitas ativas)`.
- Reabrir mês remove apenas lançamentos do fechamento (`closeRunId`), preservando gastos manuais.
- Concorrência: `version` em objetivos (409 em conflito). Cadastro fechado (sem rota pública de registro).
- VR: separado do plano, não cumulativo; saldo do mês = crédito − gastos VR por categoria; gasto VR não desconta caixinha.

## Comandos úteis

```bash
npm test                 # testes do cálculo (Vitest)
npx tsc --noEmit         # checagem de tipos
npm run build            # build de produção
npm run start            # servir build (após npm run build)
npm run bootstrap        # criar OWNER + cenário inicial (usa OWNER_EMAIL/OWNER_NAME/OWNER_PASSWORD)
npx prisma studio        # explorar o banco
npx prisma migrate dev --name descricao   # criar nova migration (local)
npx prisma migrate deploy                 # aplicar migrations (produção/Render)
render blueprints validate render.yaml    # validar o Blueprint (requer CLI do Render)
```

## Produção

- O Render fornece HTTPS automático no domínio `.onrender.com` e em domínios próprios.
- Se hospedar em outro lugar, sirva sempre em **HTTPS**, defina `DATABASE_URL` e, se quiser fixar o domínio dos convites, `APP_URL`; use `npm run build && npm run start`.
- Não versionar `.env` (já está no `.gitignore`).
- O rate limit é em memória por instância: o Blueprint usa **1 réplica**; se escalar, use um store compartilhado (Redis).
- O Postgres free não é adequado para produção: faça upgrade, ative backups/PITR e teste a restauração periodicamente.
