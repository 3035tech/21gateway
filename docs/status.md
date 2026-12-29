# Estado da implementação

Atualização em 29/12/2026: lotes de despacho simultâneos por credencial. A migração 034 troca o índice único parcial `sms_dispatch_one_open_account_idx` (que forçava exatamente um lote aberto por credencial) por um índice simples `sms_dispatch_open_batches_idx` na mesma predicate parcial; o `Prepare()` em `DispatchBatches` passa a usar `COUNT < r.concurrency` em vez de `NOT EXISTS`. Com o padrão de `SMS_DISPATCH_WORKERS=8` e uma credencial por empresa, o pipeline abre até oito lotes simultâneos por credencial, multiplicando a vazão de despacho para a Zoug por um fator de até oito. Um `pg_advisory_xact_lock` por credencial dentro da transação de `Prepare()` garante que a contagem e a criação do lote sejam atômicas, sem condição de corrida. Aplicar a migração 034 antes do binário novo; rollback consiste em recriar o índice único e restaurar o `NOT EXISTS` no código. O script `ops/postman/run-scheduled-5k.sh` foi adicionado para executar o cenário agendado de 5 k mensagens pela linha de comando via Newman, sem abrir o Postman; o guard de sandbox nas coleções foi corrigido para usar `pm.environment.get()` em vez de `pm.variables.get()` e substituir `new URL()` (ausente no sandbox Newman) por uma extração por `split`. `go test -race ./...`, `go vet ./...` e `go build ./...` passaram sem banco real. Sem SMS real enviado.

Atualização em 28/12/2026: cache de credencial em processo com TTL de 10 s adicionado em `AuthService`. O Argon2id demora ~50–100 ms por verificação e o semáforo `MaxConcurrentPasswordChecks=4` limita a autenticação a ~40–80 req/s; o cache elimina esse teto para clientes que reutilizam o mesmo par usuário/senha durante a janela. A chave do cache é SHA-256(username+`\x00`+password), de modo que qualquer troca de senha invalida automaticamente a entrada. Acertos de cache ainda verificam `ValidAt` e o status ativo da empresa antes de responder, portanto credenciais expiradas ou empresas bloqueadas têm efeito dentro de no máximo 10 s. O check de bloqueio por conta (`Blocked`) continua sendo executado a cada requisição, independentemente do cache. `go test -race ./...` cobre o bypass com `TestAuthenticationCacheBypassesRepository`. Sem SMS real enviado.

Atualização em 28/12/2026: escalabilidade do pipeline SMS para lotes de 100 k mensagens. O `sendQueued()` em modo SQS não chama mais `allow()`: a API apenas persiste e enfileira, sem round-trip ao PostgreSQL para controle de envio. O lock global `pg_advisory_xact_lock(210016)` foi substituído por lock por credencial `pg_advisory_xact_lock(credentialID)`, eliminando a serialização entre clientes concorrentes; o orçamento global de mensagens por segundo continua como soft cap sobre a soma de reservas. Três variáveis de ambiente foram adicionadas: `SEND_MESSAGES_PER_SECOND` (padrão 1000), `DB_MAX_OPEN_CONNECTIONS` (padrão 50) e `DB_MAX_IDLE_CONNECTIONS` (padrão 25); `database.Open` agora aceita esses valores. As constantes `DatabaseMaxOpenConnections`/`DatabaseMaxIdleConnections` em `defaults.go` foram atualizadas para 50/25. Validação de configuração e dois novos testes (`TestDatabasePoolConfiguration`, `TestSendRateConfiguration`) cobrem valores inválidos. `go test -race ./...`, `go vet ./...` e `go build ./...` passaram sem banco real. Sem SMS real enviado.

Atualização em 14/12/2026: `govulncheck@v1.9.0` encontrou seis vulnerabilidades da biblioteca padrão acionáveis no Go 1.27.4 (GO-2026-7052, 7051, 7049, 7039, 7038 e 7037). Atualizado `backend/go.mod` e a imagem de build para Go 1.27.5, que corrige esses advisories. `govulncheck` então não encontrou vulnerabilidades alcançáveis no código; reportou uma vulnerabilidade em módulo requerido sem chamada alcançável. `npm audit fix` compatível atualizou o lockfile; `npm ci` e `npm audit` reportaram zero vulnerabilidades. Go race/vet/build e frontend lint/build/52 testes passaram. A release oficial Go 1.27.5 é de 08/12/2026. Sem prova de integração PostgreSQL/SQS, release ou deployment nesta atualização.

Em 14/12/2026, foi adicionada evidência temporária para chamadas HTTP de saída da Zoug. Com `WHITELABEL_LOG_HTTP_EXCHANGES=true`, API e worker registram endpoint, método, JSON enviado, status/corpo recebido, duração e erro de transporte em `Zoug HTTP exchange`; cobre `/api/send`, `/api/send/batch` e verificação de token. Corpos respeitam os limites de leitura e indicam truncamento. O token `X-API-TOKEN` não é registrado e ocorrências dele em corpos são redigidas. A opção fica desligada por padrão; os logs contêm texto e destinatários SMS, portanto restringir acesso e desligar após coletar evidência. Código e testes locais atualizados; nenhuma configuração remota foi alterada, deployment feito ou chamada real executada nesta etapa. Procedimento em [operations.md](operations.md).

Em 19/11/2026, o toolchain Go foi atualizado de 1.27.3 para 1.27.4 em `backend/go.mod` e `backend/Dockerfile` para corrigir GO-2026-6859 na biblioteca padrão `net/http`. Reexecutar `govulncheck` no CI e validar a imagem recompilada antes de publicar.

Atualização em 19/11/2026: migração 032 adiciona `pg_trgm` e índices GIN parciais para busca por trecho de nome/referência de empresas. Rollback: remover os dois índices; manter a extensão, que pode ser compartilhada. Aplicar a migração antes do uso dos novos binários; medir a latência com volume representativo, pois termos curtos podem não aproveitar os índices.

Atualização em 26/11/2026: o seletor SMS agora suporta GSM7 (`0`), Latin1 (`3`) e UCS2 (`8`); single/lote/fila validam os limites publicados pela Zoug antes de persistir ou enviar. Migração 033 amplia a constraint de `sms_attempts.encoding`, preservando valores existentes. Callback MO exige `esm_class=0`. Aplicar até 033 antes dos binários novos; não foi feito envio real nem deployment.

Em 31/10/2026, a base de roteamento por empresa/canal para provedores de SMS foi adicionada no código (migração 028). O contrato `/v1/send` continua intacto e a Zoug é o único adaptador ativo; não há envio RCS/WhatsApp nem segundo fornecedor conectado. O conector de protocolo Google/RCS foi preparado sem ativação no runtime, conforme [google-rcs.md](google-rcs.md). A migração 030 acrescenta rotas `planned` para RCS/WhatsApp no cadastro da empresa, preservando SMS/Zoug; ainda não foi aplicada em HML. A migração 028 foi aplicada em HML antes dos binários novos, com duas rotas SMS/Zoug verificadas. Consulte [sms-providers.md](sms-providers.md).

