# CLAUDE.md — Sync

> Fonte única de verdade para qualquer agente de IA trabalhando neste projeto.
> Atualizado: 2026-11-11.

---

## 1. Visão Geral

**Sync** é uma plataforma de gestão e automação para a **Global Company**
(razão social GLOBAL SERVICES COMPANY LTDA, CNPJ 26.137.996/0001-75, Santa
Maria da Vitória/BA), consultoria que atende municípios brasileiros em toda a
área da educação. O FUNDEB é o serviço mais desenvolvido no sistema, não o
único — a identidade da empresa vive em `core/domain/empresa.ts`, com espelho
em `kit_padrao_pdf/empresa.py` para os geradores ReportLab.

### O que faz
1. Gera levantamentos financeiros automáticos de municípios (dados IBGE, FNDE, INEP, TSE, SICONFI, QEdu, IDEB)
2. Produz relatórios técnicos/comerciais para prospecção B2G
3. Automatiza geração de kits documentais de inexigibilidade (Lei 14.133/21)
4. Gerencia pipeline de cidades, contratos, colaboradores e comissões

### Para quem
| Persona | Descrição |
|---------|-----------|
| **Consultor de campo** | Usa o app em tablets/notebooks durante reuniões com gestores municipais |
| **Gestor municipal** | Recebe relatórios e propostas gerados pelo sistema |
| **Admin do grupo** | Visão completa de módulos, pessoas e operação |
| **Coordenador de módulo** | Opera dentro de módulo específico (FUNDEB, Consultoria) |

### Stack tecnológico

**Aplicação — Next.js, interface e API no mesmo projeto:**
- Next.js 16 (App Router) + TypeScript — `output: "standalone"`
- React 19 — a interface fica em `app/(auth)/` e `app/(sync)/`
- Firebase Auth + Firestore + Storage — autenticação e dados
- Python 3 + ReportLab/Pillow para geração de PDFs FUNDEB
- Playwright/Chromium para os relatórios em HTML → PDF
- Zod 4 para validação de schemas

**Havia um app Flutter; não há mais.** Ele foi a interface do produto até a
migração para o React e **foi removido do repositório**. Se precisar consultar
como uma tela antiga funcionava, o código está no histórico do git (a remoção é
o último commit que menciona `sync_flutter/`). Não recriar.

**Prisma/PostgreSQL foram removidos.** O Firestore é a única persistência.
Não há `prisma/schema.prisma`, nem `@prisma/client`, nem `prisma generate` no
build; `DATABASE_URL`/`DIRECT_URL` não são mais lidas por nada. As rotas de API
que liam o Postgres eram todas código morto — nenhuma tela as chamava, porque a
interface já lê o Firestore direto — e foram apagadas junto com os
`core/lib/*-data-access.ts`. O schema antigo está no histórico do git, caso
alguém precise consultar o formato dos dados legados.

**Infraestrutura:**
- Google Cloud Run (us-central1) — 2 vCPU, 2GB RAM, timeout 900s
- Google Cloud Build — **deploy contínuo: push na `main` → produção** (seção 7)
- Docker multi-stage (node:22-slim + Python)

---

## 2. Estrutura do Projeto

```
Sync/
├── app/                          # Next.js App Router — interface + API
│   ├── layout.tsx                # Root layout (Inter + JetBrains Mono, AppProviders)
│   ├── globals.css               # Base tipográfica mínima
│   ├── (auth)/                   # Login — /entrar
│   ├── (sync)/                   # A aplicação: painel, cidades,
│   │                             #   pessoas, modulos, documentos, caixa,
│   │                             #   pipeline, ajustes (ver seção 4)
│   ├── [[...path]]/              # Catch-all → /entrar
│   └── api/                      # API Routes (BFF) — ver seção 3
│
├── core/                         # Código compartilhado (server-side)
│   ├── domain/                   # Modelos de domínio (Zod schemas + interfaces)
│   │   ├── module.ts             # moduleCatalog
│   │   └── rbac.ts               # GroupRole
│   ├── lib/                      # Utilitários server-side (ver seção 3.3)
│   │                             #   tipos do Firestore: city-types.ts,
│   │                             #   company-types.ts, people-types.ts
│   └── providers/app-providers.tsx
│
├── modules/                      # Lógica de negócio consumida pelas rotas
│   ├── levantamento-fundeb/      # types + utils (cálculos, ptbr, relatório)
│   ├── contrato-fundeb/          # services (agent, docx, collectors) + types
│   ├── contratos/                # Proposta por dispensa — docx-js, sem template (seção 5)
│   └── propostas/                # types + utils de cálculo
│
├── scripts/                      # Ferramentas — ver seção 8
│   ├── deploy/                   # Cloud Run (Linux e Windows)
│   ├── firebase/                 # set-claims.mjs (custom claims)
│   ├── dados/                    # Pipelines INEP / IDEB / TSE
│   └── pdf/                      # Comparação e análise de PDFs, templates DOCX
├── data/                         # JSONs derivados (IDEB, INEP, TSE) + fnde/*.csv
│                                 #   Os pesados são lidos em execução por
│                                 #   `lerJsonDeDados()`; os leves ainda entram
│                                 #   por `import`. Fontes brutas em Sync-Arquivos/.
├── kit_padrao_pdf/   # Módulo Python de geração de PDFs FUNDEB
├── docs/                         # Specs, roadmaps e análises (kebab-case)
│   ├── specs/                    # Specs de produto
│   ├── roadmaps/                 # Roadmaps de automação
│   ├── analises-fundeb/          # Auditorias e validações de modelo FUNDEB
│   └── superpowers/specs/        # Design docs de refatorações
│
├── functions/                    # Cloud Functions (comissões, lucro)
├── firestore.rules               # Regras do Firestore + firestore.indexes.json
├── CLAUDE.md                     # ← ESTE ARQUIVO
├── README.md                     # Setup rápido
├── Dockerfile                    # Multi-stage build
├── cloudbuild.yaml               # Pipeline de deploy contínuo (seção 7)
├── cloudrun.env.yaml.example     # Template de variáveis
└── package.json                  # Dependências e scripts npm
```

### O que NÃO fica no repositório

Vale a regra: fica no git só o que o Next importa ou executa, ou o que o build
precisa. Documentos de negócio, saídas geradas e
fontes brutas vivem em `../Sync-Arquivos/`, pasta irmã fora do git.

```
Sync-Arquivos/
├── assets-contratos/     Anexos_DOCX, Anexos_TXT, Habilitacao (fallback Habilitacao_PRIME)  → CONTRATOS_ASSETS_DIR
├── dados-brutos/         XLSX do INEP, sinopses, payloads            → DADOS_BRUTOS_DIR
├── kits-entregues/       kits de inexigibilidade por município
├── relatorios-gerados/   saída dos geradores de PDF
├── modelos-processo/     modelos .doc de processo administrativo
├── documentos-empresa/   contratos sociais, alterações, propostas
├── habilitacao/          certidões avulsas
├── apresentacoes/        PDFs de apresentação
├── ferramentas/          toolkit Python de slides, geradores .dart ad-hoc, scripts arquivados
├── fontes-fundeb/        portarias de complementação FUNDEB
└── inbox/                material ainda sem classificação
```

Duas variáveis de ambiente ligam o código a essa pasta, ambas com fallback para
o caminho antigo (`./contratos` e `./data`) — ver `.env.example` e
`core/lib/assets-paths.ts`. Ao adicionar um PDF, ZIP ou DOCX ao projeto,
o destino é `Sync-Arquivos/`, não o repositório.

Contexto completo da separação:
`docs/superpowers/specs/2026-07-22-reorganizacao-estrutura-design.md`

---

## 3. Backend (Next.js)

### 3.1 API Routes — Mapa completo

Todas as rotas estão em `app/api/`. Autenticação obrigatória via `getSessionUser()`.

**Autenticação:** não há rotas de login no Next. O Firebase Auth cuida disso no
cliente; as rotas apenas verificam o ID token. Ver seção 3.2.

**Organizacional:** não há rota. Colaboradores, auditoria e configurações do
workspace são lidos e escritos direto no Firestore pela interface
(`collaborators`, `audit`, `workspace_settings`), com as regras em
`firestore.rules`. As rotas equivalentes existiam sobre o Postgres, nunca
tiveram consumidor e foram removidas.

> **A Global é a única empresa, e isso é decisão de produto — daí o nome.**
> Em 2026-08-13 saíram a tela `/empresas`, as coleções `companies` e
> `employees`, os `core/lib/compan*` e a rota `/api/companies/upload-logo`
> (última consumidora do Storage do Supabase, e sem consumidor próprio).
>
> O que motivou não foi enxugar tela: eram **duas identidades de empresa
> concorrentes**. `core/domain/empresa.ts` tem a Global fixa no código e é a que
> contrato, proposta e kit leem; a coleção `companies` alimentava só a própria
> tela. Editar o CNPJ lá dava a impressão de mudar os documentos, e não mudava
> nada — o tipo de armadilha que só se descobre com a peça na mão do cliente.
>
> Funcionário e colaborador são a mesma coisa aqui, e todos são da Global:
> quem responde por eles é `collaborators`, com `collaboratorType` separando
> equipe interna de consultor parceiro. A pessoa é parceira; a empresa, não.

**Municípios:**
| Rota | Método | Descrição |
|------|--------|-----------|
| `/api/municipios/buscar` | GET | Busca de municípios por nome |
| `/api/municipios/carteira` | GET | Carteira de municípios |
| `/api/municipios/recentes` | GET | Municípios acessados recentemente |
| `/api/municipio/completo` | GET | Levantamento completo de município |

> A carteira de cidades do pipeline vive na coleção `cities` do Firestore
> (`core/lib/cities-firestore.ts`), não numa rota de API.

**Módulos de negócio:**
| Rota | Método | Descrição |
|------|--------|-----------|
| `/api/modulos/levantamento-fundeb/[codigoIbge]` | GET | Dados FUNDEB por código IBGE |
| `/api/modulos/levantamento-fundeb/autonomo` | GET | Levantamento autônomo |
| `/api/modulos/levantamento-fundeb/censo-inep` | GET | Dados do Censo INEP |
| `/api/modulos/levantamento-fundeb/pdf` | POST | Geração de PDF (Python/ReportLab) |
| `/api/modulos/levantamento-fundeb/raio-x` | POST | Raio-X municipal em PDF (42 páginas) |
| `/api/modulos/levantamento-fundeb/dever-de-casa` | GET/POST | Dever de Casa — veredito interno item a item, com nota de 0 a 10 (GET é a prévia) |
| `/api/modulos/levantamento-fundeb/oficio-documentos` | POST | Ofício à prefeitura + questionário (4 páginas) |
| `/api/modulos/levantamento-fundeb/plano-evolucao` | POST | Plano de evolução FUNDEB (2 páginas) — receita projetada do próximo ano, frente a frente (`preview` devolve o modelo) |
| `/api/modulos/dossies/escolas` | GET/POST | Dossiê das Escolas — um bloco por unidade da rede |
| `/api/modulos/dossies/conformidade` | GET/POST | Dossiê da Conformidade — CAUC, SIOPE, DCA, VAAR, piso |
| `/api/modulos/dossies/matricula` | GET/POST | Dossiê da Matrícula Ponderada — segmento a segmento |
| `/api/modulos/dossies/dinheiro` | GET/POST | Dossiê do Dinheiro Federal — obras, emendas, convênios, sanções |
| `/api/modulos/dossies/aprendizagem` | GET/POST | Dossiê da Aprendizagem — distribuição do Saeb, IDEB, alfabetização, fluxo |
| `/api/modulos/dossies/demanda` | GET/POST | Dossiê da Demanda — coortes do Registro Civil, cobertura por faixa, creche |
| `/api/modulos/dossies/equidade` | GET/POST | Dossiê da Equidade — cor/raça em série, corrente de três elos, territórios |
| `/api/modulos/dossies/comparativo` | GET/POST | Dossiê Comparativo — cada indicador contra a coorte de porte semelhante |
| `/api/modulos/dossies/mao-de-obra` | GET/POST | Dossiê da Mão de Obra — levantamento para a terceirização de mão de obra (seção 5). O `GET` não varre o PNCP |
| `/api/modulos/contrato-fundeb` | POST | Monta contrato a partir do levantamento |
| `/api/modulos/slides` | GET | Templates de apresentação |
| `/api/modulos/slides/gerar` | POST | Gera o deck em PDF |
| `/api/contratos-fundeb/agent` | POST | Agent de coleta de dados do contrato |
| `/api/contratos-fundeb/generate-kit` | POST | Kit documental — **rota viva**: é a que a aba Gerar contrato de `/documentos` chama |
| `/api/modulos/contrato-fundeb/gerar-kit` | POST | Kit documental parcial |
| `/api/modulos/contrato-fundeb/gerar-kit-completo` | POST | Kit completo (14 anexos; a proposta sai à parte — seção 5) |
| `/api/modulos/contrato-fundeb/gerar-proposta` | POST | Proposta comercial (inexigibilidade) |
| `/api/modulos/prospeccao-vaat` | GET | Municípios habilitados acima do VAAT-MIN e o tempo até entrar na faixa (exige Pipeline) |
| `/api/modulos/contratos/proposta-dispensa` | POST | Proposta Comercial por dispensa (Art. 75) — DOCX gerado por código, sem template (seção 5) |

> **As rotas `dossies/*` são de outra família.** Nos demais PDFs a contagem de
> folhas é contrato (`PAGINAS_ESPERADAS`) e o conteúdo é cortado por
> `overflow:hidden` — `pdf-corte.ts` existe para isso. Nos dossiês o volume é
> função do município, a paginação é por fluxo (`section.flow`,
> `break-inside:avoid`, cabeçalho por `@page`) e o contrato é de **completude**:
> o gerador confere que o número de blocos impressos bate com o número de linhas
> da fonte. `pdf-corte.ts` não roda neles. O `GET` de cada rota é a prévia que a
> tela usa para anunciar o tamanho antes de disparar a geração.
> Especificações em `docs/specs/relatorios-extensos/`.

**Outros:**
| Rota | Método | Descrição |
|------|--------|-----------|
| `/api/acessos` | GET/POST | Usuárias do grupo e concessão de acesso (seção 11) |
| `/api/acessos/[uid]` | PATCH/POST | Papel e permissões; link de definição de senha |
| `/api/health` | GET | Health check (status, timestamp, uptime) |
| `/api/modules` | GET | Catálogo de módulos disponíveis |
| `/api/propostas/prefill` | GET | Pre-fill de propostas com dados públicos |
| `/api/propostas/validate-public-data` | POST | Valida dados públicos da proposta |
| `/api/reference/brazil-minimum-wage` | GET | Salário mínimo vigente |

### 3.2 Sistema de autenticação

Firebase Auth (projeto `globalconsultorias`). O cliente React autentica pelo Web
SDK (`signInWithEmailAndPassword`) e envia o ID token em `Authorization: Bearer`
a cada requisição. `getSessionUser()` em `core/lib/auth.ts` verifica o token com o
Admin SDK (`firebase-admin`) e lê `groupId` e `groupRole` das custom claims —
sem consultar banco. Devolve `null` em qualquer falha; as rotas tratam como 401.

Para conceder acesso a um usuário:

    npm run firebase:claims -- <email> <groupId> <groupRole>

As claims valem a partir do próximo token: o usuário refaz login. A service
account fica em `FIREBASE_SERVICE_ACCOUNT` (`.env.local`), nunca versionada.

> Contexto da transição: `docs/superpowers/specs/2026-07-22-migracao-firebase-design.md`.
> Auth e **dados** já estão no Firebase; o Postgres saiu do código.

### Entrar com Google

O provedor `google.com` está habilitado no projeto e o botão vive em `/entrar`,
ao lado do formulário de senha. Quatro coisas que não são óbvias:

1. **Autenticar não é autorizar.** Entrar com Google prova que a pessoa é dona
   daquele e-mail, e nada mais. Quem decide se ela usa o Sync continua sendo a
   claim `groupId`, concedida em Pessoas › Acesso ao sistema. Sem essa
   separação, qualquer conta Google do mundo viraria usuária.
2. **A ordem não importa.** O projeto está com uma conta por e-mail
   (`allowDuplicateEmails` desligado) e o Google verifica a posse do endereço,
   então o Firebase liga o provedor à conta que já existir com aquele e-mail,
   mantendo o `uid` e as claims. Liberar antes e entrar depois, ou o contrário,
   dá no mesmo — `/api/acessos` procura por e-mail antes de criar.
3. **Não há botão de "habilitar Google" por pessoa**, e a ficha diz isso. O
   provedor é do projeto; o que liga a conta Google ao acesso é o e-mail ser o
   mesmo. Entrar com a conta pessoal em vez da institucional produz um e-mail
   diferente, sem claim, e um "sem acesso" que parece defeito — daí o
   `prompt: "select_account"`, que força a escolha explícita.
4. **`UsuariaDeAcesso.metodos` mostra como cada pessoa entra.** Lista vazia é
   informação, não falha: a conta existe e ninguém entrou ainda. Sem essa
   distinção, a administradora gera um segundo link de senha achando que o
   primeiro falhou.

> **Domínio não autorizado = login que falha só em produção.** A lista de
> domínios autorizados do Firebase Auth precisa conter **`127.0.0.1`** (a origem
> do app desktop, que serve na 51737) e o host do Cloud Run. `localhost` não
> cobre `127.0.0.1`: são hostnames diferentes para o Firebase.

No app desktop o `signInWithPopup` exigiu abrir uma exceção em
`desktop/main.js`: toda janela nova vai para o navegador do sistema, e o popup
do Firebase conversa com a janela-mãe por `postMessage` — mandado para fora, o
login acontece e o app fica esperando para sempre. `desktop/login-google.js`
decide o que pode abrir dentro, por **host exato e só HTTPS**; comparar por
`includes` deixaria `accounts.google.com.exemplo-malicioso.com` abrir uma tela
de senha do Google dentro do app.

