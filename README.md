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

## Deploy no Railway

O deploy é feito automaticamente a cada push para `main` (serviço conectado ao GitHub).

1. No Railway: **New Project → Deploy from GitHub repo → `amoras200/findefense`**.
2. **+ New → Database → PostgreSQL** no mesmo projeto.
3. No serviço da app, em **Variables**:
   - `DATABASE_URL=${{Postgres.DATABASE_URL}}` (ou `DATABASE_PRIVATE_URL`, se disponível)
   - `APP_URL=https://<seu-servico>.railway.app`
   - `NODE_ENV=production`, `NEXT_TELEMETRY_DISABLED=1`
4. Em **Settings → Deploy**:
   - **Pre-deploy command:** `npx prisma migrate deploy`
   - **Start command:** `npx next start --port $PORT`
   - **Healthcheck:** HTTP em `/api/health`
5. Em **Settings → Networking → Generate Domain**, copie a URL e use-a em `APP_URL` (isso dispara um redeploy).
6. Crie o primeiro usuário com senha própria (não use o seed demo em produção):

   ```bash
   railway login
   railway link
   railway variable set OWNER_EMAIL=voce@exemplo.com OWNER_NAME=SeuNome OWNER_PASSWORD='senha-longa' --service findefense
   railway run npm run bootstrap
   railway variable delete OWNER_EMAIL OWNER_NAME OWNER_PASSWORD --service findefense
   ```

> O bootstrap é idempotente e cria a casa, o OWNER e o cenário inicial (receitas, gastos fixos e 7 objetivos). Não rode `npm run prisma:seed` em produção.

## Como adicionar a outra pessoa do casal

1. Entre como **OWNER** (conta demo) e clique em **Convidar** no topo.
2. Copie o link gerado (ele também é exibido na tela) e envie para a outra pessoa.
   - O link é de **uso único** e expira em **7 dias**.
   - Se precisar, gere outro convite; o anterior deixa de ser necessário.
   - Em produção, defina `APP_URL=https://seu-dominio` para o link já vir com o domínio correto.
3. A outra pessoa abre o link, preenche nome/e-mail/senha (mín. 8 caracteres) e entra automaticamente na mesma casa.

Não existe cadastro público: só é possível criar conta via convite. Login tem rate limit por IP.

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
- **API**: login/logout/aceitar convite, convites (`GET/POST /api/invites`, só OWNER), `GET/PATCH /api/months/:ym` (plano calculado no servidor), CRUD receitas/gastos/objetivos, gastos pontuais, fechar/reabrir mês (transação + lock + idempotente), extrato, `GET /api/export` e `POST /api/import`.
- **UI**: tela única rolável (mobile-first), resumo, mês, receitas/gastos, objetivos (progresso/abaixo-do-ideal/atrasado), gastos pontuais, confirmar aportes, extrato, convite e backup. Valores em BRL, tema claro/escuro.
- **Segurança**: sessão em cookie HttpOnly/Secure (em produção)/SameSite=Lax, senha scrypt, autorização por `household_id` em toda consulta, rate limit em login e aceite de convite, meses fechados protegidos contra edição na API.

## Decisões adotadas (adaptações ao rascunho)

- Gasto de caixinha > saldo guardado: **recusado** (validação no servidor). Saldo = `opening_balance + aportes - gastos_da_caixinha` (derivado do extrato).
- Prazo em `months` + `start_ym`; meta atrasada quando prazo esgotou e falta > 0 (ideal vira quitar o restante).
- Arredondamento: `floor` por objetivo (centavos), resto fica na sobra livre (determinístico).
- Receita do mês = `actualIncomeCents ?? soma(receitas ativas)`.
- Reabrir mês remove apenas lançamentos do fechamento (`closeRunId`), preservando gastos manuais.
- Concorrência: `version` em objetivos (409 em conflito). Cadastro fechado (sem rota pública de registro).

## Comandos úteis

```bash
npm test                 # testes do cálculo (Vitest)
npx tsc --noEmit         # checagem de tipos
npm run build            # build de produção
npm run start            # servir build (após npm run build)
npm run bootstrap        # criar OWNER + cenário inicial (usa OWNER_EMAIL/OWNER_NAME/OWNER_PASSWORD)
npx prisma studio        # explorar o banco
npx prisma migrate dev --name descricao   # criar nova migration (local)
npx prisma migrate deploy                 # aplicar migrations (produção/Railway)
```

## Produção

- O Railway fornece HTTPS automático no domínio `.railway.app` e em domínios próprios.
- Se hospedar em outro lugar, sirva sempre em **HTTPS**, defina `DATABASE_URL` e `APP_URL`, e use `npm run build && npm run start`.
- Não versionar `.env` (já está no `.gitignore`).
- O rate limit é em memória por instância: mantenha **1 réplica** ou use um store compartilhado (Redis) se escalar.
- Ative backups/PITR do Postgres no Railway e teste a restauração periodicamente.