A 21 confirmou que não possui parceria direta com o Google. Google/RCS permanece apenas como rota planejada; o formulário explica o requisito de acesso de parceiro e agente homologado na escolha e após o cadastro. Não existe envio ou webhook Google ativo e nenhum credencial fictícia foi criada.

Pontal, MKM e Zenvia foram reservados como códigos e pacotes de integração, sem adaptadores reais. O formulário permite escolher o provedor e explorar os canais planejados, mas apenas Zoug/SMS passa na validação e pode ser salvo. Em HML, o backend e o frontend foram publicados em 31/10/2026. O GitOps `0ba8fcd` corrigiu a imagem fixa do migrador e do worker para `660d3d7`; o job PreSync passou, API/worker ficaram `Healthy` e o Argo CD ficou `Synced`. `/readyz` respondeu 200 e a rota genérica de webhook respondeu 404 em texto para provedor desconhecido. O seletor foi verificado visualmente com Zenvia/RCS e salvamento bloqueado, sem gravação de empresa nem envio real. O HTML antigo em cache no navegador exigiu recarga com URL nova para a inspeção.

Atualização local posterior: o projeto Node `smpp-pontal` confirmou a forma básica do tráfego SMPP existente. `gosmpp` foi adicionada e o tradutor isolado Pontal monta `submit_sm` mínimo e reconhece `submit_sm_resp`, recibos e MO sem ativar bind ou envio. A execução prevista é em worker contínuo com sessão compartilhada por conta e coordenação de bind entre réplicas, preservando a fila/IDs existentes; consulte [pontal-smpp.md](pontal-smpp.md). O contrato completo, credenciais de homologação e mapeamento de estados ainda faltam.

Polish técnico em 01/11/2026: resposta de `submit_sm` agora é classificada em aceite, recusa explícita (com código SMPP) ou resultado incerto. Ausência de resposta, inclusive após timeout/desconexão, não vira recusa nem autoriza reenvio automático. Foram documentados os callbacks distintos de `gosmpp` com janela, o rebind e o ack após persistência. O transporte continua isolado e sem sessão ativa.

Polish de rótulos multiprovedor em 01/11/2026: DTOs administrativos de envios, histórico, testes, eventos recebidos e notificações ao cliente expõem o provedor gravado no registro; credenciais expõem a rota SMS da empresa. A interface mostra o provedor real e o texto de teste padrão deixou de citar Zoug. O indicador de último evento da empresa considera todos os provedores. Recursos exclusivos de token/diagnóstico Zoug mantêm o nome específico. Nenhuma rota SMS além de Zoug foi ativada.

Validação local desta revisão: `go test -race ./...`, `go vet ./...`, `go build ./...`, frontend lint/build/44 testes e `docker compose config --quiet` passaram. O perfil Docker `verification` executou a suíte Go com PostgreSQL real, incluindo evento sintético Pontal no indicador da empresa e provedor dos callbacks; não houve envio real.

Acabamento posterior: registros sem provedor informado agora mostram um estado explícito em vez de célula vazia; o histórico Go centraliza os tipos de evento; e o teste de interface cobre o nome Pontal vindo da rota SMS da empresa. Esta etapa não ativa o provedor Pontal.

Atualização local posterior: o formulário separa SMS/Zoug ativo de rotas RCS/WhatsApp em preparação. Google/RCS, Zenvia/RCS e Zenvia/WhatsApp podem ser salvas apenas como `planned`; essa gravação não habilita envio. O teste integrado PostgreSQL com `-race` validou migração 030 e preservação de SMS. O texto acima descreve a versão já publicada em HML; a versão com migração 030 ainda requer publicação.

Em 31/10/2026, a fila operacional por registro foi implementada e publicada em HML para envios incertos, agendamentos atrasados e callbacks DLR/MO falhos. Possui escopo de empresa, responsável, notas e histórico; não reenvia SMS. O frontend e o backend do commit `2bfac6b` foram publicados; a migração 027 foi aplicada depois, pois o deploy automático do backend deixou os objetos ausentes e a listagem retornava 503. Após a migração, a tela carregou três envios incertos em HML e o detalhe abriu. Consulte [operation-cases.md](operation-cases.md). Testes PostgreSQL e CI passaram; integração real com fornecedor não foi exercitada.

## Diagnóstico temporário Zoug — 29/10/2026

Na ficha da empresa, o administrador pode executar 16 casos fixos para a Zoug usando o token cifrado da empresa. Um número de teste autorizado por hash em `ZOUG_DIAGNOSTIC_DESTINATION_SHA256` acrescenta dois casos com destino válido e campos obrigatórios inválidos; há risco de até duas mensagens se o fornecedor ignorar os erros. O primeiro HTTP 2xx interrompe a bateria. A ação retorna status HTTP, headers, corpo e duração e registra cada par requisição/resposta em JSON/stdout com Run ID, empresa e ator, sem token ou número. Há limite de uma execução por minuto por empresa em cada processo. Respostas não são persistidas. O adaptador de envio reconhece `SUCCESS` com UUID válido como aceite, além de `sent`, conforme tráfego observado. O diagnóstico cobre autenticação e validação; saldo, limites, falhas de infraestrutura e entrega exigem testes próprios ou confirmação da Zoug.

Execução real `acb7ca1e-2949-43f2-90bd-675250f8a710` na 3035TECH: dois casos de token retornaram HTTP 401 com `status=UNAUTHENTICATED` e `reason=missing_token`/`invalid_token`; oito casos de payload retornaram HTTP 422 com `errors`, `error` ou `status` textual de falha. Algumas respostas 422 incluíram `message_id` UUID, que não é aceite. O adaptador mapeia 401 para `PROVIDER_UNAUTHORIZED` e 422 para `PROVIDER_REJECTED` pelo HTTP, sem reaproveitar o UUID de erro. O teste de regressão cobre ambos.

Execução ampliada `29b7d213-19cb-4cef-8b86-36589ec08d5a` na 3035TECH: 18 casos foram executados porque o campo opcional de telefone estava preenchido no navegador, contrariando a intenção de rodar somente os 16 sem destino. Ambos os casos com destino autorizado retornaram HTTP 422 e erro de validação de `type`/`encoding`; sem aceite 2xx. Os demais casos retornaram HTTP 401/422, rota desconhecida 404 e método GET 405. O diálogo agora exige marcar uma opção separada, desmarcada por padrão, para incluir os dois casos com destino; o teste frontend fixa que número preenchido não é enviado se a opção for desmarcada.

Sessões do painel: sem “Lembrar de mim” havia logout após 30 minutos de inatividade; o usuário considerou esse prazo curto. O limite passou a 8 horas, mantendo a duração absoluta de 8 horas. Com a opção marcada, cookie persistente e duração absoluta de 14 dias já existiam; o limite de inatividade passou de 7 para 14 dias. O teste HTTP agora cobre 2 horas de inatividade comum e 8 dias de sessão lembrada.