**A sessão persiste por padrão.** `browserLocalPersistence` é o padrão do
`signIn` em `core/providers/auth-provider.tsx`: quem entrou uma vez não digita a
senha de novo, nem ao fechar a aba, nem ao reabrir o app desktop.
`browserSessionPersistence` — que morre com a aba — virou a exceção, escolhida
ao desmarcar "Manter sessão ativa neste dispositivo" na tela de login. Duas
consequências que andam junto com isso:

1. **Abrir sem rede deixou de ser hipotético.** A sessão volta a cada abertura,
   inclusive num notebook sem sinal dentro de uma prefeitura, e ali o
   `getIdTokenResult(true)` — que força ida à rede — rejeita. Por isso há queda
   para o token em cache, e por isso "não deu para saber" **não** desloga:
   deslogar apagaria a sessão gravada e cobraria a senha assim que a rede
   voltasse, que é o oposto do que a persistência promete.
2. **O e-mail da última entrada bem-sucedida fica em `localStorage`**
   (`core/lib/ultimo-email.ts`) e volta preenchido na tela de login, com o foco
   já na senha. Só o e-mail — senha não passa pelo sistema (seção 11).

### 3.3 core/lib/ — Arquivos e funções

| Arquivo | Descrição |
|---------|-----------|
| `dados-arquivo.ts` | `lerJsonDeDados()` — lê os JSON de `data/` em execução, **não** por `import` (ver abaixo) |
| `auth.ts` | `getSessionUser()` — verifica o ID token do Firebase |
| `auth-token.ts` | `bearerToken()`, `sessionUserFromClaims()` — parsing puro, testável |
| `firebase-admin.ts` | Cliente do Admin SDK (lê `FIREBASE_SERVICE_ACCOUNT`) |
| `assets-paths.ts` | Resolve `CONTRATOS_ASSETS_DIR` |
| `firebase-client.ts` | Web SDK do Firebase (`getFirebaseDb`, `getFirebaseAuth`) |
| `cities-firestore.ts` | CRUD da coleção `cities` (carteira e pipeline) |
| `city-initiatives-firestore.ts` | CRUD de `cities/{id}/iniciativas` — abre, encerra e cumpre a etapa do cronograma no mesmo lote (seção 14) |
| `tipos-iniciativa-firestore.ts` | Tipos de projeto que a equipe criou, por grupo (seção 14) |
| `collaborators-firestore.ts` | CRUD da coleção `collaborators` |
| `contratos-firestore.ts` | CRUD da coleção `contratos` (seção 5) |
| `city-types.ts`, `company-types.ts`, `people-types.ts` | Tipos e conversores dos documentos do Firestore |
| `govia-compat.ts` (48KB) | Camada de compatibilidade com sistema legado GovIA |
| `fundeb-fnde.ts` (12KB) | Integração com dados FNDE (repasses FUNDEB) |
| `fundeb-estimate.ts` (10KB) | Cálculos de estimativa FUNDEB |
| `fundeb-comparative.ts` (19KB) | Análise comparativa entre municípios |
| `fnde-public.ts` (20KB) | Dados públicos do FNDE |
| `fnde-obras.ts` (17KB) | Obras FNDE |
| `ibge-cidade-indicators.ts` | Indicadores de cidade via API IBGE |
| `ideb-municipal.ts` | Dados IDEB municipal |
| `inep-censo.ts` | Dados do Censo Escolar INEP |
| `qedu-api.ts` (10KB) | Cliente API QEdu |
| `qedu-indicators.ts` (14KB) | Indicadores QEdu |
| `siconfi-fiscal.ts` (14KB) | Dados fiscais SICONFI (Tesouro Nacional) |
| `tse-prefeitos.ts` | Dados de prefeitos eleitos (TSE) |
| `python-runtime.ts` | Executor de scripts Python (ReportLab) |
| `structured-log.ts` | `registrarErro/registrarAlerta/registrarInfo` — log JSON que o Cloud Error Reporting agrupa (seção 7.2) |
| `pncp-folha.ts` | Varredura do PNCP por município (`varrerSegmentoNoPncp`, genérica por segmento) e classificação do objeto de folha |
| `pncp-mao-de-obra.ts` | Classificação do objeto de mão de obra com dedicação exclusiva e régua do CNAE do fornecedor — Dossiê da Mão de Obra |
| `distrito-federal.ts` | Brasília é ente único: traduz 5300108 para o código 53 do FNDE e do Siconfi (seção 5) |
| `relatorio-distrito-federal.ts` | Troca "município/rede municipal" por "Distrito Federal/rede distrital" no levantamento e no plano do DF |
| `folha-fiscal.ts`, `folha-mercado-trabalho.ts` | RGF Anexo 1 e DCA I-D (SICONFI); CEMPRE 9528, Censo 2022 e CAGED — Dossiê da Mão de Obra |

### 3.4 Persistência (Firestore)

Projeto `globalconsultorias`. Não há banco relacional: as coleções abaixo são a
fonte de verdade, e `firestore.rules` é o controle de acesso. A interface lê e
escreve pelo Web SDK; as Cloud Functions em `functions/` escrevem pelo Admin SDK.

| Coleção | Conteúdo |
|---------|----------|
| `collaborators` | Parceiros e articuladores |
| `collaboratorDocuments` | Documentos do colaborador |
| `cities` | Carteira e pipeline de municípios |
| `cities/{id}/profitSnapshots` | Receita/custo/lucro por competência |
| `cities/{id}/eventos` | Linha do tempo do município (seção 13) |
| `cities/{id}/iniciativas` | Projetos, capacitações, programas e serviços abertos na cidade (seção 14) |
| `tiposDeIniciativa` | Tipos de projeto criados pela equipe, por `groupId` (seção 14) |
| `cities/{id}/eventos/{id}/comentarios` | A conversa em cima de cada acontecimento |
| `cityDocuments`, `cityReports` | Kit documental e relatórios arquivados |
| `contratos` | Contratos por cidade — `minuta`/`assinado`/`encerrado`/`cancelado`, `delete` proibido. **Leitura restrita ao eixo administrativo** (seção 9) |
| `commissionRules`, `commissionAccruals`, `commissionPayouts` | Comissionamento. **Leitura restrita ao eixo administrativo**; escrita só por Cloud Function |
| `workspace_settings` | Configurações do workspace, por `groupId` |
| `audit` | Log de auditoria |

Os índices ficam em `firestore.indexes.json`. Para criar uma coleção nova, some
a regra correspondente em `firestore.rules` — sem regra, o acesso é negado.

> **Leitura deixou de ser aberta ao grupo em três coleções.** O resto da base
> segue a regra antiga (`allow read: if isSignedIn() && groupId == myGroupId()`),
> mas `contratos` e as três de comissão exigem `veAdministrativo()` também na
> **leitura** — antes qualquer pessoa do grupo as lia pelo SDK do navegador,
> sem passar por tela nenhuma. Ver seção 9.

---

## 4. Frontend (React / App Router)

### 4.1 Arquitetura

- React 19 + App Router. A interface e a API são o mesmo projeto Next.
- **Dois grupos de rota:** `app/(auth)/` (público) e `app/(sync)/` (autenticado).
- **Guarda de sessão:** `app/(sync)/layout.tsx` é client component; lê
  `useAuth()` e manda para `/entrar` quem não tem sessão. Enquanto carrega,
  mostra esqueleto do shell — nunca conteúdo.
- **Sessão no browser:** Firebase Web SDK, no IndexedDB. Server Components não
  a enxergam — por isso o catch-all manda para `/entrar`, não para `/painel`.
- **Shell:** `core/components/sync-shell/{header,sidebar}.tsx`, sidebar fixa em
  desktop e gaveta no mobile.
- **Componentes: Ant Design.** Não há biblioteca de componentes própria. O que
  o Ant resolve, o Ant resolve — `core/components/` guarda só o que é do
  domínio (visualizador de PDF, wizard, painel do CAGED).
- **Providers:** `core/providers/{app-providers,auth-provider}.tsx`.

### 4.2 Telas implementadas

| Rota | Arquivo | Descrição |
|------|---------|-----------|
| `/entrar` | `app/(auth)/entrar/page.tsx` | Login email/senha |
| `/painel` | `app/(sync)/painel/page.tsx` | Home com KPIs |
| `/cidades` | `app/(sync)/cidades/page.tsx` | Carteira de municípios |
| `/cidades/[cityId]` | `app/(sync)/cidades/[cityId]/page.tsx` | Ficha da cidade — abre na linha do tempo (seção 13); abas **Projetos** (seção 14) e **Contrato** (esta só para o eixo administrativo — seção 9). A pasta de documentos saiu da barra de abas e vive no menu de três pontos (seção 15) |
| `/pipeline` | `app/(sync)/pipeline/page.tsx` | Pipeline comercial por estágio |
| `/pessoas` | `app/(sync)/pessoas/page.tsx` | Colaboradores cross-empresa |
| `/modulos` | `app/(sync)/modulos/page.tsx` | Catálogo de módulos |
| `/modulos/levantamento-fundeb` | `app/(sync)/modulos/levantamento-fundeb/page.tsx` | Os três relatórios (seção 5) |
| `/modulos/prospeccao-vaat` | `app/(sync)/modulos/prospeccao-vaat/page.tsx` | Prospecção pelo VAAT — perfil técnico/comercial, exige Pipeline (seção 5) |
| `/modulos/contratos` | `app/(sync)/modulos/contratos/page.tsx` | Porta do módulo Contrato: escolhe a cidade e leva à aba da ficha (seção 5) |
| `/documentos` | `app/(sync)/documentos/page.tsx` | Kit documental |
| `/caixa` | `app/(sync)/caixa/page.tsx` | Inbox / auditoria |
| `/ajustes` | `app/(sync)/ajustes/page.tsx` | Configurações do workspace + aba **Acessos** (seção 11), visível só para owner/admin |

### 4.3 Interface — Ant Design

**A interface roda sobre Ant Design 6.** Shadcn/ui, Tailwind e lucide-react
saíram do projeto inteiro em 2026-08-01, com as dependências desinstaladas.

- **Tema:** `core/design/tema-ant.ts` — parte do padrão do Ant e sobrescreve
  pouco (quase-preto da marca, as duas famílias tipográficas, raio de 8px,
  tabela com cabeçalho claro). Cada valor sobrescrito é aparência que volta a
  ser nossa para manter, e a razão de adotar o Ant foi parar de manter
  aparência. **Nunca escrever hexadecimal em componente**: use os tokens de
  `theme.useToken()`.
- **Regras de interface:** `.claude/skills/interface-ant/SKILL.md`. Ela carrega
  sozinha em qualquer pedido visual e é a fonte de verdade de qual componente
  usar para quê, dos cinco estados obrigatórios (incluindo *dado parcial*) e da
  separação entre os dois perfis de usuário.
- **Tabela é `ProTable`** (`@ant-design/pro-components`), padrão em
  `app/(sync)/cidades/page.tsx`.

> **Sobre a versão:** o Pro Components estável exige antd 5; a versão para a 6
> é beta (`3.1.14-6`). O projeto está na 6 por decisão do dono, ciente disso.
>
> `DESIGN.md` descreve a direção anterior ("Console Soft") e vale só como
> registro histórico. `DESIGNER.md`, na raiz, é o brief para redesenhar sobre o
> Ant.

---

## 5. Módulos de Negócio

### Módulos ativos

| Módulo | Key | Descrição |
|--------|-----|-----------|
| **Consultoria** | `consultoria` | Gestão de projetos, contratos e entregas |
| **Consultoria FUNDEB** | `fundeb` | Pipeline de municípios, projeção de faturamento |
| **Levantamento FUNDEB** | `levantamento-fundeb` | Diagnóstico automático por código IBGE |
| **Contrato FUNDEB** | `contrato-fundeb` | Kit de inexigibilidade: processo administrativo com 14 anexos + proposta à parte (Lei 14.133/21, Art. 74) |
| **Contrato** | — | Proposta por dispensa (Art. 75) + acompanhamento do contrato na ficha da cidade (abaixo) |
| **Propostas** | `propostas` | Propostas comerciais padronizadas |
| **Terceirização** | `terceirizacao` | Dossiê da Mão de Obra por município (abaixo); proposta e contrato ainda não existem |

### Levantamento FUNDEB — 17 páginas, e o que não entra nelas

| Onde | O quê |
|---|---|
| `core/lib/fundeb-levantamento-template.ts` | As 17 páginas. Contagem fixa: `LEVANTAMENTO_TOTAL_PAGINAS` |
| `core/lib/relatorio-snapshot.ts` | A coleta única que alimenta o Levantamento e o Raio-X |
| `core/lib/relatorio-inteligencia.ts` | A camada da coleta: execução do RREO, indicadores do VAAR, triagem de escolas |

**A peça é comercial, e isso já foi desfeito uma vez.** Em 2026-10-27 uma
revisão zerou o motor (`referenciaSemProjecao` no lugar da projeção, cenário de
matrículas com meta igual à base, ganho rebaixado a "hipótese") e trocou o
sumário, a receita, a projeção e o VAAR por quatro páginas de tabela, mais três
de URL e SHA-256 no fim. O documento passou a gastar mais linha desmentindo o
próprio número do que defendendo-o, e a ficha FUNDEB da cidade zerou junto,
porque lê o mesmo JSON. Foi revertido em 2026-11-11, por decisão do dono.

Três coisas para não quebrar:

1. **A camada da coleta preenche folha que sobrava, não abre página.** A
   execução do exercício entra na página da receita; a variação por componente,
   na da série; as escolas, na de qualidade; as vinculações do ano em curso, na
   fiscal. Página nova empurra a decisão e o prazo para mais longe de quem lê.
2. **Hash e URL de fonte ficam no arquivo de dados, não no PDF.** O caderno
   técnico leva uma linha com o identificador da coleta. Rastreabilidade é
   prova, e prova é anexo — três folhas dela no fim de uma peça de venda são a
   última coisa que o gestor lê.
3. **A janela de retificação sai com a data de verdade** (`janelaRetificacao`,
   sobre `calendario-educacional.ts`). O texto fixo "30 dias da publicação"
   dizia "até quando ainda dá" sobre uma janela fechada um mês antes. O
   calendário só conhece 2026: a cada exercício, atualizar `CENSO_2026` — fora
   dele o documento volta à regra geral, que é verdadeira e não informa nada.

**Três erros de dado que saíam impressos com cara de oficial**, achados em
2026-11-11 conferindo Senador Canedo/GO contra Tesouro, FNDE e IBGE. Nenhum
quebrava a emissão, e os três têm teste em `fundeb-vaat-minimo.test.ts`:

| O que saía | O certo | Causa |
|---|---|---|
| "VAAT-MIN R$ 10.511,38" | R$ 10.192,38, um só para o país | A coluna "VAAT com complementação" só é o mínimo para quem recebe; para os demais repete o VAAT do próprio ente. `vaatMinimoNacional()` |
| PIB per capita R$ 30.509 (2023) | R$ 35.307,32 | O caminho SIDRA dividia o PIB de 2023 pela população de 2026 — e só rodava quando a API principal do IBGE caía, então o erro era intermitente |
| Capa sem mapa e sem UF em GO, DF e parte de MT | — | Boa Esperança do Norte/MT não tem microrregião no IBGE; ler `m.microrregiao.mesorregiao` lançava dentro do `find` e derrubava todo município de código maior. Vale para **todos** os relatórios, não só este |

**O ganho da capa é soma de parcelas, cada uma com a sua conta**
(`core/lib/fundeb-ganho-composto.ts`, com teste). Já foi `receita ×
multiplicador` do perfil comercial: +R$ 136 milhões (+68%) em Senador Canedo,
que não recebe complementação nenhuma da União, e +R$ 1,99 bilhão em Fortaleza.
Não havia de onde o número sair, e a mesma peça dizia R$ 2,5 a 3,8 milhões no
cenário da página 14. Hoje a Parte I abre a conta:

| Parcela | Natureza | Regra |
|---|---|---|
| VAAR a recuperar | referência | mediana **por matrícula** dos habilitados do estado × matrículas da rede |
| Lacunas de declaração | apurado | `fundeb-ganho-apurado.ts` — fator legal sobre a matrícula declarada |
| Cenário de matrículas | cenário | um ano no ritmo padrão da Parte V, pelo mecanismo do fundo |

Senador Canedo ficou em +R$ 22,1 mi (11,0%), Serra do Ramalho em +R$ 7,9 mi
(9,0%), Fortaleza em +R$ 241,1 mi (10,7%) e Senhor do Bonfim em +R$ 4,6 mi
(2,1% — já recebe VAAR e já cresceu o que havia para crescer). Três coisas para
não quebrar:

1. **A referência do VAAR é por matrícula, não em reais.** A mediana em reais
   dos habilitados é o valor de um município de porte mediano — R$ 528 mil em
   Goiás, para uma rede de 25 mil alunos. Por matrícula a distribuição é
   estreita (o intervalo entre quartis fica a ±9% da mediana em GO, BA e CE).
2. **Quem já recebe VAAR não ganha parcela**, e reprovação do estado na
   condicionalidade IV também não: não se resolve no município.
   **E quem já está na lista do exercício seguinte também não** — desde
   2026-12-01. A habilitação sai em novembro (Portaria FNDE nº 1.068/2026,
   gravada em `data/fnde/vaar-habilitacao-2027.json`) e o valor só no fim de
   dezembro; nesse intervalo o relatório dizia "reprovado, R$ 11,34 mi em
   jogo" sobre Governador Valadares/MG, que já estava habilitado para 2027. A
   rede nessa situação (2.044 municípios) recebe a parcela com natureza
   `habilitado`: entra na receita projetada, com o nome da portaria, e não é
   ganho do trabalho. As 398 que recebem em 2026 e saíram da lista ganham o
   aviso de que a parcela não se repete. **A cada novembro, gravar a lista do
   ano seguinte** — sem ela o relatório volta a falar da aferição anterior.
   O valor por matrícula vem **diluído** (`diluicaoVaar`): o bolo é o mesmo e
   passa de 3.025 para 4.671 redes, fator 0,42 — Serra do Ramalho sai com
   ~R$ 2,0 mi, e não os R$ 4,8 mi da mediana de 2026. O fator não conta o
   crescimento do bolo com o fundo, então erra para baixo. Os dossiês e o
   Dever de Casa ainda leem só a aferição de 2026.
