# Carga Postman do SMS sandbox

Há três execuções de lote imediato e uma de agendamento para `POST /v1/send`:

| Cenário | Coleção | Dados | Chamadas | Mensagens |
| --- | --- | --- | ---: | ---: |
| Lotes 5k | `sms-load-batch-5k.postman_collection.json` | `sms-load-batch-5k.postman-data.json` | 25 | 5.000 (200 por chamada) |
| Lotes 10k | `sms-load-batch-10k.postman_collection.json` | `sms-load-batch-10k.postman-data.json` | 50 | 10.000 (200 por chamada) |
| Unitário | `sms-load-single-10k.postman_collection.json` | `sms-load-single-10k.postman-data.json` | 10.000 | 10.000 (1 por chamada) |

Para validar apenas uma chamada antes da carga, use `sms-single-request.postman_collection.json` com `sms-single-request.postman-data.json`. No Runner, carregue esse arquivo de dados e rode **1 iteração**.

Para testar agendamento, use `sms-load-scheduled-5k.postman_collection.json` com `sms-load-scheduled-5k.postman-data.json`: são 25 chamadas de 200, totalizando 5.000 mensagens. O script `run-scheduled-5k.sh` executa este cenário pela linha de comando via Newman (veja abaixo).

Os destinos são números sintéticos aleatórios de 11 dígitos; cada chamada tem `correlationId` exclusivo. Os dados devem ser usados somente com uma credencial e um ambiente Zoug sandbox.

## Configurar no Postman

1. Importe a coleção do cenário escolhido e crie/seleciona um Environment.
2. Defina `baseUrl` como `https://21gateway-back.3035service.com` ou localhost, e preencha `apiUsername` e `apiPassword` da credencial técnica de sandbox. Não grave credenciais nos arquivos.
3. Confirme que o ambiente está ligado ao sandbox da Zoug e então defina `sandboxConfirmed=true`. A coleção pula chamadas se essa confirmação faltar ou se o host não for HML/localhost.
4. No Collection Runner, selecione o arquivo de dados do cenário e configure o delay conforme o modo de envio:
   - **SQS (`SMS_SQS_ENABLED=true`)**: use **0 ms**. A API apenas persiste e enfileira; não há rate limit por requisição nem round-trip ao PostgreSQL para controle de envio. A autenticação é cacheada após a primeira chamada (TTL 10 s), eliminando o custo do Argon2id nas iterações seguintes.
   - **Síncrono (padrão)**: use **1100 ms**. O limite de uma requisição por segundo por credencial é aplicado pela aplicação.
5. Execute um cenário por vez. A coleção interrompe o Runner se a resposta não for HTTP 200 com o número esperado de resultados `OK`/código 5. Não reinicie a execução sem reconciliar os `id_sms` e os resultados incertos.

### Variáveis adicionais para o cenário agendado

No Environment selecionado pelo Runner, configure:

| Variável | Formato | Exemplo |
| --- | --- | --- |
| `scheduledDate` | `YYYY-MM-DD` | `2026-12-15` |
| `scheduledTime` | `HH:mm` (24 horas) | `15:30` |
| `scheduledTimezone` | offset UTC `+/-HH:MM` | `-03:00` |

O pre-request script converte essas variáveis para Unix em segundos e preenche `scheduledDate` nos 200 SMS imediatamente antes de cada chamada. Altere os valores do Environment antes de iniciar uma execução para mudar o horário. Escolha um horário futuro, posterior ao término previsto da admissão dos 5.000 registros, para evitar que o worker comece a despachá-los durante o teste.

O ambiente de destino precisa estar preparado para agendamento: migrações até a **014**, `SCHEDULER_ENABLED=true` nos processos necessários, worker SQS configurado/ativo e `SCHEDULED_CONTENT_KEY` válida conforme o runbook. Confirme isso com a equipe responsável pelo ambiente antes do Runner; esta coleção não habilita esses recursos.

Com SQS e delay 0 ms, o cenário de lotes 5k (25 iterações) deve completar em poucos segundos; 10k em menos de um minuto. No modo síncrono com 1100 ms, o de lotes 5k leva cerca de 28 s, o de 10k cerca de 55 s e o unitário cerca de 3h03. Esses tempos não incluem o processamento assíncrono da fila SQS/worker.

## Interpretação e cautelas

Com `SMS_SQS_ENABLED=true` no HML, `OK`/código 5 confirma aceite durável pela aplicação para processamento; não confirma aceite da Zoug nem entrega ao aparelho. A fila continua sendo processada depois que o Runner termina. Acompanhe fila, estados e logs operacionais.

Cada mensagem possui uma referência de rastreamento, não uma chave de idempotência. A aplicação não repete automaticamente envios de resultado incerto. Não repita uma execução interrompida sem reconciliar os registros antes.

O cenário unitário causa muito mais chamadas e pode acionar callbacks e retries do sandbox. Os registros recentes mostraram callbacks recebidos com `404 invalid_provider_or_token`; considere esse volume ao monitorar o teste. A credencial 21gw5 também recebeu `422` da Zoug por enviar `callback_level` sem `callback_url`; use uma credencial de sandbox cujo contrato esteja preparado para esse fluxo.

## Executar pela linha de comando (Newman)

O script `run-scheduled-5k.sh` executa o cenário de agendamento 5k sem abrir o Postman:

```sh
export API_USERNAME=seu_usuario
export API_PASSWORD=sua_senha
export SCHEDULED_DATE=2026-12-30
export SCHEDULED_TIME=14:00
# Opcional: BASE_URL, SCHEDULED_TIMEZONE, REQUEST_DELAY
bash ops/postman/run-scheduled-5k.sh
```

Variáveis obrigatórias: `API_USERNAME`, `API_PASSWORD`, `SCHEDULED_DATE` (`YYYY-MM-DD`) e `SCHEDULED_TIME` (`HH:mm`). Nunca grave credenciais no arquivo. O script gera dados frescos automaticamente, cria um arquivo de ambiente temporário e chama `npx newman`. O delay padrão é `REQUEST_DELAY=1` (Newman exige ≥ 1 ms); no modo SQS `REQUEST_DELAY=1` continua seguro pois a API apenas persiste e enfileira.

Requisitos: Node 24, `npx` disponível no PATH. Para usar `newman` instalado globalmente em vez de `npx`, defina `NEWMAN_CMD=newman` antes de chamar o script.

## Gerar novamente os dados

Gerar dados frescos antes de cada execução garante `correlationId` únicos por run:

```sh
node ops/postman/generate-sms-load.mjs --mode batch --records 5000 --out ops/postman/sms-load-batch-5k.postman-data.json
node ops/postman/generate-sms-load.mjs --mode batch
node ops/postman/generate-sms-load.mjs --mode single
node ops/postman/generate-sms-load.mjs --mode scheduled
```

O modo `batch` sem `--records` gera 10.000 mensagens em 50 lotes de 200; `--records 5000` gera 5.000 em 25 lotes; `single` gera 10.000 chamadas de uma mensagem; `scheduled` gera 5.000 mensagens em 25 lotes de 200. Para escolher outro destino de arquivo, informe `--out caminho.json`.