## Prévia de usuário vinculado — 27/10/2026

O login fictício da prévia permite escolher administradora, operador vinculado a duas empresas ou usuária de consulta vinculada apenas a Nexo Educação. Para perfis vinculados, o dashboard usa contagens dos registros simulados filtrados, menu e rotas escondem usuários/auditoria, listagens e detalhes mostram somente empresas autorizadas e consulta não pode editar. A prévia não implementa autenticação; o painel real continua usando sessão e escopo do backend.

## Seleção de empresas por usuário — 27/10/2026

O formulário de usuário no painel e na prévia agora apresenta busca, lista de altura limitada, paginação e chips para os vínculos escolhidos. O painel consulta empresas ativas no servidor em páginas de 20, incluindo resultados além das primeiras 100; a prévia usa as empresas simuladas, inclusive cadastros feitos durante a sessão. Administradores continuam com acesso global. Mudança restrita ao frontend, sem novo contrato ou migração.

## Token Zoug por empresa — 27/10/2026

Uma empresa agora pode ter várias credenciais Basic Auth da API 21 e um token Zoug compartilhado. O token fornecido pela Zoug é cadastrado/substituído/removido na ficha da empresa; o gateway não o gera. Migração 020 cria os campos cifrados da empresa e habilita fallback temporário nas empresas já existentes para preservar tokens individuais, inclusive durante a troca de binários. O envio imediato, teste e scheduler priorizam o token da empresa; remover o token desabilita o fallback e bloqueia novos envios. Os valores antigos permanecem cifrados para rollback, sem retorno em DTOs. Rotação de chave inclui tokens da empresa. Antes do deployment, aplicar migração 020 e planejar a configuração por empresa; não voltar para imagem antiga após usar tokens centralizados sem restaurar os tokens individuais de forma controlada.

Atualização posterior: a edição administrativa pode verificar o token candidato sem persistir esse valor. O resultado é inferido pela resposta do endpoint de envio da Zoug a um payload inválido (`401` rejeitado, `422` autenticação aceita/payload recusado); outros resultados são inconclusivos. O painel explica que essa verificação não envia SMS conforme o comportamento observado, impede salvar token confirmado como inválido e diferencia no aviso de salvamento quando a validade não foi confirmada. A interpretação não substitui homologação formal do contrato Zoug.

## Controles de interface — 27/10/2026

Selects HTML nativos removidos do frontend e substituídos por um componente compartilhado com menu personalizado e suporte a teclado/foco. Filtros, paginação, idioma, formulários reais e prévia usam o mesmo controle. Checkboxes e rádios visíveis receberam aparência própria da marca; campos de texto e botões seguem os estilos compartilhados. O menu foi conferido no Chrome dentro e fora do diálogo. Nenhum contrato HTTP, regra SMS ou migration foi alterado.

## Polimento da interface — 27/10/2026

Na prévia, o cadastro de credenciais agora apresenta primeiro a empresa, identifica os campos HTTP Basic Auth, permite gerar o username e usa o diálogo compartilhado com foco e fechamento por Escape. Os controles de seleção seguem a cor da marca. No painel real, a empresa fixa aparece como campo somente leitura ao editar ou criar a partir dela. Links diretos para usuários e credenciais mostram carregamento e erro de consulta; IDs inválidos recebem estado de registro não encontrado. Nenhum contrato ou regra de autenticação foi alterado.

## Escopo administrativo e histórico de SMS — 27/10/2026

Administradores têm acesso global, sem vínculo de empresa; usuários `operator` e `viewer` exigem uma ou mais empresas ativas e suas consultas ficam restritas a elas no backend. Alterar vínculos revoga sessões antigas. A migração 018 cria os vínculos. A prévia exibe “Lembrar de mim”; o login real já possui essa opção, restrita à sessão `/admin`.

Na visão da empresa, nomes de credenciais e usuários são links para detalhes em URL própria com consulta GET do registro, e o fechamento retorna à empresa de origem. Os links da prévia seguem o mesmo fluxo com dados fictícios.

O formulário de credencial identifica explicitamente usuário e senha como HTTP Basic Auth dos endpoints `/v1`, separados do token Zoug. A senha pode ser gerada, manual ou legada na criação, é armazenada como hash e só aparece quando gerada ou rotacionada. A edição mostra que ela já existe e orienta a troca pela ação própria; teste PostgreSQL confirma autenticação com senhas gerada e manual.

Validação local: build Go dos comandos API/admin/maintenance, `go test -race ./...` com PostgreSQL, `go vet ./...`, frontend lint/build/20 testes e `docker compose config --quiet` passaram. A prévia no Chrome confirmou links de credencial/usuário, retorno à empresa, campo “Lembrar de mim”, texto fictício do SMS e opções Basic Auth. A suíte precisou ser repetida após falta temporária de espaço no Docker; a segunda execução passou. Nenhum fornecedor, SQS ou SMS real foi exercitado.

O painel permite visualizar o texto de novos envios na ação Visualizar. O texto normalizado é cifrado com chave exclusiva de histórico SMS, armazenado separado dos metadados e não entra na listagem nem nos endpoints legados. A migração 019 acrescenta os campos; envios anteriores continuam sem texto recuperável. O endpoint exige sessão, permissão de mensagens e escopo de empresa. Após 90 dias do envio (ou da data agendada, se ainda não despachado), a API deixa de mostrar o conteúdo e um worker no mesmo processo expurga o ciphertext em lotes. Não houve envio SMS real nesta validação. Configurar `SMS_HISTORY_CONTENT_KEY` ou keyring equivalente antes de iniciar o backend novo; preservar chaves antigas até expurgar todo conteúdo cifrado por elas.

## Atualização de 27/10/2026 — contas administrativas

Cadastro de usuários internos pela tela agora envia convite por e-mail para definição da senha; suporta vários administradores e perfis admin/operator/viewer. Perfil permite troca da própria senha, MFA TOTP com QR code e códigos de recuperação. Login oferece “Lembrar de mim”; recuperação por e-mail exige MFA se ativo. Migrações 015/016 e configuração SMTP/chave MFA em [admin-security.md](admin-security.md). Sessões `/admin` são independentes da autenticação Basic Auth dos endpoints `/v1` de SMS. Portal de clientes ainda não implementado.

Testes PostgreSQL locais usam schema isolado e mailer falso; nenhum e-mail ou SMS real foi enviado. Entrega SMTP/SES, DNS remetente e operação de chave MFA ainda precisam de homologação antes da ativação em produção. As seções cronológicas anteriores abaixo descrevem o estado da época e não substituem esta atualização.

## Implementado em código

Inventário técnico abaixo; o escopo respondido em docs/scope-answers.md prevalece como requisito. Recursos extras existentes não significam que foram solicitados pela 21.