3. **O ganho de matrícula entra em redistribuição, VAAF e VAAT na proporção do
   que o município já recebe**, porque os três têm o mesmo denominador. A tabela
   por componente precisa fechar com o total — já saiu somando R$ 2,7 mi nas
   parcelas e R$ 136 mi no total.

**O cenário otimista é o Padrão Global: o ritmo de matrícula dos municípios
atendidos** (`core/lib/fundeb-padrao-global.ts`, com teste). Já foi o decil de
cima do país (o que uma em cada dez redes faz sozinha), e ficava baixo demais
para vender consultoria — não é o que a consultoria entrega. Os casos (Senhor do
Bonfim, Coribe, Sítio do Mato, Cocos e Serra do Ramalho, todos na Bahia)
cresceram a matrícula ponderada em mediana **+11,4% da rede ao ano**, contra
cerca de 1% da rede mediana do país; três deles ficaram entre os 1–2% do país no
melhor ano. São as mesmas três parcelas do potencial, com a matrícula nesse
ritmo: primeiro ciclo proporcional ao tempo até o Censo, os dois seguintes anos
cheios. Os cinco casos, inclusive Serra do Ramalho, que não cresceu matrícula na
janela, ficam no código e no teste — não no relatório.

> **O padrão usa matrícula, e não receita, de propósito.** A receita dos casos
> disparou de 2023 para 2026 (Senhor do Bonfim +287%), mas a maior parte veio da
> entrada no VAAT em 2024 — e **92% dos municípios da Bahia entraram no VAAT
> naquele ano**, porque o mínimo nacional subiu. Contra os pares da Bahia que
> também entraram, Senhor do Bonfim, Coribe e Sítio do Mato ficam no decil de
> cima; Cocos e Serra do Ramalho, abaixo da mediana. Um padrão de receita
> venderia como resultado o que aconteceu com o estado inteiro. **O deck do Case
> de Sucesso** compara a receita com o país inteiro e herda esse viés.
>
> As janelas de atuação em `CASOS_GLOBAL` são as do Case de Sucesso; os anos de
> Censo de cada uma **precisam ser confirmados** pela equipe. Caso novo entra na
> lista e o padrão se recalcula sozinho.
>
> **Caso em curso não tem `censoFim`** e conta todo Censo que chegar à base.
> Juvenília/MG (cliente desde 2026) está assim, com base no Censo de 2025, e
> só entra na mediana quando o Censo de 2026 chegar. Entre 2022 e 2025 a rede
> cresceu 1% ao ano: se seguir nesse ritmo, o padrão cai de 11,4% para cerca de
> 7,9%. Por isso `fundeb-padrao-global.test.ts` falha de propósito no dia em que
> o Censo de 2026 entrar — é a hora de olhar o número antes de ele ir para a
> capa de todo mundo.

**A capa e o sumário lideram pelo próximo ciclo do Padrão Global** — o que
entra com o próximo Censo —, com os três ciclos ao lado como **otimista**; o
cenário de um ciclo no ritmo nacional aparece na Parte I com o nome de
**conservador**. A manchete passou por três versões: o conservador (Serra do
Ramalho abria com R$ 6,76 mi, baixo demais para vender), os três ciclos (R$ 27,4
mi até 2030) e, por decisão do dono em 2026-11-12, o próximo ciclo (R$ 10,4 mi
em 2028): **a prefeitura contrata por um ano**, e o número que decide a
contratação é o do ano do contrato. O plano de evolução segue a mesma ordem —
próximo Censo em destaque, frente a frente, e os dois seguintes como otimista.

**O ano do contrato vai no ritmo de alta performance** (decisão do dono em
2026-11-30): o próximo Censo usa o **melhor ano do maior caso atendido** —
Senhor do Bonfim, +34% da rede em matrícula ponderada (`altaPerformance` em
`fundeb-padrao-global.ts`) —, e os dois seguintes seguem no ritmo mediano dos
casos. Em rede grande o percentual é o mais difícil de mover, então o melhor ano
da maior rede atendida vale para qualquer porte, e é um ano que um cliente fez,
conferível no Censo. Capa e sumário falam **só do ano do contrato**: receita
projetada, receita de hoje e quanto a mais entra. Os três ciclos e o
conservador ficam na Parte I. Serra do Ramalho foi de R$ 10,4 mi para R$ 19,4 mi
de trabalho no próximo ciclo; Senador Canedo passa a cruzar o VAAT-MIN já no
Censo de 2027. A regra entra pelo mesmo `padraoGlobal()` no levantamento e no
plano de evolução, então os dois seguem dizendo os mesmos números.

**A manchete é a receita projetada, não o ganho** (`fundeb-evolucao-do-fundo.ts`,
com teste): receita de hoje + evolução do fundo até o exercício + ganho do
trabalho. No ano seguinte a prefeitura compara a receita inteira, não a fatia do
trabalho. A evolução é a média do próprio município nos três últimos exercícios,
**sobre a redistribuição e não sobre o total** — o total carrega a entrada no
VAAT de 2024, e Serra do Ramalho projetaria 22,5% ao ano em vez de 7,3%. Ela
aparece como linha própria ("Evolução do fundo") na tabela da Parte I, com a
taxa e os anos: a conta fica aberta para quem conferir. Juvenília/MG, emitido em
12/11/2026: R$ 5,32 mi → R$ 6,58 mi em 2028 (+R$ 0,94 mi de evolução e +R$ 0,33 mi
de trabalho). Cliente da carteira (Senhor do Bonfim) tem a redistribuição
inflada pela própria matrícula que a Global fez crescer — ali a média conta o
trabalho duas vezes. O relatório
**não mostra os municípios atendidos um a um**: o quadro já existiu na Parte I e
saiu por decisão do dono — com Serra do Ramalho em −0,4% e Cocos em +12,9%,
tirava confiança, e no relatório da própria Serra do Ramalho era pior. O ritmo
continua citado, sem nomes.

**Em rede que já recebe VAAT, a lacuna de declaração vale o VAAT-MIN**
(`getGanhoApurado(..., { vaatMinimoNaFaixa })`): a União completa cada
matrícula-equivalente até o mínimo. Valorizada pelo fundo do estado, a lacuna da
creche de Serra do Ramalho saía por R$ 664,8 mil em vez de R$ 1,14 mi.

| Município | Conservador (a partir de 2028) | Padrão Global, 1º ciclo | Padrão Global, 3 ciclos (até 2030) |
|---|---|---|---|
| Senador Canedo/GO | R$ 20,1 mi (10%) | R$ 27,3 mi | R$ 80,7 mi (40%) — cruza o VAAT-MIN |
| Serra do Ramalho/BA | R$ 7,2 mi (8%) | R$ 10,4 mi | R$ 27,4 mi (31%) |
| Fortaleza/CE | R$ 205,9 mi (9%) | R$ 303,7 mi | R$ 822,7 mi (36%) |
| Senhor do Bonfim/BA | R$ 2,9 mi (1%) | R$ 8,3 mi | R$ 37,3 mi (17%) |

(Emitidos em 12/11/2026, com 53% de um ano até o Censo de 2027.) Para quem está
logo acima do VAAT-MIN, `equivalentesParaEntrarNoVaat()` diz quantas
matrículas-equivalentes faltam para cruzá-lo (2.658 em Senador Canedo): antes
desse ponto a matrícula vale o fundo estadual, depois vale o mínimo inteiro.

**O mês da emissão muda o ano em que a matrícula vira receita**
(`core/lib/calendario-fundeb.ts`, com teste). O Censo fotografa a rede na última
quarta-feira de maio, e matrícula aberta depois dela só conta no ano seguinte.
`janelaDoCenso()` diz a fase (preparação, reta final, coleta, retificação,
encerrado), o Censo em que a matrícula ainda entra, o exercício em que vira
receita e quanto de um ano de trabalho cabe até lá. Emitido em novembro de 2026,
o Censo de 2026 fechou: o primeiro ciclo é o de 2027 (26/05/2027), com 53% de um
ano, e a receita entra em 2028. A parcela de matrícula do potencial é
proporcional a essa fração; a capa diz "a partir de 2028", a Parte I abre com a
frase da fase, o sumário traz os meses que sobram como achado e a página de
decisão lista o que ainda dá tempo de fazer. O fim da retificação só é oficial
para 2026 (`CENSO_2026`); nos outros anos sai estimado e marcado assim.

**Prospecção pelo VAAT** (`core/lib/fundeb-prospeccao-vaat.ts`, rota e tela em
`/modulos/prospeccao-vaat`). A mesma conta da distância ao piso, para os 5.569
municípios: quem está habilitado acima do VAAT-MIN, quantas
matrículas-equivalentes faltam para cruzá-lo e quantos anos isso leva no Padrão
Global. Em 2026: 2.993 acima do piso, 735 entram em até três anos e 235 em até
um. É lista comercial — receita do FUNDEB de outros municípios, tempo até a
alavanca —, por isso a tela e a rota exigem a área de Pipeline e o cartão some
do catálogo para quem não a tem. A conta erra para baixo onde a alavanca é
creche (o VAAT pondera a educação infantil mais que o fundo comum) e é retrato
do exercício: arrecadação própria crescendo mais que a matrícula afasta a rede
do piso.

O "cronograma mensal projetado" saiu da Parte I: era o ganho repartido por doze
percentuais fixos, os mesmos para todo município. `cronogramaVAAF` continua no
JSON para quem ainda o lê.

`perfilComercial` (score, faixa, multiplicador) continua no JSON descrevendo o
município, mas o multiplicador não gera mais número nenhum no levantamento.
**`core/lib/propostas-prefill.ts` ainda o usa** para pré-preencher proposta: é o
único lugar onde o número antigo sobrevive, e vai divergir do levantamento.

**As metas do cenário de matrículas são medidas, não escolhidas**
(`core/lib/fundeb-cenario-metas.ts`). A regra teve duas versões erradas pelo
mesmo motivo — eram número de mesa. A primeira tirava a meta do tamanho da rede
pública inteira (EJA a 23% dela: Senador Canedo ia de 625 para 7.800). A segunda
pôs percentuais "razoáveis" (+25% de EJA, +10% de educação especial) que ninguém
tinha medido: o de EJA estava acima do que três em cada quatro redes fazem, e o
de educação especial abaixo do que a rede mediana faz sozinha.

Hoje a meta é o que as redes municipais do país fizeram de um Censo para o
seguinte, por porte da base. **Padrão** é o 3º quartil (uma em cada quatro
redes); **acelerado**, o 9º decil (uma em cada dez):

| Frente | Porte da base | Padrão | Acelerado |
|---|---|---|---|
| EJA | até 200 | +18% | +65% |
| EJA | 200 a 1.000 | +9% | +34% |
| EJA | mais de 1.000 | +1% | +15% |
| Educação especial | até 200 | +33% | +53% |
| Educação especial | 200 a 1.000 | +28% | +40% |
| Educação especial | mais de 1.000 | +26% | +34% |
| Tempo integral | qualquer | +5% da rede | +11% da rede |

A Parte V imprime os dois ritmos e um terceiro horizonte — três anos seguidos no
padrão. A capa usa o padrão de um ano. Quatro coisas para não quebrar:

1. **O teste refaz a medição.** `fundeb-cenario-metas.test.ts` recalcula os
   quantis sobre a base do Censo e falha se a tabela sair de perto. Quando o
   Censo de 2026 entrar, é ele que avisa — a alternativa é o relatório seguir
   imprimindo "uma em cada quatro redes fez" sobre um número que deixou de valer.
2. **A base de 2022 já esteve errada, e o mesmo teste guarda a série.**
   `data/inep-censo-municipal-2022.json` tinha sido gerado lendo a aba errada da
   sinopse do Inep: a numeração das abas muda entre edições (em 2022 a Educação
   Profissional tem quatro tabelas, depois cinco), e o script lia "sexo e
   cor/raça" onde esperava "localização e dependência". A EJA municipal do país
   saía com 527 mil matrículas (são 1.245.459) e "dobrava" em 2023; a educação
   especial "quadruplicava". Corrigido em 2026-11-11: o gerador
   (`scripts/dados/build-inep-censo-municipal-dataset.py`) passou a achar a
   tabela **pela seção**, não pelo número, e confere o cabeçalho antes de
   confiar nas colunas — tabela errada com o mesmo número de colunas não dá
   erro, dá número plausível e falso. O teste exige que a série nacional não
   salte mais de 20% (EJA) ou 40% (educação especial) de um Censo para o outro.
   A sinopse de 2022 ficou em `Sync-Arquivos/dados-brutos/`.
3. **Matrícula vira receita pelo mecanismo do fundo, não por fração da receita
   média.** `valorDosEquivalentes()`: no fundo estadual cada matrícula-equivalente
   vale o valor aluno/ano da UF; em quem recebe VAAT, a União completa a rede até
   o mínimo, então a receita cresce o **VAAT-MIN inteiro** por equivalente
   (R$ 10.192 contra R$ 5.963 do fundo na Bahia, em 2026); quem está logo acima do
   mínimo pode cruzá-lo e entrar na faixa. Uma fórmula cobre os três casos.
4. **Abaixo de 50 matrículas não há ritmo medido, e a meta é a base.** Abrir EJA
   onde não há turma é decisão de política, não meta de consultoria.

> **Senhor do Bonfim/BA é o caso que explica por que a projeção importa.** A
> receita foi de R$ 57 mi (2023) para R$ 221 mi (2026) — 22ª maior alta do país
> —, com o VAAT saindo de zero para R$ 92,6 mi e a EJA municipal de 622 (2022)
> para 937, 1.501 e 3.842 matrículas. É muito além do ritmo acelerado: +156% de
> EJA em um ano, onde uma em cada dez redes desse porte faz +15%. O levantamento não
> promete esse resultado; ele mostra o padrão e o acelerado, e a diferença para
> o caso real é argumento de conversa, não número de capa.

**A capa é clara, com os números numa placa escura no pé**
(`report-visual-theme.ts`, que vale para todos os relatórios). Já foi verde-escura
na folha inteira, e ali o ganho em verde-claro não destacava por maior que fosse.

### Brasília — o Distrito Federal no levantamento

Até 2026-12-01 Brasília não emitia: a trava de conciliação recusava a receita.
O DF é ente único — estado e município ao mesmo tempo, sem prefeitura e sem rede
municipal —, e cada fonte o identifica de um jeito. Desde então o levantamento e
o plano saem para ele, com quatro traduções que vivem em `distrito-federal.ts`:

| Fonte | Como o DF aparece | O que o sistema faz |
|---|---|---|
| FNDE (receitas, habilitação VAAT, matrícula ponderada) | `DF;53;GOVERNO DO ESTADO` | lê a linha 53 como 5300108 |
| Siconfi (RGF, RREO, DCA) | `id_ente=53`, esfera estadual, limite de pessoal de **49%** | consulta com 53; o limite vem do próprio RGF |
| Inep (Censo) | rede "estadual"; a municipal é zero | a rede pública faz as vezes da municipal (`comoRedeDistrital`) — inclui a federal, **1,8%** das matrículas públicas em 2022 |
| Ensino médio | é da rede distrital e o FUNDEB do DF paga | não sai da conta da rede, ao contrário do município |

Quatro coisas para não quebrar:

1. **O texto troca de sujeito por frase**, em `adaptarAoDistritoFederal()`, e
   não por um vocabulário costurado no modelo de 3.900 linhas. O teste do
   template emite o DF e exige que `sobrasMunicipais()` volte vazio: frase nova
   com "o município" ou "rede municipal" falha ali, não na mesa do secretário.
