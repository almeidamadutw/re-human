# RE-HUMAN

Portal de RH da Casal Odonto para Sorocaba e Salto, com painéis de RH e colaborador, autenticação Supabase e acessos por unidade.

## Rodar localmente

Requisitos: Node.js 22 ou superior e npm.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Abra [localhost:3000](http://localhost:3000). A [demonstração](http://localhost:3000/demo) alterna entre RH e colaborador e funciona com dados fictícios. Para habilitar a entrada real, preencha `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` com a chave publicável do projeto e mantenha a URL indicada em `.env.example`.

## Acessos

- **RH**: consulta perfis, escalas e marcações da unidade selecionada. Quem tem acesso a mais de uma unidade pode alternar pelo seletor no painel e nos módulos.
- **Colaborador**: acessa o próprio perfil ativo e a própria unidade.
- **Perfil inativo ou ausente**: acesso ao painel bloqueado. A aplicação não cria privilégios a partir de metadados editáveis por usuários.

- O login novo usa o primeiro nome sem acentos e em minúsculas, como `luiza@ceoclubhub`. Se já houver outra pessoa com o mesmo nome de usuário, use nome e sobrenome separados por ponto, como `luiza.silva@ceoclubhub`. Os logins anteriores por e-mail continuam aceitos.
- O administrador cria a conta em **Authentication → Users** com o identificador interno correspondente, como `luiza@ceoclubhub.invalid`. Esse endereço é reservado para autenticação e não recebe e-mails. Vincule o ID do Auth a `public.profiles` com nome, função (`rh` ou `colaborador`), unidade principal (`sorocaba` ou `salto`) e situação ativa. Mantenha o cadastro público desabilitado.
- Para autorizar unidades adicionais de RH, um administrador registra o ID do perfil e a unidade em `app_private.rh_unit_memberships`. A unidade principal do perfil já está liberada. O seletor mostra apenas as unidades que o banco autoriza, e ponto e escalas tratam cada unidade separadamente.

### Entrada pelo CEO Club Hub

O Hub encaminha o vínculo autorizado para `/api/hub/start` e retorna a `/api/hub/callback`. Em produção, as duas rotas usam a mesma origem HTTPS do RE-HUMAN. A entrada vai direto para `/painel` e mantém o menu, as cores e os módulos do RE-HUMAN. Quando o RE-HUMAN abre dentro do Hub, use a lateral do Hub para trocar de aplicativo, abrir chamados ou sair. O painel mantém **Início**, **Áreas do painel** e as notificações. Nos módulos, **Início** volta ao painel do RE-HUMAN. Fora da janela do Hub, continuam disponíveis **Voltar ao Hub** nos módulos e no painel, além de **Abrir chamado no Hub** e **Sair** no menu do painel. O usuário usa as unidades comuns à permissão concedida no Hub e ao seu perfil local. É possível escolher Sorocaba no RE-HUMAN com lotação em Salto quando a permissão local e a do Hub incluem Sorocaba.

1. Aplique as migrações `hub_rehuman_sessions` e `hub_rehuman_check_native_profile` ao projeto Supabase do RE-HUMAN. Publique `ceo-hub-rehuman` com `--no-verify-jwt`. A função valida o token OIDC do projeto Vercel `cczone/re-human`, ambiente `production`, e exige uma sessão ativa no Hub antes de criar ou renovar a sessão local. Ela usa a chave interna do Supabase apenas no servidor.
2. Registre no Hub as duas URLs de `https://re-human-liard.vercel.app`. Se a origem do RE-HUMAN mudar, ajuste `CEO_CLUB_RE_HUMAN_ORIGIN`. O padrão do Hub é `https://cc-one-hub.vercel.app`.
3. Valide a chegada ao painel com uma conta do Hub vinculada ao RE-HUMAN e confira as unidades disponíveis. Valide também a recusa para uma conta sem vínculo e para um acesso revogado. Durante a validação, a entrada anterior continua disponível.
4. Depois da validação, habilite a entrada exclusiva com `update app_private.hub_login_settings set exclusive = true where singleton;`. A rota `/entrar` encaminha para o Hub e o banco recusa sessões nativas que não vieram do Hub. O mesmo campo com valor `false` restaura a entrada anterior enquanto `CEO_CLUB_HUB_SSO_ONLY` estiver desabilitada.

## Escopo da primeira versão

A tela inicial usa a mesma navegação de cards em ambos os perfis.

## Colaboradores e escalas

Em **Preparar equipe**, o RH escolhe a unidade, cola os nomes das novas fichas e seleciona os acessos de colaborador que já podem ser vinculados. Também pode informar os saldos iniciais de férias para uma data de referência comum. Um campo vazio mantém o saldo pendente. O valor zero é um lançamento explícito. Antes de confirmar, o RH revisa a lista da unidade. Nomes coincidentes pedem conferência individual em **Colaboradores**. A tela mostra quantos dias já têm turno no mês e abre a escala com o colaborador selecionado.

Fichas administrativas arquivadas ficam fora do cadastro operacional e da contagem da equipe. O acesso de RH e as unidades autorizadas continuam definidos pelo perfil e pelo Hub.

- Em **Colaboradores**, o RH busca pessoas da unidade ativa por nome, cargo ou setor, filtra pela situação cadastral e cadastra ou edita dados funcionais. A ficha inclui nome completo, cargo, setor, admissão, vínculo, gestor e carga horária semanal.
- A ficha completa inclui dados de identificação, contato, endereço, emergência e chave Pix. Esses campos são carregados ao abrir a ficha e podem ser consultados ou editados pelo RH autorizado da unidade.
- Cadastros podem ser feitos antes da liberação do acesso. O RH pode associar a ficha a um perfil de colaborador já disponível na mesma unidade. A gestão do acesso fica no Hub. Perfis existentes continuam na lista e podem ter seus dados complementados.
- O colaborador vinculado consulta somente a própria ficha em **Meus dados**. Carga horária e situação na ficha são dados cadastrais. Os turnos continuam em **Escalas**.
- Aplique as migrações `create_employee_records` e `add_employee_private_details` antes de publicar a ficha completa.

- Em **Escalas**, o RH filtra por mês e colaborador e pode cadastrar, corrigir horários ou cancelar um turno. A primeira versão aceita um turno ativo por pessoa e dia, com entrada e saída no mesmo dia e intervalo opcional.
- Em **Escalas recorrentes**, o RH salva modelos 5×2 por unidade. Cada dia pode ter horários e intervalo próprios. Ao escolher as pessoas, o período e as datas a pular, a prévia contabiliza os turnos novos e preservados. A aplicação mantém os dias que já tiveram turno cadastrado ou cancelado.
- Em **Meus dados**, o colaborador pode conferir o próprio perfil e abrir **Minha escala**. No calendário mensal, os dias com turno ficam destacados. Ao selecionar uma data, ele consulta a entrada, a saída e o intervalo do próprio turno.
- A migração `create_shifts` cria as regras de acesso e mantém turnos cancelados no banco. Em produção são necessários perfis de RH e colaborador ativos e vinculados à unidade.
- A demonstração permite simular o fluxo com dados fictícios. As alterações ficam disponíveis na aba em uso ao alternar entre os dois perfis.

## Dados da empresa

- Depois de salvar a ficha principal, o RH abre **Dados da empresa** em **Colaboradores**. A seção reúne o vínculo, a remuneração base e sua periodicidade, o vale-transporte mensal e os benefícios. O valor mensal de cada benefício é opcional.
- O RH registra comissões manualmente por competência e pode indicar a meta ou referência. Lançamentos cancelados permanecem no histórico e ficam fora do total do mês.
- Cada colaborador consulta seus valores em **Meus dados → Dados da empresa**. Aplique a migração `employee_company_compensation` antes de publicar essas telas.

## Férias

- Em **Minhas férias**, o colaborador com ficha vinculada pode solicitar um período, acompanhar o histórico e cancelar pedidos pendentes.
- Em **Férias**, o RH pode registrar períodos para fichas da unidade, aprovar ou recusar solicitações e cancelar períodos. A tela permite filtrar por mês e situação.
- O RH informa o saldo inicial e a data de referência de cada ficha. A tela desconta os dias já usados e os agendados nos períodos aprovados. O calendário mensal permite conferir quem estará de férias no mesmo setor. No banco de horas, dias de escala cobertos por férias aprovadas ficam neutros. Marcações nesses dias aparecem para conferência.
- Aplique a migração `employee_vacations` antes de publicar essas telas.

## Ocorrências

- Em **Ocorrências**, o RH registra faltas, atrasos, saídas antecipadas e outros casos da unidade. Pode analisar justificativas e cancelar registros com histórico.
- Em **Minhas ocorrências**, o colaborador consulta seus registros e envia justificativas. Aplique a migração `employee_occurrences` antes de publicar as telas.

## Documentos

Em **Documentos**, o RH seleciona uma ficha da unidade e envia um PDF, JPG ou PNG de até 10 MiB. Em **Meus documentos**, cada colaborador pode baixar os arquivos disponíveis na própria ficha. A migração `employee_documents` configura o armazenamento privado e as permissões.

Em **Checklist de admissão**, o RH confere o preenchimento dos dados pessoais, profissionais e de pagamento e solicita documentos. Em **Minha admissão**, o colaborador envia o arquivo pedido. O RH pode conferir ou pedir correção com motivo. Os envios e decisões ficam no histórico da solicitação.

## Recrutamento

Em **Currículos e vagas**, o RH publica e edita oportunidades da unidade, encerra ou reabre inscrições, registra candidatos externos e atualiza a etapa de cada candidatura. Em **Vagas internas**, o colaborador consulta as vagas abertas, candidata-se e acompanha suas próprias candidaturas, inclusive depois do encerramento da vaga. O currículo em PDF é opcional e fica em armazenamento privado.

Se o envio falhar, a candidatura permite retomar o anexo. Se o Storage tiver recebido um objeto incompatível com o tamanho ou tipo informado, a nova tentativa usa outro caminho. O objeto inválido fica privado e pode exigir limpeza administrativa.

## Relatórios

Em **Relatórios**, o RH escolhe a unidade, o mês e, se quiser, um colaborador. A tela reúne ponto, banco de horas, férias e ocorrências. O CSV exporta os dados do período com o filtro selecionado.

## Ponto, banco de horas e solicitações

- Em **Ponto e jornada**, o RH importa o arquivo Excel `.xlsx` original do aparelho. O navegador lê a aba **Registros** sem enviar o arquivo. Na conferência, o RH vincula os códigos da planilha às pessoas da unidade ou escolhe ignorá-los e vê quantas marcações serão inseridas antes de confirmar.
- O RH pode guardar o vínculo entre o código do relógio e o colaborador ao confirmar a importação. A próxima planilha da mesma unidade já abre com esses vínculos selecionados. Alterações valem para as importações seguintes e preservam o histórico de batidas.
- Após confirmar, o sistema registra apenas as marcações vinculadas aos colaboradores. Reimportar a mesma pessoa, data e horário não insere outra batida. O RH filtra a unidade por mês e pessoa, e em **Meu ponto** o colaborador vê as próprias batidas originais por dia. O sistema preserva os horários do aparelho sem classificar entrada, intervalo e saída automaticamente.
- Na demo, **Ponto e jornada** e **Meu ponto** continuam mostrando marcações fictícias, situações e o caminho para solicitar um ajuste.
- Em **Minhas solicitações**, o colaborador envia pedidos de ajuste de ponto ou compensação de horas e acompanha a decisão. É possível iniciar os pedidos pelo **Meu ponto** e pelo **Meu banco de horas**.
- Em **Aprovações**, o RH consulta os pedidos da unidade selecionada e pode aprovar ou recusar cada pedido pendente, com observação opcional. O histórico registra o responsável e a data da decisão. Aplique a migração `create_employee_requests` antes de publicar essas telas.
- Em ajustes de ponto, o RH confirma se a batida deve ser adicionada, substituída ou removida ao aprovar o pedido. Ajustes já aprovados antes desse fluxo podem ser completados em **Aprovações**. A marcação importada continua disponível no espelho de ponto, e o histórico guarda a operação usada na apuração.
- **Banco de horas** e **Meu banco de horas** mostram o saldo apurado no histórico disponível, créditos, débitos e extrato por mês. O RH pode filtrar por colaborador dentro da unidade selecionada. O colaborador pode iniciar uma solicitação de compensação.
- O cálculo compara a escala descontando o intervalo com as batidas válidas em pares de entrada e saída. A compensação aprovada é identificada dentro do débito correspondente para que a falta de horas seja contada uma vez. Compensação de jornada inteira também pode ser confirmada em um dia sem batidas.
- Dias com dados insuficientes ficam para conferência fora do saldo apurado. A data atual entra na apuração a partir do dia seguinte, no horário de São Paulo. O saldo pode mudar quando a escala, as batidas ou as decisões forem atualizadas. Os exemplos e decisões da demo ficam na sessão da aba.
- Aplique as migrações `structure_employee_point_adjustments` e `read_hour_bank_inputs` antes de publicar o banco de horas.

## Fechamento do ponto e pendências

Em **Fechamento do ponto**, o RH seleciona um mês encerrado e um colaborador, confere os dias e resolve solicitações pendentes. Se houver dias sem apuração, é preciso registrar uma ressalva para fechar. O colaborador acessa **Meu espelho de ponto** para consultar e imprimir a versão fechada. Uma reabertura exige motivo e fica no histórico do RH.

O painel do RH reúne os pedidos de ajuste, compensação, férias, justificativas e documentos de admissão enviados para conferência nas unidades autorizadas. Selecionar uma pendência abre o registro na unidade correspondente. O sino do colaborador reúne as decisões sobre seus pedidos e as atualizações nos documentos de admissão.

## Identidade visual

A marca completa aparece no login. Os painéis usam o globo da marca ao lado do nome RE-HUMAN, e o mesmo símbolo identifica a aba do navegador. As versões otimizadas para web ficam em `public/brand/`. A paleta de verde e carvão é compartilhada pelo login e pelos painéis.

```sh
npm run build
npm run typecheck
```

## Modo beta e Métricas

A opção **Modo beta** fica no início do painel para quem tem suporte ativo no HUB. Alterne entre RH e Colaborador para testar as abas com dados fictícios. As permissões da conta real continuam iguais. Em demonstração, alguns módulos mostram prévias de leitura. A simulação de documentos exibe os metadados do arquivo escolhido sem enviá-lo. Use apenas dados de teste.

A partir da migração de Métricas, operações confirmadas em sessões ativas do HUB são contabilizadas por responsável, unidade, tipo de ação e dia de São Paulo. Várias linhas da mesma operação, como uma importação de ponto, contam uma vez por tipo e unidade na transação. O histórico anterior não é reconstruído. A consulta agregada requer a credencial do conector do HUB.

Para validar o banco localmente, configure PGLITE_MODULE com o caminho de pglite/dist/index.js e execute `node tests/run-hub-metrics.mjs`.

### Detalhamento de RH no painel de Métricas

No HUB, abra **Métricas**, escolha **RE-HUMAN** e use **Distribuição** ou **Registro de ações**. As ações anteriores continuam disponíveis. A migração `20261228135000_hub_hr_activity.sql` identifica áreas como escalas, ponto, cadastro, férias, solicitações, admissão e recrutamento. As novas decisões distinguem aprovação, recusa, cancelamento, encerramento e reabertura, conforme o processo. A alteração de status substitui o evento genérico da mesma edição.

O autor é quem realizou a operação em uma sessão válida do HUB com acesso à unidade. A unidade vem da operação ou do cadastro da pessoa envolvida. Nomes de candidatos e pacientes, conteúdo de documentos, justificativas e valores não integram o relatório. O registro mantém uma ação de cada tipo por transação, responsável e unidade. Importações em lote continuam sendo uma operação. O histórico começou em 23/12/2026. Não são inferidos resultados a partir do estado atual de cadastros antigos.