- Projeto Go MVC/React TypeScript Tailwind, GORM/PostgreSQL, OpenAPI/Swagger, Docker e configuração Amplify.
- Envio imediato unitário pelo contrato legado, Basic Auth separado do painel, Argon2id, persistência de metadados sem texto, tradução para white label e ausência de retry automático de SMS.
- Domínios separados em controllers/services/models/DTOs/repositories; regra obrigatória em Codex/Claude/Cursor.
- Login administrativo com SCS/PostgreSQL, cookies seguros configuráveis, proteção CSRF nativa Go, limite de tentativas compartilhado, Casbin e perfis admin/operator/viewer.
- CRUDs de empresas/usuários/credenciais, arquivamento lógico, auditoria, revogação de sessões e proteção do último administrador.
- Credenciais externas vinculadas à empresa, bloqueio por empresa, username/vínculo imutáveis após associação e senha exibida somente na criação/rotação.
- Telas reais conectadas à API: login, resumo, empresas, usuários, credenciais, envios, callbacks e auditoria; React Hook Form/Zod e tabelas com processamento no servidor.
- Migrações 002/003; empresa original nos metadados de envio, preservação do histórico após arquivamento.
- Outbox/worker de callbacks, reconciliador de eventos antecipados, deduplicação, lease, retries limitados, entrega GET legado e proteção SSRF. Entrada normalizada interna desligada por padrão; integração real de DLR do fornecedor ainda pendente.
- Prévia fictícia em /demo, exclusiva do desenvolvimento, preservada para revisão visual.

## Limitações concretas

Não foi possível iniciar PostgreSQL/API/worker nesta sessão: Compose recebeu permission denied no socket Docker. O frontend existente continua acessível localmente. O fluxo com PostgreSQL ainda precisa ser exercitado; não equiparar testes em memória/transportes simulados à integração real. Teste PostgreSQL opcional preparado com TEST_DATABASE_URL e schema isolado.

Sem envio SMS real: faltam token configurado e destinatário autorizado. Faltam payload/autenticação/mapeamento de callback do white label. O request Zoug unitário envia `callback_level=ALL`; /internal/dlr é contrato interno, não API presumida do fornecedor. Não houve deployment AWS/Amplify.

Naquele ponto do histórico, token por conta, whitelist e lote estavam implementados, enquanto normalização, agendamento, saldo, recebimento real DLR/MO e /v1/status/date eram pendências. A normalização textual foi autorizada e concluída posteriormente, conforme a seção de evolução abaixo e docs/sms-normalization.md. /v1/consultmo consulta eventos MO locais. Política de retenção/limpeza de metadados não definida; nenhum expurgo implementado. Alertas, backups operacionais e teste de carga de produção ainda pendentes.

## Verificações

Cobertura existente de SMS preservada. Novos testes de sessão/CSRF/permissão, registro de todos os endpoints/OpenAPI, tradução de callbacks, redirects/SSRF e backoff. Testes frontend cobrem formulário de empresa, senha opcional do usuário e distinção entre sessão anônima e falha de infraestrutura, além das regressões anteriores. Resultados finais registrados na resposta da tarefa. Verificação PostgreSQL exige TEST_DATABASE_URL; sem a variável é pulada.

Referências: docs/backoffice.md (fluxos e limites), docs/development.md (execução), docs/aws.md (inventário). IA: AGENTS.md, CLAUDE.md e .cursor/rules/project.mdc compartilham a regra de separação por domínio.

Validação final desta etapa: go test -race ./... e go vet ./... passaram; API/admin/worker compilaram com CGO_ENABLED=0. Frontend: dez testes passaram, lint sem avisos, build e format:check passaram. Compose validou o YAML. O teste PostgreSQL foi explicitamente pulado por ausência de TEST_DATABASE_URL; containers e banco real não foram exercitados.

## Polish do frontend

PanelShell compartilhado entre painel real e demonstração; menu móvel, hierarquia visual, botões de tabela, datas, status de entrega, estados de sessão e login refinados. Diálogos respeitam gravações pendentes; senha de API evita sobreposição com outro diálogo. Mantida a separação por domínio. Revisão visual da prévia no Chrome em desktop/tela pequena, sem overflow da página. Backend/DB não alterados; validação com dados reais ainda depende de execução local do backend.

## Respostas recebidas da 21

Questionário respondido incorporado em docs/scope-answers.md. Compatibilidade completa V1 necessária; código atual é parcial. A análise inicial identificou token por cliente, importação das credenciais existentes, lote, normalização do texto/telefone, whitelist, MO, consultas/créditos e suporte ao agendamento indicado. A seção seguinte registra o que já foi implementado. DLR do fornecedor continua sem contrato. Painel solicitado é gestão de credenciais/configurações com administrador único; telas operacionais/perfis extras são código existente fora desse requisito. MFA desejável ainda não implementado. Nenhuma migração de contas realizada.

## Implementação após as respostas da 21

Adicionadas migrações 004/005, token Zoug por conta criptografado AES-GCM, whitelist IP/CIDR aplicada ao peer da API, URLs DLR/MO distintas, ID legado único, cadastro preservando senha legada conhecida e navegação focada em credenciais. Sem importação automática de contas/hashes e sem fallback global de token.

Enviador aceita 1–200 itens, adaptador de batch documentado com ordem/resultados por item, persistência em lote e limite compartilhado de mensagens/requisições. Nenhum retry automático. Normalização de texto/nono dígito depende de exemplos solicitados; não afirmar compatibilidade completa. Detalhes em docs/account-settings.md e docs/sms-batch.md. Chi/Huma mantidos conforme docs/framework-decision.md.

Docker novamente negou acesso ao socket; PostgreSQL não exercitado. Nenhum SMS real enviado. Testes simulados/ampliação do teste opcional não equivalem à homologação do fornecedor.

Normalização de texto e telefone adiada explicitamente pelo usuário; acompanhar em docs/backlog.md e seguir com as funcionalidades independentes.

Validação desta etapa: go test -race ./... e go vet ./... passaram, incluindo o contrato HTTP de lote com token por conta e bloqueio de IP mesmo com X-Forwarded-For forjado. Frontend: 12 testes, lint, build e formatação passaram. API/admin/worker compilaram; Compose validou a configuração. Integração PostgreSQL continua pulada sem TEST_DATABASE_URL. Consultas V1 permanecem pendentes, sem contratos inventados.

## Consulta legada de status

Implementado GET /v1/status em camadas próprias, com guard legado compartilhado, consumo transacional por credencial, limite 100 e recibos independentes de callbacks (migração 006). DLR posterior volta a ficar disponível. Detalhes/limites em docs/legacy-status.md; /v1/status/date ainda depende do contrato de paginação. Normalização segue no backlog. Consulta usa DLR local; entrada real do fornecedor continua pendente.

Validação da consulta: go test -race ./..., go vet ./... e build da API passaram. Frontend: 12 testes, lint e build passaram; Compose válido. TestPostgresBackofficeAndOutbox explicitamente pulado pela ausência de TEST_DATABASE_URL; transação e migração 006 ainda não exercitadas em banco real.