2. **O DF fica fora das medianas nacionais.** Ele está no JSON da matrícula
   ponderada e o loader do Censo devolve a rede dele, mas as réguas ("mediana
   nacional", ritmos do cenário) são de redes municipais — `fundeb-ponderacao.ts`
   e o teste de calibração o pulam.
3. **O que as bases não têm, o relatório diz que não tem.** VAAR e VAAT do DF
   não estão nas listas gravadas (são de municípios): a página diz isso em vez
   de imprimir "VAAT próprio R$ 0,00 — 100% abaixo do mínimo". O SIOPE do sistema
   é municipal: a página diz que a falta é da base, e **não** acusa o DF de não
   declarar. Infraestrutura escolar só existe para rede municipal e sai da conta.
4. **No DF matrícula não vira receita, e a regra comercial não se aplica.** O
   fundo do DF tem um beneficiário só — o GDF já recebe o fundo inteiro —, então
   matrícula a mais só baixa o valor por aluno. Até 2026-12-16 a capa somava a
   regra das redes municipais e prometia +R$ 1,05 bi em 2028, R$ 429 mi deles de
   matrícula e lacuna de declaração: número que qualquer pessoa da Secretaria
   que conheça o fundo desmonta. Hoje `fundoDeBeneficiarioUnico()` zera o fundo
   em `valorDosEquivalentes` (o VAAT, se um dia houver, ainda responde),
   `getGanhoApurado` devolve `null` e o template tem capa, sumário e Parte I
   próprios: receita projetada = receita + evolução do fundo + VAAR, com a
   explicação impressa. R$ 4,25 bi em 2028 (+17%), todo ele evolução do fundo.
   O plano de evolução segue os mesmos números e tem duas folhas próprias
   (`paginaUmDf`/`paginaDoisDf`): frentes de VAAR, AEE registrado, EJA de volta
   ao pico da série, tempo integral e vinculações do ano (MDE e remuneração no
   RREO), sem a EJA "fechando a conta" e sem valor em reais por matrícula.

### Plano de evolução

| Onde | O quê |
|---|---|
| `core/lib/plano-evolucao.ts` | `montarPlanoEvolucao()` — o modelo, puro, com teste |
| `core/lib/plano-evolucao-{template,pdf}.ts` | As duas folhas e o Chromium → PDF |
| `/api/modulos/levantamento-fundeb/plano-evolucao` | `preview` (modelo), `bundle` (PDF + arquivo `plano_evolucao`) |

O diagnóstico virado proposta de trabalho. Entra no catálogo logo depois do
Diagnóstico FUNDEB, então aparece na tela do módulo, na ficha da cidade e na
fila ao cadastrar um município. Nasceu como script avulso, testado contra
Senador Canedo, Serra do Ramalho e Juvenília, e veio para o sistema porque a
consultora em campo não tinha como emitir.

Três coisas para não quebrar:

1. **O plano e o levantamento dizem os mesmos números.** Mesma coleta
   (`buildRelatorioSnapshot`, com cache — o plano sai em menos de um segundo
   depois do levantamento), mesmo Padrão Global, mesmo `valorDosEquivalentes`,
   VAAR e lacunas lidos das parcelas do próprio levantamento. O teste confere
   os totais do otimista contra os que o levantamento imprimiu: se um dos dois
   mudar de regra sozinho, ele falha.
2. **A EJA fecha a conta**, e por isso é a meta mais puxada (Canedo de 625 para
   3.681). As outras frentes (crescimento da rede, AEE, tempo integral até 35%,
   creche) saem do que a base mostra; a EJA recebe o que falta para o ritmo. A
   creche só entra quando o levantamento não a contou como lacuna de
   declaração — senão conta duas vezes.
3. **Contrato de caber, como o Case de Sucesso**: duas folhas fixas, medidas
   antes de imprimir. Conteúdo que invade o rodapé derruba a emissão com o
   excesso em pixels; frente que não chegou ao PDF também.

> **Tipo novo exige `npm run firebase:regras`.** `plano_evolucao` está na lista
> de `firestore.rules`, mas enquanto a regra não é publicada o PDF é gerado e o
> JSON de arquivamento é recusado com "Missing or insufficient permissions".

### Dossiê da Mão de Obra — terceirização de mão de obra

**É o foco da linha de terceirização** (decisão do dono em 2026-12-01): a
prefeitura contrata a Global, e a Global contrata os trabalhadores e os põe nos
postos de apoio — limpeza, portaria, vigilância, merenda, apoio escolar. O
Dossiê da Folha (abaixo), que media outro serviço — o processamento da folha —,
**saiu do catálogo e perdeu a rota** no mesmo dia. Relatório `dossie_folha` já
arquivado continua abrindo: o tipo segue em `reports-types.ts` e na regra.

| Onde | O quê |
|---|---|
| `/api/modulos/dossies/mao-de-obra` | `GET` prévia (SICONFI, sem PNCP) · `POST` emite |
| `core/lib/dossie-mao-de-obra.ts` | `modelarDossieMaoDeObra()` — puro, com teste: veredito, gasto fora do quadro, folga na LRF, simulação de postos |
| `core/lib/pncp-mao-de-obra.ts` | `classificarMaoDeObra()` e `forcaMaoDeObra()` (CNAE 78.xx, 81.11, 81.21, 80.11), com teste sobre objetos reais |
| `core/lib/dossie-mao-de-obra-{template,pdf}.ts` | HTML e PDF; reaproveita CSS, gráficos e `imprimirDossie` do Dossiê da Folha |

Seis coisas para não quebrar:

1. **Conta o posto, não a mão de obra embutida.** "Dedicação exclusiva",
   "atividades auxiliares", "locação de mão de obra", limpeza e conservação
   predial, vigilância patrimonial. Manutenção ou dedetização "com fornecimento
   de materiais e mão de obra" fica fora — o objeto é o resultado. E o edital
   que diz **"sem dedicação exclusiva de mão de obra"** (segurança de eventos em
   Barreiras/BA) contém a frase que se procura: há regra para ele.
2. **A varredura é a do Dossiê da Folha.** `varrerSegmentoNoPncp` recebe o
   classificador, a regra do contrato de objeto vago e a categoria que o CNAE
   autoriza; fatias, janelas de contrato e cache são os mesmos. O perfil do
   fornecedor passou a guardar todas as secundárias (cache `cnpj2-`).
3. **O mercado em reais é o balanço.** Temporários (elemento 04), terceirização
   que substitui servidor (34) e locação de mão de obra (37), da DCA; a linha
   "terceirização" do RGF ao lado, porque inclui OS e cooperativa. O 36 (pessoa
   física) aparece e fica fora da soma: mistura aluguel de imóvel. Muito
   município lança terceirização no 39 — São Domingos do Maranhão licitou mão
   de obra em 2026 e não tem 34 nem 37.
4. **A folga na LRF é a conta conservadora.** Trata todo posto como
   substituição de servidor (art. 18, §1º). Acima do prudencial o veredito
   manda **trocar vínculo** — temporário por terceirizado —, nunca somar.
5. **O custo do posto é parâmetro, e o documento diz isso.** 2,0 a 2,6 salários
   mínimos (`FATOR_CUSTO_POSTO`, salário em `core/domain/salario-minimo.ts`).
   Quando houver contrato de referência da Global, é ali que muda.
6. **Professor temporário é alerta interno, nunca argumento.** Parte do 04 é
   magistério, e docência é cargo efetivo: terceirizar é burla ao concurso.

Versões como na Folha: `prefeitura` (padrão, sem fornecedor-concorrente,
capital de giro nem perguntas de reunião) e `equipe`. Arquivos
`DIAGNOSTICO_MAO_DE_OBRA_*.pdf` e `DOSSIE_MAO_DE_OBRA_*_EQUIPE.pdf`. Tipo novo
no arquivo (`dossie_mao_de_obra`) **exige `npm run firebase:regras`**.

### Dossiê da Folha — terceirização da folha de pagamento (fora do catálogo)

> **Sem rota e sem card desde 2026-12-01.** O que sobrou é biblioteca que o
> Dossiê da Mão de Obra usa: a varredura do PNCP (`pncp-folha.ts`), a coleta
> fiscal e de mercado de trabalho, os gráficos, o CSS e `imprimirDossie`.
> `montarDossieFolha` e `generateDossieFolhaHtml` ficaram sem consumidor; o
> registro abaixo explica o que eles faziam, caso a linha volte.

A Global também quer vender **terceirização da folha** (o CNAE da empresa
cobre). É outra linha de negócio, fora da educação, e este dossiê é o
levantamento que antecede a proposta — o equivalente ao Levantamento FUNDEB.

| Onde | O quê |
|---|---|
| `/api/modulos/dossies/folha` | `GET` prévia (só SICONFI/IBGE) · `POST` emite |
| `core/lib/dossie-folha.ts` | `modelarDossieFolha()` — puro, com teste: veredito, prestadores, argumentos, simulação |
| `core/lib/pncp-folha.ts` | Quem já faz a folha: varredura do PNCP e `classificarObjeto()` |
| `core/lib/folha-fiscal.ts` | Tamanho da folha: RGF Anexo 1 (série, mês a mês, limites) e DCA por elemento |
| `core/lib/folha-mercado-trabalho.ts` | CEMPRE 9528 (todos os municípios), Censo 2022 (10261, 9517, 10289), CAGED |
| `core/lib/dossie-folha-{template,graficos,pdf}.ts` | HTML, gráficos SVG próprios e Chromium → PDF |

Dez coisas para não quebrar:

1. **O PNCP é lido pela API de consultas, e ela é lenta.** O buscador textual
   do portal (`/api/search`) filtra por município e palavra em décimos de
   segundo, mas o firewall derruba qualquer cliente que não seja navegador —
   e fingir ser navegador não é caminho. A API de consultas responde a
   qualquer cliente a **~12 s por página de 50**, sem filtro de texto: a
   varredura lê toda contratação do município desde 2023 e classifica o objeto
   aqui, num pool global de páginas (página 1 de cada fatia, depois todas as
   restantes numa fila só). **Há limite de taxa sem `Retry-After`**: 4 e 8
   conexões passam, 12 de uma vez devolvem 429 em todas e a punição dura
   minutos. O pool usa 6, e o primeiro 429 pausa todas as conexões juntas, com
   pausa crescente — insistir em paralelo só prolonga a punição. Serra do
   Ramalho leva ~2 min 40 s na primeira emissão. O cache fica em
   `os.tmpdir()/sync-pncp-folha` (7 dias para ano fechado, 12 h para o
   corrente). Pelo `globalsync.web.app` (corte de 60 s) a primeira emissão de
   cidade média não cabe; a fila do desktop e o endereço do Cloud Run cabem.
2. **O fornecedor vem do contrato, lido em janelas curtas.** Contratação direta
   de prefeitura pequena quase nunca publica o resultado do item. A consulta de
   contratos (~50 s por página, sem filtro de texto) roda só de 5 dias antes a
   60 dias depois de cada aviso achado, e no 1º trimestre dos dois últimos
   anos na prefeitura (quando os contratos anuais de serviço são assinados).
   Puxar o ano inteiro do órgão deixou Guanambi/BA presa meia hora.
3. **Quem cuida da folha quase nunca escreve "folha" no objeto — o parâmetro é
   o CNAE.** O caso que fixou a régua: a **Rocha Prime Serviços Especializados**
   (CNPJ 29.342.691/0001-93, Barreiras/BA) cuida da folha de Serra do Ramalho e
   não tem um contrato no PNCP com a palavra folha. O perfil dela: principal
   78.20-5 e, entre as secundárias, 78.30-2, 70.20-4, 69.20-6, 82.11-3, 82.19-9.
   `forcaDoSegmento()`: principal na lista = forte; duas secundárias = médio.
   O CNAE vem da BrasilAPI (reserva: Minha Receita), que **recusa com 403 o
   agente padrão do Node** e aceita um que se identifique. As categorias
   `assessoria` (serviço técnico administrativo/contábil) e `mao_de_obra`
   pegam o objeto vago; contrato de objeto genérico de serviço entra se o
   fornecedor for "forte".
4. **O PNCP tem um ponto cego, e o dossiê o detecta.** Empresa de folha entra
   por **inexigibilidade** (Art. 74, III). Prefeitura que não publica
   inexigibilidade nem contrato no PNCP — Serra do Ramalho: 84 pregões, 30
   concorrências, 24 dispensas, zero inexigibilidade, consulta de contratos
   com 204 — não deixa rastro, e o veredito vira "confirmar fora do PNCP", com
   o roteiro na Parte I (TCM-BA despesa por credor, portal da transparência,
   diário oficial). A consulta do TCM-BA tem **reCAPTCHA**: é conferência
   manual, não coleta. O Querido Diário cobre só ~510 municípios (66 na BA) e
   não Serra do Ramalho.
5. **A equipe pode informar o prestador** (`prestadores_informados`, CNPJs no
   `POST`): vira cartão com o perfil da Receita e ocupa o veredito.
6. **Duas versões** (`versao`): `prefeitura` (padrão) vai à mesa do prefeito —
   resumo "em um minuto" com cada número em reais, "pontos de atenção", nada de
   concorrente, preço ou roteiro de reunião; argumento com `interno: true` sai.
   `equipe` leva veredito comercial, CNAE do segmento, simulação, caminhos de
   contratação e perguntas. Arquivos `DIAGNOSTICO_FOLHA_*.pdf` e
   `DOSSIE_FOLHA_*_EQUIPE.pdf`.
7. **"Folha" sozinha é papel A4, e "previdência" sozinha é obra do instituto.**
   Os objetos dos testes são reais; categoria nova entra com objeto real.
8. **Fica fora da fila automática do cadastro** (`FORA_DO_ACERVO_AUTOMATICO`).
10. **Só decide o veredito o que diz folha, RH ou departamento de pessoal**
    (categoria `terceirizacao`) ou o prestador informado. Mão de obra
    terceirizada e assessoria administrativa/contábil ficam no relatório, mas
    não autorizam dizer ao prefeito que "a folha conta com empresa": em
    Acari/RN uma terceirização emergencial de serviços auxiliares dizia isso.
    Na versão da equipe, assessoria de empresa do segmento vira "confirme se
    inclui a folha". "Mão de obra especializada" é obra, poço e manutenção —
    não entra.
9. **Só a prefeitura entra** (`DO_EXECUTIVO`: prefeitura, fundos municipais e
   instituto de previdência). O cliente da Global é a prefeitura: câmara e
   consórcio contratam com CNPJ próprio e saem da busca, dos prestadores e do
   RGF — decisão do dono em 2026-11-29. Em Serra do Ramalho a Câmara tinha
   dez contratos de assessoria que enchiam a Parte I sem dizer nada sobre a
   prefeitura.

> **A linha "terceirização" do RGF não é o elemento 34 da DCA.** Desde a
> LC 178/2021 ela inclui contratação indireta (OS, cooperativa) e costuma ser
> bem maior — Serra do Ramalho: R$ 32 mi no RGF contra R$ 2,9 mi no elemento 34.
> O dossiê nomeia cada uma pelo que é. Serviço de processamento de folha é
> elemento 39, fora do limite de pessoal — argumento de venda, e está no texto.
>
> A simulação de preço usa R$ 8 a 20 por contracheque como **parâmetro**, não
> preço apurado, e diz isso na folha. Quando houver contratos de referência da
> Global, é ali que o número muda.

### Case de Sucesso

| Onde | O quê |
|---|---|
| `/modulos/case-de-sucesso` | Tela: busca o município, define a janela de atuação linha a linha, mostra a prévia e emite |
| `/api/modulos/case-de-sucesso` | `GET` apura (prévia) · `POST` emite o deck em PDF |
| `modules/case-de-sucesso/` | `montarCaseSucesso()` — a apuração, coberta por teste |
| `core/lib/case-sucesso-{template,pdf}.ts` | HTML 16:9 e Chromium → PDF |

Fonte única: `data/fnde/receitas-*.csv`, pelo `loadFundebReceitasByYear()`. A
emissão **não vai à rede**. O deck cresce com o número de municípios — quatro
fichas por folha, e as folhas de placar e de série paginam sozinhas.

Três coisas para não quebrar:

1. **A janela de atuação é por município, e é o que o documento reivindica.**
   Cada linha tem o seu último exercício, e ele é o último ano em que a Global
   esteve na rede — não o exercício mais recente que existe. Serra do Ramalho
   fecha em 2025 por isso. Reivindicar ano a mais é o tipo de afirmação que uma
   consulta ao portal do FNDE desmonta na frente do cliente.
2. **O percentil é apurado na janela do próprio município.** Comparar uma rede
   de 2024–2025 com o universo de 2024–2026 mediria períodos diferentes.
3. **O nome vem do IBGE, não do FNDE.** As portarias trazem "SAO FELIX DO
   CORIBE", sem acento; a tela envia o nome acentuado junto do código.

O contrato do gerador é **caber**, não completude: a folha tem altura fixa e
`overflow:hidden`, então conteúdo que passa de 1080px **some** do PDF em vez de
transbordar. `case-sucesso-pdf.ts` mede cada folha antes de imprimir e falha com
o número — foi assim que se pegou uma folha de 1.219px cuja fileira de baixo não
existia no arquivo.

> O tom é comercial por decisão do dono: uma versão explicava a escada da
> EC 108/2020 e descontava esse efeito num contrafactual. Saiu — responder a
> objeção que ninguém fez enfraquece a peça. O que ficou da comparação é a
> posição ("entre as 2% que mais cresceram no Brasil"), que vende e continua
> conferível.

### Contrato (dispensa, Art. 75)

O caminho comercial simples, ao lado do kit de inexigibilidade (Art. 74). O
escopo da peça é a educação inteira — sistemas, treinamento e assessoria aos
programas MEC/FNDE —, não só FUNDEB.

| Onde | O quê |
|---|---|
| `/api/modulos/contratos/proposta-dispensa` | `POST` — emite a Proposta Comercial em DOCX |
| `modules/contratos/` | Texto e montagem (`proposta-dispensa.ts` + `proposta-dispensa-docx.ts`), com teste |
| `/cidades/[cityId]` › aba **Contrato** | `_components/contrato-da-cidade.tsx` — gera a proposta e registra e acompanha o contrato |
| `/modulos/contratos` | A porta pelo catálogo: só pergunta "de qual cidade?" e leva à aba, sem duplicar o fluxo (entrada na lista `MODULOS` de `app/(sync)/modulos/page.tsx`) |
| `core/domain/contrato-cidade.ts` | Estados e regras puras, cobertas por teste |
| `core/lib/contratos-firestore.ts` | CRUD da coleção `contratos` |

**A proposta é gerada por código (`docx`), sem template em disco** — de
propósito, e é o oposto do kit: template em `Sync-Arquivos/` fica fora do git,
não viaja para a nuvem, e a geração quebraria em qualquer máquina sem a pasta.
Por código, a peça sai igual no Cloud Run, no desktop e em dev. E sai **DOCX,
não PDF**: a prefeitura pede ajuste de última hora, e DOCX o setor de compras
edita.

**A coleção `contratos` registra fato, não rascunho.** Estados
`minuta → assinado → encerrado`, com `cancelado` para a negociação que morre —
e `delete` é `false` para todo mundo na regra (já publicada): a história do que
valeu, e do que quase valeu, fica.

### Kit de inexigibilidade — templates da era Global

Os templates DOCX do kit foram reconstruídos em 2026-08-14 com a identidade da
Global Company e **vivem no repositório**, em `assets/contratos/Anexos_DOCX/`
(exceção declarada ao `*.docx` do `.gitignore`). O mapa é `TEMPLATES_MAP` em
`modules/contrato-fundeb/services/contrato-docx-generator.ts`. Seis coisas para
não quebrar:

1. **A contagem é 14 anexos + proposta.** A Proposta Técnica e Comercial (00)
   saiu do ZIP e é gerada à parte, para assinatura; o kit são os anexos 01 a 10,
   com o 02 desdobrado em 02.1–02.5.
2. **Os nomes 06–10 são neutros de propósito.** Os arquivos da era Rocha Prime
   traziam ano e marca no nome, e cada virada de exercício quebrava o mapa.
3. **Template faltando aborta a geração.** Antes virava um `.txt` de aviso
   dentro do ZIP — um kit aparentemente completo com peça faltando, que ninguém
   percebia antes de protocolar. Peça de processo administrativo incompleta é
   pior que geração nenhuma: o erro sobe.
4. **A pasta de habilitação é `Habilitacao`**, com `Habilitacao_PRIME` aceita
   como retrocompatibilidade de quem ainda tem a pasta antiga montada.
5. **Certidão fica fora do git; template, dentro — e o motivo é onde o kit
   precisa sair.** Até 2026-08-20 os dois moravam em `Sync-Arquivos/`, e o kit
   só saía nesta máquina: no app desktop instalado e no Cloud Run a geração
   respondia "Falha ao gerar o kit de contratos" porque a pasta não existe lá
   (o servidor empacotado nem recebe `CONTRATOS_ASSETS_DIR` — ela não está na
   lista branca de `desktop/ambiente.js`). São 1,9 MB que mudam de ano em ano,
   contra dezenas de MB de certidão que vence. `templatesDeContrato()`, em
   `core/lib/assets-paths.ts`, ainda prefere a pasta externa quando ela existe,
   para quem estiver montando modelo novo — **template aprovado tem de ser
   copiado para `assets/contratos/Anexos_DOCX/`**, senão o kit sai diferente
   aqui e no campo. E vale a dupla de sempre: `COPY` no `Dockerfile` e entrada
   em `COMPLEMENTOS` de `scripts/desktop/preparar-servidor.mjs`.
6. **Dado faltando não aborta — peça faltando, sim.** Campo que nenhuma fonte
   preencheu sai como `A INFORMAR` no papel (maiúsculo, para `Ctrl+F` achar) e
   entra no `PENDENCIAS.txt` que vai dentro do ZIP; a rota devolve a mesma
   lista no cabeçalho `X-Kit-Resumo`, em Base64, e a tela avisa. Certidão do
   acervo que não desce virou aviso pelo mesmo motivo — antes derrubava o kit
   inteiro, deixando sem nada quem está dentro da prefeitura. Dado público de
   município pequeno falta o tempo todo (CPF e RG de prefeito não estão em
   fonte consultável): kit que só sai com as 61 informações é kit que não sai.
   Antes de marcar pendência, `completarDados()` deduz tudo que o sistema sabe
   — identidade da Global, números de processo, datas do fluxo, valor por
   extenso, foro —, e campo vazio do chamador **não** apaga o que o coletor
   sabe preencher.

> `modules/` guarda apenas lógica server-side consumida pelas rotas de API.
> A interface de cada módulo é uma página em `app/(sync)/modulos/<nome>/`.

### Registrar novo módulo
1. Adicionar a key ao `moduleCatalog` em `core/domain/module.ts` — a tela
   `/modulos` lê esse catálogo via `/api/modules`
2. Criar as rotas em `app/api/modulos/<nome>/`
3. Se houver lógica de domínio reaproveitável, criar `modules/<nome>/`
4. Criar a página em `app/(sync)/modulos/<nome>/page.tsx`
5. Se precisar persistir: coleção no Firestore + regra em `firestore.rules`
   (o Firestore é a única persistência — ver seção 3.4)

---

## 6. Dados e Integrações

| Fonte | Arquivo | Dados |
|-------|---------|-------|
| **IBGE** | `ibge-cidade-indicators.ts` | População, PIB, indicadores |
| **FNDE** | `fnde-public.ts`, `fundeb-fnde.ts` | Repasses FUNDEB (VAAF, VAAT, VAAR) |
| **INEP** | `inep-censo.ts` | Censo Escolar (matrículas, escolas) |
| **SICONFI** | `siconfi-fiscal.ts` | Dados fiscais do Tesouro Nacional |
| **QEdu** | `qedu-api.ts` | Indicadores educacionais (requer `QEDU_TOKEN`) |
| **IDEB** | `ideb-municipal.ts` | Índice de Desenvolvimento da Educação |
| **TSE** | `tse-prefeitos.ts` | Prefeitos eleitos |
| **SIMEC** | `simec-obras.ts` | Obras MEC/FNDE |

---

## 7. Deploy

### Modelo de trabalho: uma branch só

O repositório tem **apenas `main`**. Não se cria branch, não se abre PR: é um
ambiente de um desenvolvedor só. Trabalha-se direto na `main` e **o push é o
deploy**.

### Deploy contínuo (push na main → produção)

> **O gatilho é regional, e isso engana quem for procurá-lo.** Ele vive em
> `us-central1`, criado pela 2ª geração do Cloud Build:
>
> ```bash
> gcloud builds triggers list --region=us-central1   # sync-main-deploy
> gcloud builds list --region=us-central1            # o histórico de verdade
> ```
>
> **Sem `--region`, os dois comandos mentem em silêncio**: listam só o escopo
> global e devolvem `Listed 0 items` / builds de julho, dando a impressão de
> que não há gatilho e de que nada roda. Em 2026-08-05 esse detalhe custou um
> diagnóstico errado antes do certo.

Um gatilho do Cloud Build observa a `main` no GitHub. A cada push ele roda o
`cloudbuild.yaml`, em sequência:

1. **`test`** — `npm ci` + `npm test`. **É o gate:** se a
   suíte falha, o build aborta e a produção continua na revisão anterior.
2. **`build`** — imagem Docker (`gcr.io/opus-sec/sync-app:$BUILD_ID`).
3. **`push`** — envia a imagem ao registry.
4. **`deploy`** — `gcloud run deploy` no serviço `sync-app`. Troca só a imagem;
   **as variáveis de ambiente já configuradas no serviço são preservadas**.
5. **`smoke`** — `npm run smoke` contra a revisão recém-publicada (seção 7.1).

Consequência prática: **commit quebrado não derruba o ar, mas commit que passa
nos testes vai direto para os usuários.** Não existe staging.

#### O modo de falha que já aconteceu: o gate morre e ninguém sabe

De 2026-08-02 a 2026-08-05 **todo build falhou**, e a produção ficou parada na
revisão de 31 de julho sem que nada avisasse. A causa era memória: a máquina do
gate **era** `E2_HIGHCPU_8` — oito vCPU e **oito** GB, porque a família HIGHCPU
dá 1 GB por vCPU — e o Vitest, no padrão, abre um processo por CPU. Oito processos
carregando os 156 MB de JSON de `data/` (quatro arquivos de 19 MB só do Censo
INEP, cada um virando objeto JS várias vezes maior) não cabem; o kernel matava
o passo com `Killed`, exit 137.

O conserto é `VITEST_MAX_WORKERS=1` no passo `test`, repassado a `maxWorkers`
em `vitest.config.ts`.

**A primeira tentativa de conserto não consertou nada, e isso é a lição.** Ela
usou `VITEST_MAX_FORKS=1` com `poolOptions.forks.maxForks` — os nomes corretos
até o Vitest 3. O Vitest 4 **removeu `poolOptions`** e não conhece
`VITEST_MAX_FORKS`: o valor era lido, montado e descartado em silêncio, a suíte
seguia abrindo um processo por CPU, e o gate continuou morrendo com a variável
aparentemente configurada. O único aviso era uma linha de `DEPRECATED` no meio
da saída dos testes.

Medido em 2026-08-05, mesma suíte, máquina de 10 núcleos:

| Configuração | Processos | Pico | Cabe em 8 GB? |
|---|---|---|---|
| `VITEST_MAX_FORKS=1` (ignorada) | 16 | 6.366 MB | não |
| `VITEST_MAX_WORKERS=1`, heap 6144 | 1 | 4.886 MB | sim |
| `VITEST_MAX_WORKERS=1`, heap 3072 | 1 | 4.823 MB | sim |

**O heap não é a alavanca.** Cortá-lo pela metade mudou o pico em 63 MB: a
memória está no `import` dos JSON, não no old-space do V8.

#### A causa por trás dos dois: `resolveJsonModule`

Consertado o gate, o build da imagem caiu no passo seguinte — e por um erro
**diferente**: `JavaScript heap out of memory`, o próprio Node batendo no teto,
em vez de `Killed`. Medido em 2026-08-06: a checagem de tipos pedia 5.615 MB
num processo e ~8,5 GB somando os dois. Não cabia, e apertar o teto só trocava
um erro pelo outro.

A causa era comum aos dois sintomas. Com `resolveJsonModule: true`, um
`import dados from "@/data/x.json"` faz o TypeScript **deduzir o tipo literal
de todo o conteúdo** — 75 MB só nos quatro Censos INEP. E o tipo era descartado
na linha seguinte: os consumidores já faziam `as Record<string, Interface>`.
Pagava-se a dedução para jogá-la fora.

`core/lib/dados-arquivo.ts` lê esses arquivos em execução. O TypeScript passa a
ver a interface declarada, não o conteúdo. Medido antes e depois:

| | Antes | Depois |
|---|---|---|
| `next build`, maior processo | 5.615 MB | 2.300 MB |
| `next build`, soma | 8.519 MB | 4.975 MB |
| `next build`, com teto 4096 | falhava | passa |
| Suíte, pico | 4.886 MB | 2.499 MB |
| Suíte, duração | 37s | 4s |

Com a folga recuperada, o gate voltou a paralelizar: `VITEST_MAX_WORKERS=4`.

> **Arquivo lido por `lerJsonDeDados()` precisa de duas linhas**: um `COPY` no
> `Dockerfile` e uma entrada em `COMPLEMENTOS` de
> `scripts/desktop/preparar-servidor.mjs`. O rastreamento do Next não enxerga
> caminho montado em execução — sem elas o arquivo não viaja, e a falha só
> aparece na primeira requisição que precisar dele.

**A máquina do gate é a padrão, e isso é escolha — não descuido.** Desde
2026-08-26 o `cloudbuild.yaml` **não** fixa `machineType`. Fixar uma máquina
abre mão dos **2.500 minutos grátis por mês**, e a padrão (`e2-standard-2`) tem
os mesmos 8 GB da `E2_HIGHCPU_8` que estava ali: muda o número de núcleos, não a
memória — e memória era o único motivo de ter escolhido a outra. Só deu para
tirar depois que os JSON saíram do `import`, porque antes disso nada cabia. O
teto do passo `build` subiu de 1800s para 2400s no mesmo movimento, já que ele é
o único de CPU cheia. Ver o Passo 3 do `ECONOMIA-MASTER.md`.

**E não troque por uma maior sem ler isto:** `E2_HIGHCPU_32` é o caminho óbvio
e **não está disponível** — o projeto não tem cota para esse tipo nesta região.
A recusa é silenciosa do lado do gatilho: o push simplesmente não gera build
nenhum, sem erro em lugar algum. Se a suíte deixar de caber em 8 GB, o caminho é
consertar o peso ou pedir cota, nunca voltar a fixar uma máquina paga.

O que torna essa falha traiçoeira não é a causa, é o **silêncio**: build que
falha deixa a revisão anterior no ar, e a revisão anterior responde normalmente.
Do lado de fora, "está no ar" e "seu commit está no ar" são indistinguíveis.

Por isso, depois de um push que importa, confira em vez de supor:

```bash
gcloud builds list --region=us-central1 --limit=3
gcloud run services describe sync-app --region=us-central1 \
  --format="value(status.traffic[0].revisionName)"
```

### 7.1 Smoke test pós-deploy

O `npm test` é gate de código e cego para erro de **dado** — que aqui é a falha
mais provável, porque o produto são PDFs montados de uma dúzia de APIs públicas
vivas. Fonte que muda de layout, endpoint que passa a devolver 200 com corpo
vazio, coletor que engole a exceção e devolve `null`: nada disso quebra teste de
unidade, e tudo isso vira relatório entregue com "N/D" onde havia número.

O smoke test emite um **Raio-X de verdade** (município-canário: Igaci/AL,
`2703106`) e confere `/api/health`, a geração ponta a ponta, as 41 folhas no PDF
**entregue**, as páginas que só couberam encolhidas e se as fontes vivas
responderam com dado dentro.

```bash
npm run smoke -- http://localhost:3100          # local
npm run smoke -- <url> --municipio 2704302      # outro canário
npm run smoke -- <url> --salvar-pdf /tmp/x.pdf  # guarda o PDF para inspeção
```

Contra produção o script se recusa a rodar sem `--producao`: cada execução
dispara dezenas de chamadas a APIs públicas de governo.

**O passo `smoke` NÃO é gate** — roda *depois* do deploy, então quando falha a
revisão nova já está no ar. Ele dá aviso rápido; a reversão é manual (comando
logo abaixo, e o próprio script o imprime ao falhar). Alerta não derruba o
build; só falha sai com código 1.

As regras de julgamento ficam em `scripts/smoke/verificacoes.ts`, puras e
cobertas pela suíte; `scripts/smoke/run.ts` é só o encanamento de rede.

Acompanhar um deploy: console do Cloud Build, ou `gcloud builds list --limit=5`.
Reverter: `gcloud run services update-traffic sync-app --to-revisions=<revisão-anterior>=100 --region=us-central1`.

### Cloud Run

- **Serviço:** `sync-app` | **Projeto GCP:** `opus-sec`
- **Região:** `us-central1`
- **Recursos:** 2 vCPU, 2GB RAM, timeout 900s, 0-10 instâncias
- **URL:** `https://sync-app-n7cfomhaaq-uc.a.run.app`

### 7.1.1 O endereço da equipe — `globalsync.web.app`

Desde 2026-08-26 a equipe entra por **https://globalsync.web.app**, um site do
Firebase Hosting que reescreve **tudo** (`"source": "**"`) para o mesmo serviço
Cloud Run. Não há segunda cópia do app: é o endereço que muda, não o servidor.
O endereço `sync-app-...run.app` continua valendo, e é a saída de emergência se
o Hosting sair do ar.

**Três coisas que não são óbvias e custaram descoberta:**

1. **O site vive no `opus-sec`, e não no `globalconsultorias`.** A reescrita do
   Hosting para Cloud Run **exige que os dois estejam no mesmo projeto**, e o
   `sync-app` está no `opus-sec`. Por isso o deploy é
   `npm run hosting`, que fixa `--project opus-sec` — enquanto
   `npm run firebase:regras` vai para o `globalconsultorias`. **Um `firebase
   deploy` sem `--only` no projeto errado publica regra de um produto no
   banco de outro.** Os dois scripts existem para ninguém precisar lembrar.
2. **Não publicar em `globalconsultorias.web.app` nem em `opus-sec.web.app`.**
   Os dois **já têm produto no ar** — Global Control e Educa Serra. Foram
   conferidos com `curl` antes, e publicar ali derrubaria outro sistema.
3. **A pasta `hosting-publico/` é vazia de propósito.** Arquivo que existe nela
   é servido **no lugar** da reescrita, em silêncio: um `index.html` esquecido
   ali derruba o Sync sem erro nenhum.

> **O limite de 60s do Hosting foi medido, não suposto.** A preocupação era o
> Hosting cortar a requisição antes de um relatório pesado terminar. Medido em
> 2026-08-26, pelo próprio `globalsync.web.app`: Igaci/AL (24 mil hab.) em
> **27,9s** e Feira de Santana/BA (600 mil hab.) em **28,8s** — o tempo é das
> chamadas às fontes públicas, não do tamanho da rede. Sobra o dobro de folga.
> Se um dia encostar, o caminho é o endereço do Cloud Run, que tem teto de 900s.

**Domínios autorizados no Firebase Auth** (sem eles o "Entrar com Google" falha
só em produção, com `auth/unauthorized-domain`): `globalsync.web.app`,
`globalsync.firebaseapp.com` e o host do Cloud Run. Este último **estava
faltando** até 2026-08-26 — o botão do Google nunca funcionou em produção, e
ninguém percebeu porque entrar por e-mail e senha não passa por essa lista.

### 7.2 Observabilidade de erro

Sem SDK e sem serviço de terceiro: o Cloud Error Reporting já vem ligado no
projeto e só precisa que o erro saia em **JSON numa linha só** no stderr, com
`severity: "ERROR"` e o marcador `@type` de `ReportedErrorEvent`. É o que
`core/lib/structured-log.ts` monta.

```ts
import { registrarErro } from "@/core/lib/structured-log";
// ...
} catch (error) {
  registrarErro("Raio-X municipal", error, { codigoIbge, uf });
}
```

O que muda: o erro passa a ser **agrupado por assinatura de stack, contado e
alertável**, em vez de virar uma linha de texto com severidade `DEFAULT` que
só se acha quem souber a string exata. O `contexto` vira campo próprio,
pesquisável no Logs Explorer (`jsonPayload.codigoIbge="2703106"`).

Fora de produção a saída é legível, não JSON. Segredos em query string
(`token=`, `api_key=`, …) são redigidos antes de escrever — `qedu-api.ts` monta
URL com `QEDU_TOKEN`, e um `fetch` que falha traz a URL inteira na mensagem.

**Não coloque dado pessoal nem segredo no contexto**: log é lugar de onde a
informação não sai mais.

### Variáveis obrigatórias

```yaml
FIREBASE_SERVICE_ACCOUNT: '{...}'    # JSON da service account (globalconsultorias) — verifica o ID token
NODE_ENV: "production"
```

`DATABASE_URL` e `DIRECT_URL` não são mais usadas — podem ser removidas do
serviço no Cloud Run. **O Supabase pode ser desligado inteiro**: a única coisa
que ainda o usava era o Storage em `/api/companies/upload-logo`, que saiu com a
tela de Empresas. `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` não são lidas por
nada.

### Comandos

```bash
# Subir para produção — é isto e mais nada
git push

# Conferir se o push virou deploy mesmo (o --region não é opcional, seção 7)
gcloud builds list --region=us-central1 --limit=3

# Saída de emergência: deploy manual, quando o gatilho estiver fora do ar
bash scripts/deploy/deploy-cloudrun-linux.sh

# Dev local (Next na porta 3100)
npm run dev

# Rodar o gate localmente antes de dar push
npm test

# Smoke test contra um alvo (seção 7.1) — emite um Raio-X de verdade
npm run smoke -- http://localhost:3100

# Docker local
docker build -t sync-app . && docker run -p 3000:3000 sync-app
```

Os scripts `scripts/deploy/deploy-cloudrun-{linux.sh,.ps1}` continuam no repo
como **saída de emergência** (deploy manual quando o trigger está fora do ar).
No fluxo normal não se usa nenhum dos dois.

---

## 8. Scripts Úteis

### Firebase
| Script | Comando npm | Descrição |
|--------|------------|-----------|
| `firebase/set-claims.mjs` | `firebase:claims` | Concede `groupId`/`groupRole` a um usuário |

### Deploy
| Script | Descrição |
|--------|-----------|
| `deploy/deploy-cloudrun-linux.sh` | Deploy Cloud Run (Linux) |
| `deploy/deploy-cloudrun.ps1` | Deploy Cloud Run (Windows) |

### Dados
| Script | Descrição |
|--------|-----------|
| `dados/build-inep-censo-municipal-dataset.py` | Dataset municipal INEP |
| `dados/gerar-tse-prefeitos.py` | Dados TSE prefeitos |
| `dados/populate-ideb-from-xlsx.ts` | IDEB municipal (AI/AF/EM + histórico) a partir das planilhas de divulgação do INEP em `DADOS_BRUTOS_DIR`. Regerar a cada edição bienal: `npx tsx scripts/dados/populate-ideb-from-xlsx.ts 2025` — e atualizar `EDICAO_IDEB` em `core/lib/ideb-municipal.ts`, as metas em `data/ideb-municipal-historico.json`, os `IDEB_YEARS` e a dupla Dockerfile/COMPLEMENTOS |
| `dados/gerar-caged-municipios.mjs` | `npm run dados:caged` — snapshot do Novo CAGED (IPEADATA). Regerar mensalmente |
| `dados/gerar-remuneracao-docente.mjs` | `npm run dados:remuneracao` — remuneração do magistério e adimplência ao piso (SIOPE). Agrega na coleta; não persiste dado pessoal |
| `dados/gerar-siope-indicadores.mjs` | `npm run dados:siope` — vinculações da educação por município (SIOPE, API OData sem captcha) |
| `dados/gerar-terras-indigenas.mjs` | `npm run dados:terras-indigenas` — aldeias e terras indígenas por município (FUNAI, WFS aberto). A FUNAI atualiza mensalmente |
| `dados/gerar-cobertura-vacinal.mjs` | `npm run dados:vacinacao` — cobertura vacinal infantil por município (PNI/DATASUS, TabNet). Série pública encerrada em 2022 |
| `dados/gerar-violencia-infantil.mjs` | `npm run dados:violencia-infantil` — notificações de violência contra criança de 5 a 14 anos (SINAN). Notificação ≠ ocorrência |
| `dados/gerar-matriculas-ponderadas.mjs` | `npm run dados:ponderadas` — matrícula ponderada e fatores oficiais do FUNDEB, derivados da planilha do FNDE |
| `dados/gerar-vaar-municipios.mjs` | `npm run dados:vaar` — status das 5 condicionalidades do VAAR e valores por município (FNDE). Regerar a cada portaria quadrimestral |
| `dados/gerar-trabalho-infantil.mjs` | `npm run dados:trabalho-infantil` — pessoas de 10 a 17 anos ocupadas na semana de referência, por município (IBGE, Censo 2022, SIDRA 10268). Censo é decenal: regerar só quando sair a divulgação **definitiva** da amostra — nesse dia a ressalva de "resultados preliminares" muda e o texto do módulo tem de mudar junto |
| `pdf/prepare-docx-templates.mjs` | Templates DOCX contratos |

### Smoke test
| Script | Comando npm | Descrição |
|--------|------------|-----------|
| `smoke/run.ts` | `smoke` | Emite um Raio-X real contra uma URL e audita saúde, folhas, corte e fontes vivas (seção 7.1) |
| `smoke/verificacoes.ts` | — | Regras de julgamento, puras e cobertas por `npm test` |

---

## 9. Convenções

### Nomes
- React: `kebab-case.tsx` | Utils: `kebab-case.ts` | Docs: `kebab-case.md`

### Fluxo de trabalho
- **Só existe a `main`.** Não criar branch, não abrir PR — é um ambiente de um
  desenvolvedor só.
- **Push é deploy.** Rodar `npm test` antes de empurrar; o gate na nuvem repete
  a suíte e barra o que quebrar (seção 7).

### Linguagem
- **Código:** inglês | **Labels/dados:** português | **Docs:** português | **Commits:** inglês (Conventional Commits)

### Padrões
- **O compilador é gate.** `next.config.ts` tem `ignoreBuildErrors: false`, e
  build vermelho não sobe. Isso já esteve desligado: acumularam-se 59 erros, um
  deles uma variável lida antes de existir (`ReferenceError` em execução) e um
  recurso inteiro quebrado por um refactor sem que nada avisasse. Se voltar a
  ficar vermelho, o conserto é o erro
- Validação: Zod schemas em `core/domain/`
- API routes: `getSessionUser()` obrigatório, Zod parse, audit log em writes
- Estado de servidor: TanStack Query (`staleTime: 5min`). Estado de UI: `useState`
  local — não há store global no projeto.
- Imports: `@/core/`, `@/modules/`, `@/data/`

### RBAC — duas camadas, e dois eixos por fora

Tudo em `core/domain/rbac.ts`, com teste em `rbac.test.ts`.

- **GroupRole** (`owner > admin > member > viewer`) — que tipo de pessoa é no
  grupo. Viaja na custom claim `groupRole`.
- **Área × nível** — a camada fina. Nove áreas (`AREAS`, espelhando a barra
  lateral) e três níveis (`nenhum`/`ver`/`editar`). O papel define o padrão;
  a claim `perm` carrega **só os desvios**, porque custom claim tem teto de
  1000 bytes por usuária.

Duas travas não se configuram, e as duas existem para o mesmo fim — que sempre
haja alguém capaz de destravar o sistema:

1. `owner` alcança tudo, sempre. Qualquer ajuste em contrário é ignorado.
2. Ninguém abaixo de `admin` chega a `editar` em Ajustes — editar Ajustes é
   conceder acesso, e conceder acesso a si mesma é escalar privilégio.

`SessionUser.permissoes` já vem resolvido (padrão + desvios + travas): quem
consome não sabe que existe claim, e não há um segundo lugar onde alguém possa
esquecer de aplicar a trava.

#### O eixo administrativo, e por que não virou uma décima área

`podeVerAdministrativo(papel)` — régua `admin` — governa **contrato, valores de
contrato, comissão, chave PIX e dados bancários**. Área responde "que telas esta
pessoa alcança"; isto responde "o que ela vê **dentro** de uma tela que ela
alcança". A ficha da cidade é a mesma ficha, com ou sem a aba Contrato.

Não virou área porque `NAV_ITEMS` é **derivado** de `AREAS` (`sidebar.tsx`): uma
décima área criaria um item de menu apontando para rota que não existe.

O que ele mudou, em 2026-09-04:

| | Antes | Depois |
|---|---|---|
| Aba Contrato na ficha | visível a todos | só `owner`/`admin` |
| Ler `contratos` | **qualquer pessoa do grupo** | eixo, na regra |
| Criar/alterar contrato | `member` podia (nasce com `editar` em cidades) | eixo, na regra |
| Ler `commission*` | qualquer pessoa do grupo | eixo, na regra |
| PIX, banco e comissão em Pessoas | visíveis | escondidos na tela |

> **PIX e dados bancários só estão escondidos na tela, e isso é limitação do
> Firestore.** Eles são campos do documento de `collaborators`, e regra de
> segurança concede ou nega o **documento inteiro** — não há como esconder campo
> na leitura. Fechar de verdade exige movê-los para uma subcoleção própria, com
> migração dos cadastros existentes. Contrato e comissão, que são coleções
> separadas, ficaram fechados de verdade.

#### Apagar é só da dona

`podeApagarDefinitivamente(papel)` exige **`owner`** — nem a administradora. É a
única trava mais dura que `admin` no projeto, e a razão é outra: as demais
perguntam *quem opera*, esta pergunta *quem destrói*. Apagar um documento remove
o binário do Storage e o registro do Firestore; não há lixeira e auditoria não
recupera arquivo.

Antes, a autora do upload apagava o próprio documento. Parecia justo e é o
caminho pelo qual se perde arquivo numa equipe: quem subiu por engano apaga meia
hora depois o que já virou anexo de processo, e ninguém percebe porque quem
apagou tinha direito. O corolário aceito é que a dona vira gargalo de limpeza.

Os dois eixos têm **nome próprio** ao lado de `podeAdministrarAcessos` e
`podeAdministrarSistemas` pelo mesmo motivo daqueles: são poderes distintos que
hoje calham de exigir papéis parecidos, e fundi-los faria afrouxar um afrouxar
os outros sem ninguém perceber.

A barra lateral é **derivada** de `AREAS` — área nova sem ícone não compila, e
item de menu sem regra de permissão deixou de ser possível. Esconder o item é
conveniência; a guarda que vale é a de `app/(sync)/layout.tsx`, que confere
`areaDaRota(pathname)` contra as permissões.

> **CompanyRole** (`director > manager > coordinator > analyst > operator`) e
> **ModulePermission** aparecem em documento antigo e **não existem no código**.
> Não há tela nem rota que os leia.

### O que NÃO está implementado
- Módulos: Terceirização, Formação, Atas, Tecnologia, RH, Financeiro — existem
  como chaves no `moduleCatalog` (a tela `/modulos` as exibe), sem rota nem tela
- Testes de ponta a ponta na suíte (ela é de unidade/integração: 1088 testes,
  Vitest). O caminho ponta a ponta existe fora dela, no smoke test — seção 7.1
- **Staging separado de produção** — o deploy da `main` vai direto ao ar
- Monitoramento de APM / tracing (Sentry, Axiom). O que existe é erro
  agrupado no Cloud Error Reporting — seção 7.2. Falta: alerta configurado
  (o Error Reporting captura, mas ninguém é notificado), métrica de latência,
  e o log estruturado nas rotas que não são de geração de relatório

---

## 10. App desktop (Electron)

Uma janela sobre **o mesmo servidor** que roda no Cloud Run. Não há segunda
interface nem segunda API: o `next.config.ts` já emite `output: "standalone"`,
e o que muda é apenas quem hospeda o processo.

### Por que existe

Porque a máquina do consultor emite relatório melhor que o datacenter. Medido
em 2026-07-31, mesmo município e mesmo código: **19 fontes vivas localmente
contra 17 em produção**. O Portal da Transparência devolve 502/504 para o Cloud
Run e responde a uma conexão comum. Somam-se o teto de 900s por requisição e o
cold start de quem abre o app na frente do secretário.

Os dois caminhos convivem: a nuvem continua sendo o deploy da `main`.

### macOS e Windows

O app nasceu no macOS e roda nos dois desde 2026-08-04, com o **mesmo código**:
não há pasta por plataforma nem build condicional. O que existe são quatro
pontos onde o sistema operacional é consultado, todos comentados no lugar:

| Onde | O que muda |
|---|---|
| `desktop/ambiente.js` | Quais variáveis de sistema entram na lista branca |
| `desktop/menu.js` | O primeiro menu — "Global Sync" no macOS, "Arquivo" no Windows — e os papéis `hide`/`unhide`, que só o macOS implementa |
| `scripts/desktop/gerar-icones.mjs` | O `.icns` só sai no macOS; `.ico` e `.png` saem em qualquer lugar |
| `scripts/desktop/credenciais-locais.mjs` | Onde fica o `credenciais.env` |

A lista branca é o ponto que mais custou. Montada com `PATH`, `HOME` e `TMPDIR`,
ela produzia um app que subia no Mac e não subia aqui: `HOME`/`TMPDIR` não
existem no Windows, e **sem `SystemRoot` o Chromium do Playwright não chega a
iniciar**. A regra continua a mesma — o ambiente do filho é montado do zero, e
credencial herdada não passa. `desktop/ambiente.test.ts` cobre as duas
plataformas rodando em qualquer uma das duas.

### Arquitetura do pacote

| Parte | Conteúdo |
|---|---|
| `app.asar` | Só `desktop/*.js` — o processo principal. `node_modules` fica de fora |
| `resources/servidor` | O `.next/standalone` (675 MB), fora do asar: o servidor abre arquivos por caminho real |
| `resources/chromium` | O Chromium do Playwright (685 MB), **nas duas variantes**. Sem ele o app abre e só quebra na primeira emissão |

Sobre as duas variantes: `chromium.executablePath()` devolve o Chromium
completo, mas `chromium.launch({ headless: true })` — o padrão, e o que os 14
geradores usam — executa o `chromium_headless_shell`. Embarcar só o primeiro
produz um app que abre, navega e falha na emissão com *"Executable doesn't
exist"*. É o mesmo conjunto que `npx playwright install chromium` põe na imagem
de produção, e igualar os dois evita diferença de renderização entre o PDF daqui
e o da nuvem.

**Só a versão em uso, e não tudo que o cache guarda.** O Playwright não apaga a
versão antiga ao atualizar, e varrer a pasta por padrão embarcava as duas —
meio giga de Chromium que o app nunca abriria. O número sai do executável que o
Playwright instalado escolhe, então acompanha a atualização sozinho.

| Arquivo | Papel |
|---|---|
| `desktop/main.js` | Janela, downloads, links externos, instância única |
| `desktop/servidor.js` | Sobe o standalone em `127.0.0.1` e espera `/api/health` |
| `desktop/porta.js` | Escolhe a porta: a **preferida (51737)**, ou uma efêmera se ela estiver ocupada |

**A porta deixou de ser efêmera pura, e o motivo é a sessão.** A origem do
browser inclui a porta, e é a origem que separa o `IndexedDB` onde o Firebase
Auth grava quem está logado — porta nova a cada abertura significava
armazenamento novo a cada abertura, e o app pedia a senha todo dia por mais que
a configuração dissesse "manter sessão ativa". Hoje tenta a 51737 e só cai para
a efêmera se ela estiver ocupada (o `listen` é de verdade, então colisão vira
fallback e nunca `EADDRINUSE` na cara do usuário). **Trocar esse número desloga
todo mundo uma vez.** O caminho de exceção é coberto por `desktop/porta.test.ts`.

A espera por `/api/health` é **paciente de propósito**: 15s por tentativa, e não
2s. A primeira requisição custa 0,2s num servidor solto e passa de 2s dentro do
`utilityProcess`, porque concorre com o Electron abrindo a janela e com o Node
carregando 675 MB de módulo pela primeira vez. Pior: a tentativa abortada não
cancela o trabalho do servidor, então sondar de novo a cada 250ms empilhava
requisições disputando a mesma CPU — numa máquina ocupada virava
congestionamento que não saía sozinho, e o app desistia com "o servidor não
subiu" com o servidor no ar o tempo todo.

O servidor sobe por `utilityProcess.fork`, **não** por `child_process.spawn`.
Fazer `spawn(process.execPath, [server])` com `ELECTRON_RUN_AS_NODE=1` funciona,
mas o macOS registra esse filho no LaunchServices e **um segundo ícone aparece
no Dock** — com o nome "Global Sync" e a arte genérica de executável Unix, que
mostra a palavra `exec`. Do lado do usuário parece que o app abriu duas vezes,
uma delas quebrada. `utilityProcess` é a API feita para isso: filho Node, sem
registro no Dock, mesmo V8 da janela, sem runtime separado embarcado.
| `desktop/ambiente.js` | Monta o ambiente do filho a partir de uma **lista branca** |
| `desktop/menu.js` | Menu nativo em português |
| `scripts/desktop/preparar-servidor.mjs` | Completa o standalone e tira os segredos de dentro |
| `scripts/desktop/gerar-icones.mjs` | `.icns`/`.ico` a partir de `public/global-sync-icon.png`. Quem redimensiona é o **Chromium do Playwright** — já é dependência do projeto e reamostra igual nos três sistemas, ao contrário do `sips`, que só existe no macOS e fazia o empacotamento morrer na linha 1 fora dele |
| `scripts/desktop/credenciais-locais.mjs` | Leva as chaves do `.env.local` para o arquivo que o app lê |

### Credenciais — fora do pacote, sempre

O caminho é o `app.getPath("userData")` de cada sistema:

    macOS    ~/Library/Application Support/Global Sync/credenciais.env
    Windows  %APPDATA%\Global Sync\credenciais.env

O menu **Credenciais…** (em "Global Sync" no macOS, em "Arquivo" no Windows)
cria o gabarito e abre. `npm run desktop:credenciais` preenche a partir do
`.env.local` — preferível a copiar à mão, porque a service account tem 2.348
caracteres numa linha só e um editor que quebre linha produz 401 em toda rota.

Ficam fora por dois motivos. O `next build` copia todo `.env*` para dentro do
standalone, e um `.app` é um diretório que qualquer um descompacta — sairia com
a service account do Firebase, que é acesso administrativo ao Firestore. E o
`.env` local define `NODE_TLS_REJECT_UNAUTHORIZED=0`, que desliga a verificação
de certificado do processo **inteiro**; o `preparar-servidor.mjs` apaga esses
arquivos e o `ambiente.js` só deixa passar o que está na lista.

### A lista que não pode divergir

`COMPLEMENTOS` em `preparar-servidor.mjs` é **a mesma lista das linhas 68–99 do
`Dockerfile`**: o que o rastreamento do Next não enxerga porque é aberto por
caminho em tempo de execução. Item acrescentado num lugar e esquecido no outro
faz o app divergir da nuvem numa funcionalidade só, em silêncio — foi assim que
o `playwright-core` chegou sem `browsers.json` e nenhum PDF saía.

### Comandos

```bash
npm run desktop:preparar    # build + completa o standalone + embarca o Chromium
npm run desktop             # abre em desenvolvimento (usa o .env.local)
npm run desktop:credenciais # leva as chaves do .env.local para o app instalado
npm run desktop:empacotar   # ícones + preparar + electron-builder → dist-desktop/
```

O `desktop:preparar` chama o `next build` com `--max-old-space-size=8192` em vez
do `npm run build`. É a única diferença em relação ao build da nuvem, e é só
teto de heap: com o padrão de 4 GB a checagem de TypeScript estoura numa máquina
de 16 GB. O `Dockerfile` fixa 4096 e passa porque lá não há mais nada rodando.

No Windows a saída é `dist-desktop/Global-Sync-<versão>-instalador.exe` (436 MB)
— NSIS com escolha de pasta, instalação no perfil do usuário e sem UAC. Para
apenas rodar sem instalar, `dist-desktop/win-unpacked/Global Sync.exe` já é o
app pronto.

### O que falta

- **Assinatura.** Construído e aberto na própria máquina, o app roda sem atrito
  nos dois sistemas. Enviado para outra pessoa, um `.dmg` esbarra no Gatekeeper
  e o `.exe` no SmartScreen ("aplicativo não reconhecido") — o instalador
  funciona depois de "Mais informações → Executar assim mesmo", mas isso é
  atrito na frente de quem recebe
- **Atualização automática.** Hoje uma versão nova exige reinstalar
- **Python.** As 3 rotas que usam ReportLab (`levantamento-fundeb` pdf e
  autônomo, e slides) dependem do Python do sistema; o pacote não o embarca. Não é
  regressão — `reportlab` também não está instalado nesta máquina
- **Ícone em alta.** A fonte tem 298×300. O dock e a barra de tarefas ficam
  nítidos; a variante de 1024 sai interpolada. Um export maior da marca resolve
  sem tocar em código

---

## 11. Acessos (`/ajustes` › aba Acessos)

Quem entra no Sync e até onde vai. Aba visível só para `owner`/`admin`, em
`core/components/ajustes/acessos.tsx`, servida por `app/api/acessos/`.

**São duas portas para a mesma sala.** Ajustes › Acessos olha o grupo inteiro
("quem entra aqui?"); a aba **Acesso ao sistema** na ficha de Pessoas olha uma
pessoa só ("esta que acabei de cadastrar, entra? até onde?") —
`core/components/acessos/acesso-da-pessoa.tsx`. As duas chamam as mesmas rotas,
compartilham a chave `["acessos"]` do TanStack Query (conceder de um lado
atualiza o outro) e **usam a mesma `GradeDePermissoes`**, em
`core/components/acessos/`. A grade mora fora das duas telas de propósito: uma
segunda cópia seria uma segunda chance de deixar de aplicar a trava de Ajustes
num refactor, e a que esquecesse viraria caminho de escalar privilégio.

O elo entre os dois mundos é o **e-mail** — `collaborators` é documento do
Firestore, a conta é registro do Auth, e não há chave estrangeira ligando os
dois. Trocar o e-mail da ficha desfaz o vínculo aparente e deixa o acesso antigo
de pé com o e-mail velho; por isso o painel diz, na tela, qual e-mail está
consultando.

| Rota | Método | O que faz |
|---|---|---|
| `/api/acessos` | GET | Lista as usuárias do grupo |
| `/api/acessos` | POST | Cria ou vincula por e-mail e devolve o link de senha |
| `/api/acessos/[uid]` | PATCH | Papel, permissões e situação (ativa/desativada) |
| `/api/acessos/[uid]` | POST | Gera novo link de definição de senha |

Regras puras e testadas em `core/lib/acessos.ts`. Três coisas para não quebrar:

1. **`setCustomUserClaims` substitui o objeto inteiro.** O Auth é um só do
   projeto `globalconsultorias`, compartilhado com os outros produtos Global —
   gravar `{groupId, groupRole}` direto apagaria a claim que a mesma pessoa usa
   no outro sistema, e o estrago só apareceria no dia em que ela tentasse
   entrar lá. Toda escrita passa por `mesclarClaims()`.
2. **Conta preexistente não tem a senha tocada.** Provisionar procura por
   e-mail antes de criar; se acha, vincula.
3. **Senha não passa pelo sistema.** A conta nasce sem senha e a rota devolve
   um link do Firebase para a própria pessoa definir a dela. Não existe rota
   que grave senha — nem a administradora nem o servidor chegam a vê-la.

Claim nova só vale no **próximo token**: a pessoa precisa entrar de novo. A
tela diz isso; sem esse aviso, parece que a mudança não pegou.

---

## 12. Console de sistemas (`/sistemas`)

Administra **os outros produtos Global** a partir do Sync. Chegou no commit
`2c572ea`, vindo da máquina Windows — até então esta seção descrevia um plano
como se fosse código, e nada dela existia no repositório.

**Acessos e Sistemas não são a mesma coisa.** Acessos (seção 11) governa quem
entra **no Sync**; Sistemas governa contas e prefeituras **de outros produtos**,
escrevendo no banco deles pelo Admin SDK. Por isso as duas guardas têm nomes
próprios em `core/domain/rbac.ts` — `podeAdministrarAcessos` e
`podeAdministrarSistemas` — mesmo tendo hoje a mesma régua (`admin`): fundir os
dois faria afrouxar um afrouxar o outro sem ninguém notar.

`sistemas` também é uma **área** do catálogo de permissões, e a mais dura de
todas: abaixo de `admin` ela é forçada a `nenhum`, sem nível intermediário. Não
existe "ver" seguro numa tela que lista contas de outro produto.

### Confirmado ao vivo em 2026-08-05

Sonda somente-leitura com a service account do próprio Sync, contra o projeto
`globalconsultorias`:

| O que | Situação |
|---|---|
| Banco nomeado `globaledu` | **Existe** e é alcançável — `getFirestore(app, "globaledu")` |
| Coleção `users` nele | **Existe**, com `ativo, createdAt, email, nome, role, tenantIds, updatedAt` — bate com o dialeto declarado no catálogo |
| Coleção `tenants` nele | **Vazia, e nem aparece na listagem** — nenhuma prefeitura foi cadastrada ainda |

Consequência: o lado de **usuários** está validado contra dado real; o lado de
**prefeituras** ainda não. O primeiro cadastro pelo console vai criar o primeiro
documento que já existiu em `tenants` — e nada garante ainda que o GlobalEdu lê
essa coleção com esse nome. Conferir do lado dele antes de cadastrar em série.

> **Não confundir com `integra-edu-sr` ("Educa Serra").** É outro produto, de
> outro projeto Firebase (`opus-sec`), cujas rules autorizam por **documento**
> (`get(/users/$(uid)).data.perfil`) e não por claim. Ele **não** está no
> catálogo de sistemas e não é administrável por este console.

### Por que aqui

Todos os produtos Global vivem no projeto Firebase `globalconsultorias`, cada um
no seu **banco nomeado**. O servidor do Sync já tem service account desse
projeto, então alcança qualquer um deles direto — `getFirestore(app, "globaledu")`.
Não há API entre produtos nem troca de token.

E provisionar usuário **exige o Admin SDK**: as rules do GlobalEdu só autorizam
escrita em `users/{uid}` para quem já é `global_admin`, e nenhum Web SDK fura
isso. Um console em SPA precisaria de um backend só para essa parte.

### Cadastro de prefeitura

Digitar o nome basta. A escolha na lista do IBGE traz código, UF e região, e o
dossiê preenche população, prefeito, Censo Escolar da rede municipal e IDEB —
tudo de `data/*.json`, sem chamada de rede. O Censo vai gravado no tenant como
linha de base da implantação. Regra em `core/lib/municipios-dossie.ts`:
indicador que exija API viva não entra no cadastro.

### Somar um produto ao console

Uma entrada em `CATALOGO_DE_SISTEMAS`, em `core/domain/sistemas.ts`. A entrada
declara o *dialeto* do produto — coleções, nomes de campo e chaves de claim — e
as telas e rotas passam a atendê-lo sem mais nenhuma alteração.

### Três coisas para não quebrar

1. **O Auth é um só do projeto**, e `setCustomUserClaims` **substitui** o objeto
   inteiro. Toda escrita de claim passa por `mesclarClaims()`, senão provisionar
   alguém no GlobalEdu apaga o `groupId`/`groupRole` dele aqui. Corolário: as
   chaves de claim não podem colidir entre produtos do catálogo.
2. **Conta preexistente não tem a senha tocada.** Provisionar procura por e-mail
   antes de criar; se acha, vincula.
3. **Documento e claim divergem em silêncio** — as rules leem o token, não o
   Firestore. A listagem cruza os dois e oferece ressincronizar.

### Permissão

`podeAdministrarSistemas()` em `core/domain/rbac.ts` exige `admin` ou `owner`.
A guarda que vale é a das rotas (`core/lib/sistemas-http.ts`); esconder o item
da barra lateral é conveniência.

<!-- code-review-graph MCP tools -->
## MCP Tools: code-review-graph

**IMPORTANT: This project has a knowledge graph. ALWAYS use the
code-review-graph MCP tools BEFORE using Grep/Glob/Read to explore
the codebase.** The graph is faster, cheaper (fewer tokens), and gives
you structural context (callers, dependents, test coverage) that file
scanning cannot.

### When to use graph tools FIRST

- **Exploring code**: `semantic_search_nodes_tool` or `query_graph_tool` instead of Grep
- **Understanding impact**: `get_impact_radius_tool` instead of manually tracing imports
- **Code review**: `detect_changes_tool` + `get_review_context_tool` instead of reading entire files
- **Finding relationships**: `query_graph_tool` with callers_of/callees_of/imports_of/tests_for
- **Architecture questions**: `get_architecture_overview_tool` + `list_communities_tool`

Fall back to Grep/Glob/Read **only** when the graph doesn't cover what you need.

### Key Tools

| Tool | Use when |
| ------ | ---------- |
| `detect_changes_tool` | Reviewing code changes — gives risk-scored analysis |
| `get_review_context_tool` | Need source snippets for review — token-efficient |
| `get_impact_radius_tool` | Understanding blast radius of a change |
| `get_affected_flows_tool` | Finding which execution paths are impacted |
| `query_graph_tool` | Tracing callers, callees, imports, tests, dependencies |
| `semantic_search_nodes_tool` | Finding functions/classes by name or keyword |
| `get_architecture_overview_tool` | Understanding high-level codebase structure |
| `refactor_tool` | Planning renames, finding dead code |

### Workflow

1. The graph auto-updates on file changes (via hooks).
2. Use `detect_changes_tool` for code review.
3. Use `get_affected_flows_tool` to understand impact.
4. Use `query_graph_tool` pattern="tests_for" to check coverage.

---

## 13. Linha do tempo da cidade

O que aconteceu num município, em ordem, e quem fez. É a aba de entrada de
`/cidades/[cityId]` — quem abre uma cidade quer saber o que se passou nela, não
editar o funil.

| Onde | O quê |
|---|---|
| `core/domain/cidade-eventos.ts` | Tipos e regras puras, cobertas por teste |
| `core/lib/city-events-firestore.ts` | Leitura e escrita da subcoleção |
| `app/(sync)/cidades/[cityId]/_components/linha-do-tempo.tsx` | A tela |

### Um tipo só, e não cinco

Reunião, visita, ligação, relatório de campo, documento anexado, etapa concluída,
projeto aberto ou encerrado, e nota são **tipos** de acontecimento, não seções. Cinco coleções separadas
dariam cinco abas, e ninguém entende uma cidade abrindo cinco lugares — que é o
que este app existe para resolver.

### Compromisso e acontecimento são o mesmo documento

A reunião marcada para quinta é o mesmo registro que, na sexta, tem o relato
dentro: muda o `estado` (`marcado` → `realizado`), não a identidade.

Modelar como duas entidades ("agendamentos" e "registros") parece mais arrumado
e **perde a única pergunta que uma equipe faz**: *o que foi marcado e ficou sem
desfecho*. Com entidades separadas, a reunião que não aconteceu não vira nada —
some. `estaPendente()` é essa pergunta, e é uma linha porque o modelo a permite.

Corolário no formulário: ligação, nota e relatório de campo **nunca** nascem
`marcado`, porque se registram depois de acontecer — nasceriam pendentes no
instante seguinte ao de serem escritos.

### Três travas

1. **Só o autor edita, e isso é regra do Firestore.** Esconder o botão é
   conveniência; o que impede reescrever o registro de outra pessoa é
   `resource.data.autorUid == request.auth.uid || isAdmin()`. A autoria não se
   transfere nem quando um admin corrige o texto.
2. **`delete` é `false` para todo mundo.** Acontecimento registrado é fato, e
   apagar fato de uma base compartilhada é pior que corrigi-lo. Cancelar é um
   estado do próprio evento.
3. **Comentar mexe no contador do evento alheio.** A regra abre exceção para
   isso com `diff().affectedKeys().hasOnly(['comentarios'])` — sem ela, quem
   comentasse levava "permissão negada", e a mensagem culparia a pessoa por um
   erro de modelagem.

### Cadastrar um município enfileira o acervo inteiro

`ensureCity` cria a cidade e a tela enfileira os **dezesseis** documentos do
catálogo. A fila é sequencial e sobrevive a fechar a janela, então acontece por
trás: quem cadastrou já cai na ficha e os PDFs vão chegando.

Duas travas que não são detalhe:

1. **Readicionar não reemite.** `ensureCity` é idempotente e não conta se criou
   ou reencontrou, então a tela confere antes pelo código IBGE. Sem isso,
   readicionar um município gastaria meia hora de chamadas às fontes de governo
   para produzir cópias do que já existe.
2. **Sem código IBGE, avisa.** Todo documento é montado a partir dele.

> O comentário em `documentos-emissiveis.ts` defende o contrário — enfileirar só
> os quatro de sempre, deixando os oito dossiês de fora, porque cada um consulta
> as fontes vivas por conta própria. Foi decisão do dono passar a enfileirar
> tudo (2026-08-13). Voltar atrás é trocar `DOCUMENTOS` por `RELATORIOS_PADRAO`
> em `app/(sync)/cidades/page.tsx`.

### Responsável, e a coluna que mostra quem parou

O cadastro pergunta **quem responde pelo município** (`collaboratorId` +
`collaboratorName`, copiado para a carteira não fazer uma leitura por linha).
Cidade sem responsável aparece na carteira em cor de alerta: num app cujo
propósito é a equipe se entender, cidade sem dono é cidade que ninguém sabe se
está sendo trabalhada.

A coluna **última atividade** mostra "há 3 dias", não uma data — a pergunta é
*qual cidade está parada*, e ninguém subtrai datas de cabeça varrendo vinte
linhas. A partir de duas semanas o texto fica em cor de alerta.

Para isso funcionar, **`createCityEvent` carimba `lastActivityAt` da cidade no
mesmo lote**. Antes só o pipeline o atualizava: uma cidade com reunião ontem e
estágio intocado há um mês apareceria como abandonada, e a coluna mentiria
justamente sobre os municípios em que a equipe mais trabalha.

O cadastro também pergunta **início da implantação** — só a partir do estágio
contratual, porque antes não há implantação para datar. Ele vira `implantacaoInicio`
e chega preenchido no diálogo que semeia o cronograma: quem assinou em março e
cria o cronograma em agosto não lembra o dia, e o que se lembra em vez de
consultar vira cronograma inteiro cinco meses fora do lugar.

**Receita estimada e próximo passo comercial só aparecem para quem tem
Pipeline.** Cadastrar um município é exatamente o momento em que a consultora
está com o notebook virado para o gestor.

### Panorama — o retrato que se desenha sozinho

A aba "Visão geral" (um formulário de pipeline com três contadores ao lado) deu
lugar ao **Panorama**: identidade do município, implantação em fluxo, matrícula
da rede, série do IDEB, movimento da equipe e acervo.
`_components/panorama.tsx`, servido por `/api/municipios/[codigoIbge]/panorama`.

**Por que não é um canvas livre.** A ideia original era um quadro de caixas
arrastáveis por cidade. Descartada por duas razões que valem mais que o esforço
de construí-lo: um canvas **começa vazio em toda cidade da carteira** e precisa
de alguém para desenhá-lo município por município — na segunda semana são duas
cidades bonitas e dezoito em branco; e cada pessoa arruma as caixas do seu jeito,
o que destrói a comparação entre cidades e a pergunta que atravessa a carteira
("quais estão atrasadas?"). Canvas guarda desenho, não responde pergunta.

O que sobrou da intuição de fluxograma tem casa legítima: **o cronograma já é um
fluxo**, e `_components/fluxo-do-cronograma.tsx` o desenha com a posição vindo da
ordem das etapas e a cor vindo do estado real — ninguém arruma nada.

**A rota não vai à rede.** Tudo sai dos JSON de `data/` (IBGE, TSE, INEP, IDEB).
Fonte viva é para relatório emitido, não para tela que fica aberta o dia inteiro
— e o painel abre na frente do secretário, onde meia dúzia de "N/D" custa caro.

**Gráficos são próprios, e isso é exceção declarada.** Ver
`core/components/graficos/README.md`: o Ant não tem gráfico, o pacote da casa
carrega o AntV inteiro, e a seção 7 deste arquivo documenta produção parada três
dias por memória de build. São quatro tipos de gráfico; a biblioteca custaria a
folga recuperada. Tudo por `theme.useToken()`, sem hexadecimal.

Duas decisões de leitura embutidas nos gráficos: a barra escala pelo **maior
valor**, não pela soma (senão as fatias pequenas somem contra a margem), e a
série do IDEB **não começa no zero** (numa faixa de 3,9 a 4,8 a régua de 0 a 10
achata a evolução que o gráfico existe para mostrar).

### A ficha FUNDEB e as três projeções

O levantamento arquiva **três leituras do mesmo município**, e confundi-las foi
a causa de "a ficha não bate com o relatório". Medido na emissão de Nossa
Senhora do Livramento (5106109, exercício 2026):

| Bloco | Ganho | Multiplicador | Natureza |
|---|---|---|---|
| `projecaoRecuperavel` | R$ 300.651,13 (+1,52%) | 1,02 | só o que as bases já evidenciam |
| `projecaoComercial` | R$ 14.789.005,01 (+75%) | 1,75 | teto de benchmark interno |
| `upsideCondicionado` | R$ 14.488.353,88 (+73,48%) | — | depende de validação documental |

Não é divergência de cálculo: são perguntas diferentes. A ficha mostrava só a
recuperável, **sem dizer qual era**, enquanto o relatório e a proposta lideram
pela comercial — daí a impressão de número errado.

> **A tabela acima é de relatório arquivado antes de 2026-11-11.** Desde então
> a projeção é composta (`natureza: "composta"`, seção 5): `projecaoRecuperavel`
> é só a lacuna de declaração apurada, `projecaoComercial` é a soma das
> parcelas e `upsideCondicionado` é a diferença. A ficha troca os rótulos pela
> natureza, porque os dois tipos convivem no arquivo.

Hoje as duas aparecem, cada uma com a `ressalva` que o próprio JSON carrega. A
do benchmark não é decorativa: *"não deve ser tratado como ganho recuperável sem
validação documental"* é exatamente a frase que falta numa reunião, e é esse o
número que vai para a conversa de proposta.

**VAAF e VAAT zerados são fato, não defeito de leitura.** Muitos municípios só
recebem VAAR; o JSON registra a ressalva ("tratados como potencial condicionado,
sem monetização direta"). Zero aqui é dado.

### Um relatório por vez, e o painel certo para cada um

A aba lia **qualquer** relatório com JSON arquivado usando o gabarito do
levantamento. Um dossiê lido assim não dá erro — dá VAAF e VAAT em R$ 0,00
porque esses campos não existem nele, e "Não informado" na identificação
inteira. Número plausível e errado numa tela que sustenta proposta é pior que
tela vazia.

Duas perguntas separadas, em `modules/cidades/ficha-fundeb.ts` com teste:
*qual relatório abrir* (qualquer um — o Raio-X e os dossiês guardam dezenas de
blocos que só existiam no PDF) e *se o painel FUNDEB aparece* (só
`diagnostico_fundeb`). O título e o seletor nomeiam o relatório aberto.

> **As rotas de geração não exigem sessão.** É o que permite ao smoke test
> emitir, e o que permitiu diagnosticar isto por fora: um `POST` em
> `/api/modulos/levantamento-fundeb/pdf?tipo=levantamento` com
> `response_format: "bundle"` devolve o mesmo JSON que vai para o arquivo.

### Acervo: emitir, arquivar e comentar no mesmo lugar

A aba "Levantamento FUNDEB" virou **"FUNDEB e documentos"** e ganhou a mesa de
emissão (`_components/documentos-da-cidade.tsx`): os dezesseis documentos do
catálogo, com a data da última emissão de cada um para aquele município e o
botão para emitir. A ficha do último levantamento continua abaixo.

O catálogo saiu de `app/(sync)/modulos/.../_components/documentos.ts` para
`modules/cidades/documentos-emissiveis.ts` — dois lugares o consomem agora, e
`_components` é pasta privada de rota.

**A emissão daqui entra na fila (`useFilaDeEmissao`), nunca dispara direto.**
Cada relatório abre um Chromium no servidor e consulta uma dúzia de fontes
públicas: dois em paralelo competem por memória e multiplicam a chance de a
fonte responder com bloqueio. A fila também sobrevive a fechar a janela.

**Tudo que entra na cidade vira acontecimento.** `registrarArquivoNaLinhaDoTempo`
anota cada documento anexado, com autor, data e link. O título diz o que a
pessoa fez — *"Análise anexada ao Raio-X Municipal"* —, não o nome do arquivo:
quem lê a linha do tempo quer saber que houve uma análise.

**Falha ao anotar não desfaz o upload.** O arquivo já está salvo e íntegro
quando a anotação roda; quem chama trata a falha como aviso. O desequilíbrio é
deliberado nesta direção — evento apontando para arquivo que não subiu seria um
link quebrado no meio do histórico, e perder o trabalho de quem subiu o arquivo
por causa de uma anotação seria pior que a anotação faltar.

**`CityDocument.relatorioId` é o que faz uma análise ser *sobre* algo.** A aba
Relatórios agrupa por ele e mostra, sob cada relatório, o que a equipe anexou.
Sem o campo, o vínculo dependeria de alguém nomear o arquivo direito.

**"Baixar todos" busca e salva um a um**, em vez de abrir as URLs: o navegador
bloqueia a partir da segunda janela, e o usuário ficaria com um PDF e a
impressão de que os outros falharam.

> A **pasta** de documentos da cidade saiu da barra de abas e vive no menu de
> três pontos, com versões e coluna de origem — seção 15. E qualquer arquivo
> listado nesta ficha abre **dentro** do app, não no navegador do sistema.

### Cronograma de implantação

Subcoleção `cities/{id}/etapas`, aba própria na ficha. Modelo padrão em
`core/domain/cronograma.ts`, acesso em `core/lib/city-schedule-firestore.ts`.

**O modelo é semente, não configuração.** As etapas padrão são uma constante do
arquivo, copiadas para a cidade no dia em que a implantação começa. Guardá-las
numa coleção editável pareceria mais flexível e faria mudar o modelo mexer — ou
divergir — do cronograma de cidades que já rodam há meses. Corolário aceito de
propósito: **revisar o modelo não conserta cidade que já começou**; vale para as
próximas.

**O cronograma nasce vazio e a semeadura é um ato.** Semear toda cidade da
carteira encheria de prazos vencidos as que estão só em prospecção. A pessoa diz
quando começou, e os prazos saem dali — dias corridos, todos ajustáveis depois.

**Etapa não tem dono, ao contrário de evento.** Qualquer pessoa da equipe conclui
qualquer etapa: é o estado combinado do trabalho, não registro de autoria. Quem
está na cidade hoje conclui o que a colega marcou semana passada, e isso é o uso
normal. Por isso a regra de `etapas` não tem a trava de autor que `eventos` tem.

**Concluir escreve na linha do tempo, no mesmo lote.** Soltas, a segunda escrita
podia falhar e deixar uma etapa concluída que a linha do tempo desconhece — e é
a linha do tempo que a equipe lê para saber o que andou. É também por isso que
`etapa` é um tipo de evento que ninguém escolhe no formulário: nasce de um fato
do cronograma. Reabrir **não apaga** o evento da conclusão: `delete` é `false`
nos eventos, e voltar a pendente é fato novo, não desaparecimento do anterior.

**Datas em UTC, sempre.** `somarDias` monta `new Date("YYYY-MM-DDT00:00:00Z")`.
Montar em horário local faria um fuso a oeste de Greenwich devolver o dia
anterior na volta para texto — prazo que anda um dia sozinho é defeito que
ninguém reporta e todo mundo desconta da confiança na ferramenta. E `estaAtrasada`
compara com `<`: etapa que vence hoje tem o dia inteiro.

### O bloco comercial sai da tela de quem não tem Pipeline

Estágio, probabilidade e receita estimada dependem de `podeVer(permissoes,
"pipeline")`. Não é zelo abstrato: a consultora abre a cidade na frente do
secretário municipal, girando o notebook na mesa. Amarrar à permissão que já
existe, em vez de criar uma nova, faz com que quem não vê o funil no menu também
não o veja aqui — sem uma segunda regra para alguém esquecer de manter.

### O cache do Firestore passou a ser persistente

`getFirebaseDb()` usa `initializeFirestore` com `persistentLocalCache`, e não
mais `getFirestore()` puro. O motivo é esta seção: a consultora digita o relato
da reunião dentro da prefeitura, sem sinal. Com cache de memória a escrita
morria com o processo, **sem aviso** — e relatório perdido assim não gera
reclamação, gera alguém que nunca mais confia no app.

Duas armadilhas contornadas em `firebase-client.ts`: não há IndexedDB no
servidor (o módulo é importado em Server Components), e `initializeFirestore`
estoura se já houver instância — o que acontece a cada recarga do HMR.

> **Regra nova exige `npm run firebase:regras`.** Coleção sem regra é acesso
> negado por padrão: enquanto o deploy não roda, a linha do tempo lê e escreve
> nada, em produção e no desktop.

---

## 14. Projetos no município (`/cidades/[cityId]` › aba Projetos)

O que a Global abriu dentro de uma cidade: capacitação, projeto, programa,
serviço. Subcoleção `cities/{id}/iniciativas`.

| Onde | O quê |
|---|---|
| `core/domain/cidade-iniciativas.ts` | Tipos, catálogo e regras puras, cobertas por teste |
| `core/lib/city-initiatives-firestore.ts` | Abre, encerra e cumpre a etapa do cronograma |
| `core/lib/tipos-iniciativa-firestore.ts` | Os tipos que a equipe criou, por grupo |
| `_components/projetos-da-cidade.tsx` · `iniciativa-dialog.tsx` | A tela |

### Não é uma segunda linha do tempo — é o fio

`cidade-eventos.ts` abre com o argumento de que cinco coleções dariam cinco abas
e ninguém entende uma cidade abrindo cinco lugares. Ele continua valendo, e é
por isso que a iniciativa **não guarda acontecimento nenhum**: o evento continua
em `eventos` e passa a carregar `iniciativaId`.

A aba Projetos é uma **lente** sobre a linha do tempo que já existe — mesmo
componente `LinhaDoTempo`, mesma `queryKey`, um `where` a mais. Registrar uma
reunião dentro da capacitação aparece na linha do tempo da cidade sem segunda
leitura, e sem que existam dois lugares para procurar a mesma reunião.

É o movimento de `CityDocument.relatorioId` um nível acima: aquele campo
transformou um arquivo solto numa *análise sobre* um relatório; este transforma
seis registros soltos numa *capacitação*.

**A regressão que o teste guarda:** `eventosDaIniciativa(eventos, null)` devolve
**tudo**, inclusive o que nunca teve `iniciativaId`. Uma cidade tem dezenas de
registros anteriores ao campo, e um filtro que o exigisse os faria sumir da tela
em silêncio no dia do deploy — na aba de entrada da ficha.

### Não é etapa de cronograma, mas cumpre uma

O cronograma é o processo de implantação da Global: um por cidade, semeado uma
vez, prazo contado do início. A iniciativa é uma **entrega dentro dele**, pode
haver várias, e nasce quando alguém decide fazê-la.

`MODELO_DE_IMPLANTACAO` já traz `capacitacao` no dia 90. A iniciativa aponta
para uma etapa por `etapaModeloKey`, e **encerrar conclui a etapa no mesmo
lote**. Sem esse elo, a mesma ficha mostraria a capacitação concluída em
Projetos e a etapa pendente em Cronograma — duas telas do mesmo município se
contradizendo, que é pior que não ter nenhuma das duas.

Só **concluir** cumpre. Cancelar é decisão de não fazer, e marcar a etapa por
causa dela seria registrar entrega que não houve.

### Os tipos são do grupo, e a equipe cria os seus

Quatro vêm com o sistema (capacitação, projeto, programa, serviço) e não se
apagam — são o vocabulário comum entre municípios. O `+` no campo Tipo cria
outros, guardados em `tiposDeIniciativa` por `groupId`.

Quatro decisões que não são óbvias:

1. **Do grupo, não da cidade.** "Formação continuada" criado em Juvenília serve
   em São Félix. Por município, a mesma coisa nasceria com nome diferente em
   cada uma e *"quantas capacitações fizemos este ano?"* deixaria de ter
   resposta.
2. **Coleção própria, e não `workspace_settings`.** Lá a escrita exige
   `isAdmin()`, e quem precisa de um tipo novo é a colaboradora montando o
   projeto na prefeitura. Um "+" que responde "permissão negada" para a pessoa a
   quem ele foi feito é pior que não ter o "+". A régua aqui é a área `cidades`.
3. **A chave é derivada do rótulo** (`chaveDoTipo`), sem acento nem espaço:
   "Formação Continuada" e "formação continuada " viram a mesma chave, em vez de
   dois tipos que a tela mostra iguais e a base separa. Criar é idempotente.
4. **`definicaoDaIniciativa` nunca estoura.** Chave desconhecida devolve uma
   definição neutra com o próprio nome por rótulo — é o que sustenta apagar um
   tipo: o projeto que o usava continua abrindo. Um `throw` ali derrubaria a aba
   inteira, e projeto antigo não pode sumir porque o vocabulário mudou.

`temFormacao` é o único comportamento que varia entre tipos (carga horária e
formador), e o `+` pergunta isso na criação. `criarIniciativa` recebe o catálogo
porque é ele quem decide — sem passá-lo, o domínio olharia só os quatro do
sistema e descartaria a carga horária que a pessoa acabou de digitar.

### Perfil: consultora

É a tela que ela abre na prefeitura, com o notebook virado para o gestor. Não há
ali receita, comissão nem estágio comercial — nada do eixo administrativo.

---

## 15. Documentos: pasta, versões e o visualizador

### A pasta saiu da barra de abas

Ela não é um lugar por onde se trabalha — é o arquivo. Vive no menu de três
pontos da ficha e abre em gaveta, para ser consultada de dentro de qualquer aba
e fechada sem perder o que estava aberto. `_components/pasta-da-cidade.tsx`.

Mostra **tudo** que tem a cidade, inclusive o que o sistema emitiu. O filtro
`source === "upload"` que existia para evitar contagem dupla com a aba de
Relatórios deu lugar à coluna **Origem**: em vez de esconder o arquivo, a pasta
diz de onde ele veio — o projeto, o relatório que ele analisa, "Emitido" ou
"Avulso". É o que a torna pasta em vez de lista.

### Substituir não apaga

`core/domain/documento-versoes.ts`. Trocar o arquivo manda o anterior para
`versoesAnteriores` **com a URL viva** e sobe `versao`; o arquivo novo vai para
um caminho novo no Storage. Nada é sobrescrito e nada é removido.

O motivo é o uso: a peça vai para processo administrativo. Descobrir em novembro
que a versão protocolada em outubro era a anterior, e não ter mais a anterior, é
perda que nenhum log conserta.

Três travas:

1. **A autoria da versão antiga não se transfere** a quem substituiu. Quem subiu
   a v1 continua sendo quem subiu a v1 — é a história de quem entregou o quê à
   prefeitura.
2. **`caminhoColide`** recusa caminho repetido. `uploadBytes` sobrescreve em
   silêncio, e o histórico apontaria para um objeto que já é a versão nova, com
   a tela jurando que a v1 está lá.
3. Na regra, **versão só anda para frente e o histórico só cresce** — senão
   "substituir" seria porta dos fundos para apagar sem passar por `isOwner()`.

A lista de versões mora **dentro** do documento, e não numa subcoleção: a pasta
abre inteira de uma vez, e subcoleção cobraria uma leitura por documento só para
desenhar o rótulo "v3". Cada versão ocupa poucas centenas de bytes contra o teto
de 1 MB do documento.

### Qualquer arquivo abre dentro do app

`core/components/visualizador-de-arquivo.tsx`, e o gancho
`usar-visualizador.tsx` que seis telas consomem. PDF pelo visor do Chromium,
imagem direto, **DOCX convertido por `mammoth` no próprio navegador**.

A conversão local é escolha, não conveniência: o visualizador do Office e o do
Google são uma linha de código e mandariam contrato e ofício de prefeitura para
servidor de terceiro. A biblioteca entra por `import()` dinâmico — só baixa para
quem abre um DOCX. A saída passa por `neutralizar()` antes de entrar na página:
o mammoth não repassa marcação do autor, mas monta `<a href>` a partir do
hiperlink do documento, e `javascript:` atravessa a conversão intacto.

XLSX, ZIP e `.doc` antigo caem num aviso que **nomeia a extensão** — "Arquivo
ZIP não abre aqui dentro". Por isso a extensão aparece como etiqueta ao lado do
nome em toda listagem: o título é escrito por quem sobe o arquivo, e
"Certificado da capacitação" não diz se o que está lá dentro é DOCX ou ZIP.

> **O gancho existe para o link não voltar a divergir.** Arquivo aparece em seis
> telas; cada uma com o próprio `useState` do visor seriam seis chances de
> alguém acrescentar um `<a href>` e recriar o comportamento antigo — o arquivo
> baixando em vez de abrir, ou saindo do Sync para o navegador do sistema no
> meio de uma reunião.

### CORS do bucket — sem ele, `fetch` de arquivo falha em silêncio

O bucket `globalconsultorias.firebasestorage.app` **não tinha CORS** até
2026-09-04. Liberado para as origens do Sync (`globalsync.web.app`, o
`.firebaseapp.com`, o host do Cloud Run, `localhost:3100` e `127.0.0.1:51737` do
desktop), só `GET` e `HEAD`.

**O sintoma engana:** o `<iframe>` do visor de PDF não passa por CORS, então PDF
sempre pareceu funcionar. Só quebra o que usa `fetch`/XHR — a conversão de DOCX
e o download com nome certo, que caía no `catch` e abria uma aba (defeito antigo
que ninguém tinha diagnosticado).

A configuração **não está no git**: é estado do GCP. Conferir com
`gcloud storage buckets describe gs://... --format=json` e olhar `cors_config`;
`null` significa bloqueado. Origem nova (domínio próprio, outra porta do
desktop) exige `gcloud storage buckets update --cors-file=...`.