## Tentativa de validação local com banco

Após autorização para seguir com a validação, Docker ps e docker compose up -d postgres voltaram a receber permission denied no socket. pg_isready em 127.0.0.1:5432 não encontrou servidor. Há ferramentas libpq/initdb/pg_ctl, mas nenhum binário postgres nas instalações locais consultadas; não foi iniciado banco alternativo. Nenhum teste de integração real foi executado nesta tentativa. Executar docker compose --profile verification run --rm backend-test em terminal com acesso ao Docker para destravar esta prova.

URLs de callback já fazem parte da credencial externa: callbackUrl/callbacksEnabled para DLR e moCallbackUrl/moCallbacksEnabled para MO, editáveis no painel. Configurar MO não significa fluxo MO implementado; integração real do fornecedor segue pendente.

Em 29/10, o formulário de notificações passou a empilhar DLR e MO, com autenticação opcional por destino (sem autenticação, cabeçalho personalizado ou Basic Auth). A extensão preserva GET DLR e POST MO do manual 21 Mobile; migração 024 guarda segredos cifrados e a API administrativa não os devolve. Validar a migração antes do rollout e homologar com um endpoint receptor do cliente.

## Preparação corrigida da verificação PostgreSQL

Target verification separado no Dockerfile com build-base/CGO para go test -race; runtime de produção preservado. Compose exige REQUIRE_DATABASE_TESTS=true e usa saída verbose. Integração ampliada para persistência DLR/MO e consumo paralelo sem duplicação. Banco e imagem de verificação ainda não executados: socket Docker continua negado. Testes locais sem banco e vet passaram; configuração Compose válida. O modo obrigatório sem DSN deve falhar explicitamente. Reexecutar com docker compose --profile verification run --build --rm backend-test.

## Preparação de callback MO

Implementado adaptador POST JSON de saída com DTO/model transitório próprios, reutilizando cliente HTTP/SSRF/timeout/dispatch DLR. Testes de tradução, Unicode, URL, IDs, loopback e falhas sem retry. Não há ingresso, persistência/outbox ou worker MO; URL cadastrada não implica entrega ativa. Contrato do fornecedor e IDs/data legados ainda precisam de homologação. Detalhes em docs/mo-callback.md.

Validação do adaptador MO: go test -race ./..., go vet ./... e build API passaram; Compose válido. Frontend não alterado. Integração PostgreSQL pulada sem TEST_DATABASE_URL; sem fornecedor ou callback real.

## Fluxo MO interno durável

Migração 007, /internal/mo opt-in/Bearer, conteúdo AES-GCM com chave independente e HMAC para deduplicação, associação credencial+UUID e reconciliação antecipada. Worker integrado ao cmd/worker com autorização atual de conta/empresa/URL, lease/token e backoff compartilhado. Saída POST legado. Detalhes em docs/mo-flow.md. MO real do fornecedor e /v1/consultmo pendentes; retenção/rotação não definidas, sem expurgo. Nenhum SMS/callback real enviado.

Validação do fluxo MO: go test -race ./..., go vet ./... e builds API/worker passaram. Frontend: 12 testes, lint e build passaram. Compose válido. Teste PostgreSQL explicitamente pulado por ausência de TEST_DATABASE_URL; migração/transações reais ainda não exercitadas.

## Polish de credenciais após MO

Seções responsivas, callbacks DLR/MO agrupados, campos condicionais preservando valores, ações persistentes na rolagem e efeitos de bloqueio/remoção de token claros. Listagem distingue DLR/MO. Reutilizados Dialog/FormFooter com opções pequenas, sem reunir domínios. Dois testes de formulário confirmam preservação de URLs/IPs/token e remoção explícita de token após substituição digitada. Revisão Chrome com fixtures, sem gravação/backend real; página temporária removida. Frontend: 14 testes passaram; validação final de lint/build/formatação registrada nesta etapa. Backend/contratos externos não alterados.

Validação final do polish: frontend 14 testes, lint, build e format:check passaram. Backend go test -race ./..., go vet ./... e build API passaram; Compose válido. Teste PostgreSQL permanece pulado sem TEST_DATABASE_URL. Revisão visual com fixtures não equivale a integração de banco/fornecedor.

## Consulta legada MO

GET /v1/consultmo registrado em OpenAPI com Basic Auth/whitelist, filtro de dia São Paulo, retorno legado e descriptografia por conta. Consulta não consome eventos e independe de entrega/ativação dos callbacks. Migração 008 adiciona índice de consulta. Testes de contrato, limites, DST, autenticação e privacidade; PostgreSQL opcional ampliado. Detalhes/limites provisórios em docs/legacy-mo-query.md. Fornecedor, status/date, saldo e agendamento ainda pendentes.

Validação da consulta MO: go test -race ./..., go vet ./... e build API passaram. Frontend 14 testes, lint e build passaram; Compose válido. PostgreSQL explicitamente pulado sem TEST_DATABASE_URL. Nenhum callback/SMS externo acionado.

## Pesquisa de contratos externos

Revisados manual, guia white label e exemplos PHP/Java públicos da 21; página oficial Zoug consultada. Paginação status/date não confirmada; saldo/agendamento sem contrato no material disponível. Evidências e solicitações prontas em docs/contract-discovery.md e docs/contract-requests.md. Nenhum código/API/migração alterado e nenhum contato externo enviado.

## Encerramento após polish

Tela operacional DLR nomeada Notificações de entrega, estados traduzidos com StatusBadge compartilhado e falhas legíveis preservando o código no título. Erro de reprocessamento é limpo ao escolher outra notificação. Sem alteração de API/worker/banco. Ponto de retomada em docs/next-session.md; demais evoluções deixadas para amanhã pelo usuário.

Verificação do encerramento: frontend 14 testes, lint, build e format:check passaram. Backend não alterado nesta etapa; últimas verificações continuam válidas. Banco real/contratos externos permanecem pendentes.

Esclarecimento posterior sobre texto/telefone registrado em docs/backlog.md: exemplo normalizado Ola, acao!; regra do nono dígito ainda parcial. Sem alteração de código.

## Normalização SMS autorizada

Helper compartilhado single/batch com gomoji e x/text, sem acentos/emojis, encoding após transformação e limite mantido na origem. Texto vazio unitário rejeitado; lote mantém validação de itens vazios pelo fornecedor. Sem alterar MO/destino/agendamento/persistência do texto. Regra telefônica segue pendente. Detalhes em docs/sms-normalization.md.

Verificação da normalização: go test -race ./..., go vet ./... e build API passaram; Compose válido. Frontend não alterado. PostgreSQL segue sem execução real por ausência de TEST_DATABASE_URL.

## Operação e retenção de 90 dias

Usuário autorizou itens 3/4/5 e confirmou 90 dias de retenção do conteúdo MO. Migração 009, worker de expurgo preservando jobs ativos, keyrings AES-GCM v1/v2, CLI manutenção dry-run/recriptografia com CAS e diagnóstico operacional protegido. Backup/restauração via pg_dump/pg_restore+age, testes de segurança dos scripts e benchmarks em memória/roteiro k6. Detalhes em docs/operations.md. Nenhum recurso AWS ou dado real alterado. Contratos de paginação/saldo/agendamento e corte 4/5 continuam aguardando evidências.

Validação operacional: go test -race ./..., go vet ./... e builds API/worker/maintenance passaram. Frontend: 14 testes, lint e build passaram; Compose válido. Três testes de segurança dos scripts passaram com CLIs simulados. Benchmarks executados e registrados. PostgreSQL explicitamente pulado sem TEST_DATABASE_URL; age/k6 não instalados, backup/restauração e carga HTTP reais não executados. Rotação/expurgo não foram aplicados a dados reais.

## Questionário final — 15/10/2026

Versão final em docs/references/perguntas-migracao-respondidas-finalizado.docx; somente respostas 54–61 mudaram. Operação indicada 3035/Mozhtech; conclusão desejada em outubro; teste interno, piloto de produção (infinitech ou grupoamaro, ainda não escolhido) e demais em conjunto. Aceite exige SMS e DLR/MO ponta a ponta até o cliente. Pendências antigas e rollback continuam a discutir, sem autorização de descarte. Sem requisitos adicionais de segurança informados; retenção MO de 90 dias permanece. Plano e evidências em docs/migration-plan.md; contratos externos e prova PostgreSQL continuam pendentes. Atualização apenas documental.

## Validação dos fluxos — 15/10/2026

Novo teste sem rede integra serviços/adaptadores de envio, DLR e MO. Nova suíte PostgreSQL prepara aceite com repositories/workers reais, falhas/backoff, deduplicação, isolamento e troca de URL; fixture compartilhada usa schema exclusivo. DLR agora bloqueia job cuja URL difere do cadastro atual, como MO já fazia, sem redirecionamento automático. Go race/vet/build, frontend 14 testes/lint/build, Compose e três testes simulados de backup passaram. PostgreSQL explicitamente pulado: sem DSN e Docker sem permissão. Modo REQUIRE_DATABASE_TESTS testado: falha esperada sem DSN. SQL e backup/restauração reais ainda não comprovados. Evidências/execução em docs/acceptance-validation.md.

Polish de 15/10/2026: ponto de retomada consolidado, instruções de Codex/Claude/Cursor corrigidas para texto/retenção já implementados; testes de aceite protegidos contra UUID nulo e fixture PostgreSQL valida DSN antes de criar objetos, tratando erros de pool. Sem alteração no contrato público. Prova PostgreSQL continua pendente.

Confirmação de 15/10/2026: clientes utilizam correlationId. Campo já preservado no envio unitário/lote, persistido e traduzido para reference_id do fornecedor; retorna nas respostas de envio, /v1/status e callbacks DLR/MO conforme grafia do contrato. /v1/status/date continua pendente. Não inferir unicidade nem idempotência a partir dessa confirmação.

## Evidência de callbacks — 15/10/2026

Resposta 22 do formulário implementada com logs seguros: HTTP status/código/duração/evento nas falhas e conclusão do worker com tipo DLR/MO, job/evento/tentativas e outcome_persisted. Recuperação só após Finish bem-sucedido; sucesso inicial sem log por mensagem. Worker usa slog JSON em stdout. Sem URLs, texto, telefones, correlationId, tokens ou erros originais. Detalhes em docs/operations.md. Sem migration, dependência, alteração de payload ou política de retry. Coleta/retenção/alertas e PostgreSQL real continuam pendentes.

Polish da observabilidade em 15/10/2026: logs migrados para atributos tipados e LogAttrs do slog, preservando campos/níveis/mensagens. Testes reforçam mensagens exatas e falha simultânea de entrega/persistência. Nenhuma política de retry, contrato HTTP, dependência ou migration alterada.

## Segurança e ataques controlados — 15/10/2026

Relatório em docs/reviews/security-assessment-2026-10-15.md. Corrigida falta de throttling pré-Basic Auth: runtime injeta AuthenticationAttempts PostgreSQL, API com orçamento por peer IP configurável (API_AUTH_IP_LIMIT_PER_MINUTE padrão 600, inclui tráfego válido), falhas por conta bloqueiam após dez até o próximo minuto; backoffice mantém dez logins/IP e ganha limite por e-mail. Sem confiança em XFF, janelas fixas e possível excesso por tentativas já em curso. Falha do limitador fecha acesso. Novas senhas internas/bootstrap mínimo 15 caracteres/máximo128 bytes, pequena denylist; login e senhas legadas preservados. Headers DENY/no-referrer adicionados. Testes de ataques HTTP e SQL DryRun; suíte PostgreSQL nova preparada, não executada. npm audit zero vulnerabilidades conhecidas; govulncheck não instalado. MFA, DAST/browser, infraestrutura/proxy/IP real e prova de banco ainda pendentes. Sem SMS ou tráfego externo de ataque.

Polish de segurança em 15/10/2026: frontend agora conta mínimo da senha interna sem espaços nas pontas como backend, com limites centralizados e mensagens claras; senha original preservada na validação/envio. Regressão reproduzida antes da correção. Testes de configuração fixam orçamento de autenticação no ambiente de teste para evitar influência do terminal. Sem alteração de senha legada ou limite de autenticação em produção.

## Agendamento local e volume — 15/10/2026

Usuário autorizou scheduler interno e reforçou alto volume/desempenho em todos os endpoints. Agendamento local implementado em docs/sms-scheduling.md, revogando a dependência de agendamento do fornecedor: migração010, chave AES independente/keyring, aceite durável/id_sms preservado, pedidos mistos, worker por conta até200, SKIP LOCKED/lease/CAS, limites compartilhados, nenhum retry após dispatch/resultado incerto e limpeza do conteúdo terminal. Reutiliza o sender existente via adaptador de tentativas. Opt-in desligado até configuração/prova PostgreSQL. Diagnóstico inclui scheduler; resumo agrega contagens em quatro consultas. Sem prova de TPS/SQL real; limites e pendências (TTL/quota/cancelamento/aviso de falha local) explícitos.

AWS para scheduler discutida em 15/10/2026: nenhuma integração SQS/EventBridge ou recurso novo criado. Opções verificadas em docs/aws.md: worker contínuo ECS/RDS como ponto de partida; EventBridge por lote tem precisão60s e SQS delay15min, com deduplicação ainda necessária. Usuário pediu avaliar, sem decisão de migrar a fila.

## Scheduler Go e SQS — implementação de 15/10/2026

Decisão posterior autorizada e implementada: scheduler Go → outbox PostgreSQL → SQS Standard → consumidores limitados. Consulte [sqs-dispatch.md](sqs-dispatch.md) para fluxo, segurança de concorrência, configuração e recuperação. SDK oficial AWS v2, referências somente com UUID, um lote aberto por conta, reservas parciais e orçamento compartilhado; envios imediatos seguem síncronos. Migração011 obrigatória nos novos binários; SQS opt-in desligado. Nenhum recurso AWS criado. Prova PostgreSQL/SQS/carga ainda pendente; testes simulados não homologam produção. Esta decisão substitui o estado anterior que descrevia SQS apenas como opção.

Polish SQS: publicador prioriza outbox pronta antes de preparar novos lotes, isolando falhas de preparação; regressão reproduzida e corrigida. Sem mudança de contrato, schema ou infraestrutura. Ver docs/sqs-dispatch.md.

## Correções da auditoria — 27/10/2026

Suíte PostgreSQL real com `go test -race ./...` passou após corrigir `allowed_ips` ausente, a consulta do histórico de envios e a reserva de requisição sem mensagens. Migração 012 ajusta a reserva; 013 adiciona índices de ordenação para listagens de SMS e callbacks. Aplicar ambas antes dos binários novos. `go vet`, build Go, frontend lint/build/17 testes, `npm audit`, build/sintaxe da imagem Nginx e Compose config também passaram. A imagem de build usa Go 1.27.3. Detalhes e riscos remanescentes em `docs/reviews/gateway-audit-2026-10-27.md`. PostgreSQL local não substitui homologação de fornecedor, SQS real, carga ou validação de proxy/IP no Dublin.

## Visibilidade do administrador — 27/10/2026

Dashboard real com fila de agendamentos (vencidos, próximas 24h, em processamento e total), resultados históricos de envio, pendências/falhas DLR e MO, empresas e credenciais ativas. Tela de agendamentos com cliente, credencial técnica, datas e estados, busca/filtros/ordenação/paginação. Sem conteúdo SMS e sem identificação da pessoa que usou a credencial. Endpoint `/admin/schedules` e consultas no domínio scheduled_sms; resumo ampliado no próprio domínio. Migração 014 de índices necessária antes do backend novo. Scheduler/SQS mantêm ativação opt-in. Interface revista no Chrome com API simulada; `go test -race ./...` com PostgreSQL, `go vet`, build Go, frontend lint/build/formatação/17 testes e Compose config passaram. Homologação externa, carga e deploy seguem pendentes.

Auditoria de padronização posterior: `docs/reviews/ui-standardization-2026-10-27.md`. Ordenação ampliada às colunas informativas, sem ordenar Ações; nomes de cliente nos históricos de envios/callbacks; busca e leitura das tabelas largas refinadas. Consultas usam listas fechadas de ordenação; medir custo dos novos sort e buscas com volume representativo antes de prometer desempenho.

Polish seguinte de Auditoria: nome atual do responsável e ID no painel; filtros por responsável, ação e recurso, busca também pelo nome e ordem inicial pelos eventos recentes. Domínio `audit` preservado, sem migração. Teste PostgreSQL do nome/filtros e teste de interação frontend adicionados; consulta continua restrita ao administrador.

## Processo único e CI — 27/10/2026

Polish posterior: seleção de empresa no cabeçalho para contas não administradoras com múltiplos vínculos; dashboard e listagens são consultados pela empresa escolhida. A prévia permite testar Lucas Almeida nas empresas Vértice Logística e Horizonte Saúde. O filtro do resumo é aplicado no backend com checagem de escopo; listagem de empresas também respeita `companyId`. Formulários de credenciais paginam a busca de empresas e mantêm a selecionada ao trocar página; seleção de vínculos oferece nova tentativa em erro.
Validação: troca de empresa e listagem de mensagens conferidas no Chrome com Lucas; teste PostgreSQL `TestPostgresUserCompanyAccess` executado com duas empresas e bloqueio de resumo fora do escopo. `go test -race ./...`, `go vet ./...`, `go build ./...`, frontend lint/build/22 testes/formatação e Compose config passaram. Nenhum SMS real foi enviado.
Correção do cadastro de credencial: operador com vínculo único ou múltiplo recebe a empresa do contexto geral, sem seletor local. Prévia testada no Chrome com Pedro Lima (Aurora Varejo) e Lucas Almeida (Horizonte Saúde após troca).

O backend agora inicia API, callbacks, retenção MO e, quando habilitados, MO e scheduler/SQS no mesmo processo `/api`. Compose e GitOps Dublin usam um contêiner de backend; o Job de migração continua separado. O comando/binário worker foi removido. Um repositório GitHub com `backend/` e `frontend/` foi escolhido; workflows em `.github/workflows` compilam e verificam cada aplicação e preparam imagens GHCR `21gateway-back` e `21gateway-front`. O `.gitignore` da raiz cobre artefatos temporários das duas pastas e preserva `.env.example`. Apenas a estrutura local foi preparada: não há remoto, publicação ou sync. O build do frontend incorpora o domínio Dublin atualmente presumido. Validação local: `go test -race ./...` com PostgreSQL (após uma falha não reproduzida em teste de lote), `go vet ./...`, build Docker backend, frontend lint/18 testes/build, Compose config, Helm lint/template e smoke local de `/healthz` com log do callback worker no mesmo contêiner. SQS, fornecedor e cluster Dublin não foram exercitados.

## Credenciais múltiplas e idiomas — 27/10/2026

Empresa aceita várias credenciais distintas. Migração 017 adiciona `expires_at` nulo para as existentes. Cadastro suporta username gerado ou manual, senha gerada/manual/legada e validade opcional; expiração bloqueia autenticação, SMS de teste e envio agendado. A listagem exibe vencimento. Catálogos `pt-BR`/`en-US` centralizam textos do painel e mensagens públicas de erro; `/admin` traduz `detail` por `Accept-Language`, preservando o contrato `/v1`. Workflows do GitHub passam a identificar `21gateway-back` e `21gateway-front` no nome e metadados da imagem. Aplicar a migração 017 antes da nova imagem de backend. Não foram enviados SMS reais.
## Dublin HML — estado verificado em 29/10/2026

O registro anterior de implantação parcial foi superado. A `main` do GitOps configura o backend com `WORKERS_IN_API=false`, `SCHEDULER_ENABLED=true` e `SMS_SQS_ENABLED=true`, e o worker SMS separado com uma réplica. O plano do envio por ID, migração 022, fila e limites está em [sms-send-queue.md](sms-send-queue.md). Ingress DLR/MO e a fila antiga de lotes continuam desligados. O README do GitOps registra a migração 022 aplicada e a ausência de lotes antigos abertos antes do corte; esta consulta não repetiu a verificação no banco.

Em 29/10, os workflows de backend e frontend do commit `2f6ec7e` concluíram com sucesso e publicaram imagens `hml`. As URLs públicas do frontend e `/healthz` do backend responderam HTTP 200. No ArgoCD, ambas as Applications estavam `Healthy` e `Synced` em `HEAD (3ecf41a)`; o pod da API e o pod separado do worker SMS estavam `running`, `1/1`. Isto confirma disponibilidade e sincronização básicas, não a versão exata do código dentro dos pods, migrações, consumo SQS, login ou entrega de SMS. Não declarar homologação ponta a ponta do fornecedor ou dos callbacks.

O GitOps privado registra segredos de HML em manifests codificados em base64, o que não os protege contra leitores do histórico. Rotação e retirada desse material do histórico permanecem pendentes. Nenhum valor de segredo foi copiado para esta documentação.

Atualização de 29/10/2026: o manifesto ativo de SQS em GitOps usa `ExternalSecret`/AWS Secrets Manager; um manifesto `Secret` anterior ainda existe no histórico. A rotação da credencial e limpeza coordenada do histórico seguem pendentes. Ver `docs/product-observability-2026-10-29.md`.

Evolução do produto em 29/10/2026: detalhe de Envios ganha linha do tempo persistida e limitada; ficha de empresa ganha saúde de integração; Visão geral ganha avisos operacionais para administrador, e operações contam envios incertos sem DLR terminal. Migração 025 adiciona índices de leitura antes dos binários novos. Sem SMS real ou reenvio automático. Prova PostgreSQL e backup/restauração local em `docs/product-observability-2026-10-29.md`; alertas externos, aceite real Zoug/cliente e backup recorrente permanecem pendentes.

Liberação HML de 29/10/2026: `main` em `e2385b0`, GitOps `5ca5b45` sincronizado, migração 025 confirmada no banco `gateway21_hml`, backend/frontend saudáveis no Argo CD e `/readyz` HTTP 200. Worker SQS usa a imagem `sha-e2385b0`; fila vazia no retrato consultado. Revisão visual do histórico de um SMS preexistente passou, sem novo envio. Nota da versão em `docs/releases/v0.1.0.md`; tag, aceite real, alertas externos, backup recorrente e rotação do Secret SQS seguem pendentes até conclusão operacional.

## Diagnóstico temporário da resposta Zoug — 29/10/2026

O ingress do callback Zoug agora aceita os três tipos SMS documentados. `UNKNOWN` no DLR é persistido sem alterar o DLR público; demais códigos de submissão diferentes de `ESME_ROK` são classificados provisoriamente como `GENERAL_ERROR` conforme orientação da Zoug de que geralmente são falhas definitivas. A flag `ZOUG_CALLBACK_LOG_FULL_REQUEST` permite em HML observar corpo, cabeçalhos não secretos, status HTTP e motivo de cada chamada autenticada; padrão desligado. Ver `docs/zoug-callback.md`.
O painel Callbacks ganha uma listagem de eventos recebidos da Zoug acima da lista já existente de notificações aos clientes. Os eventos 1/2 de SMS aparecem pelo estado normalizado persistido, e MO pelo metadado de recebimento; o corpo bruto permanece somente no log temporário. A listagem respeita empresa, busca, ordenação e paginação, sem migração nova.

O adaptador de envio passou a permitir `WHITELABEL_LOG_UNEXPECTED_RESPONSE_BODY=true` para registrar o corpo completo de uma resposta HTTP 200 cujo `message_id`/`status` não confirme `sent`. A flag é `false` por padrão e não altera estado de envio, retry ou tradução de callbacks. O corpo fica limitado pela leitura HTTP existente de 64 KiB, mas pode conter dados sensíveis; ativar só durante homologação controlada, consultar stdout/Loki com acesso restrito e desligar após obter a amostra. O caso de HML com UUID válido e status diferente de `sent` continua `unknown` até o contrato da Zoug ser esclarecido; não reenviar SMS incerto.

Ingresso externo Zoug opt-in em `POST /webhooks/zoug/{token}`: hash SHA-256 do segredo e allowlist de IP, parser dos tipos 1/2/3, DLR e MO persistidos antes do 204. MO é associado ao MT por `message_id` e usa o destino do MT quando `source_addr` falta. Todo envio unitário solicita `callback_level=ALL`, independentemente da flag de ingresso; o lote Zoug ainda não documenta esse parâmetro. UUID válido retornado com status inesperado passa a ser guardado na tentativa `unknown` para reconciliação por callback, sem alterar o estado nem reenviar. Verificar proxy/origem e URL global de `/me` em HML antes de cadastrar na Zoug; contratos de status desconhecidos e RCS continuam pendentes. Detalhes em `docs/zoug-callback.md`.
# Notificações internas — 30/10/2026

Implementado após a tag `v0.1.0`: sininho e tela restritos a administradores, ocorrências persistidas por tipo, leitura individual, filtro/paginação/ordenação e preferência global de e-mail por tipo. A migração 026 é obrigatória antes dos binários novos. Todos os tipos continuam no sininho; e-mail começa desligado e usa o SMTP já configurado. Consulte [notifications.md](notifications.md). Esta mudança não altera a tag `v0.1.0` nem prova envio real de e-mail.

Atualização de 31/10/2026: abstração de envio/autenticação SMS e ingresso de webhook por provedor implementada localmente, com adaptador Zoug e migração 029 de IDs externos e reconciliação por namespace. Novo provedor ainda não configurado. A migração 029 foi aplicada em HML (ledger=1; seis tentativas e seis DLR preservados); a publicação dos binários ainda requer validação. Consulte `docs/sms-providers.md`.

Atualização de 01/11/2026: o painel passou a mostrar instantes e interpretar campos `datetime-local` no fuso `America/Sao_Paulo`, independentemente do navegador. Agendamentos, expiração, leases e persistência continuam em UTC/`TIMESTAMPTZ`; não foi alterado o fuso do servidor ou PostgreSQL nem migrados dados. Callback MO legado conserva `BRT` fixo até homologação do formato histórico. Consulte `docs/architecture.md`.

## Ajustes da auditoria de callback e status/date — 13/11/2026

O diagnóstico de callback Zoug registra apenas metadados e tamanho do payload; nunca inclui corpo ou cabeçalhos, inclusive quando o JSON não pode ser classificado como MO. `/v1/status/date` responde tanto com como sem barra final e não devolve lista parcial quando excede 100 registros: retorna indisponibilidade até confirmar o contrato de continuação. Jobs DLR/MO exigem URL salva e versão atuais, protegendo também registros antigos com versão padrão zero; o reprocessamento DLR rejeita destinos obsoletos antes de enfileirar. Migração 031 deve ser aplicada antes do binário. `go test -race ./...` sem banco, `go vet`, build dos binários, frontend lint/build/47 testes e `docker compose config --quiet` passaram. A suíte PostgreSQL foi iniciada no Compose; o primeiro teste de callback passou após a correção, mas a execução completa e a repetição isolada foram interrompidas por falta de espaço no volume PostgreSQL (`SQLSTATE 53100`), não sendo possível declarar a suíte integrada aprovada. Isso não homologa paginação nem fornecedor.

Atualização após falha do GitHub Actions em 19/11/2026: `RetryCallback` agora revalida estado, URL, versão e disponibilidade da credencial na mesma instrução SQL que recoloca o job na fila. Isso mantém o bloqueio quando a configuração muda entre a leitura e a atualização. O CI com PostgreSQL 18 será a prova integrada desta correção.
