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

## Escopo da primeira versão

A tela inicial usa a mesma navegação de cards em ambos os perfis. Férias e documentos continuam como etapas futuras.

## Colaboradores e escalas

- Em **Colaboradores**, o RH busca pessoas da unidade, filtra por situação, abre o perfil e acessa a escala de um colaborador ativo.
- Em **Escalas**, o RH filtra por mês e colaborador e pode cadastrar, corrigir horários ou cancelar um turno. A primeira versão aceita um turno ativo por pessoa e dia, com entrada e saída no mesmo dia e intervalo opcional.
- Em **Meus dados**, o colaborador pode conferir o próprio perfil e abrir **Minha escala**. No calendário mensal, os dias com turno ficam destacados. Ao selecionar uma data, ele consulta a entrada, a saída e o intervalo do próprio turno.
- A migração `create_shifts` cria as regras de acesso e mantém turnos cancelados no banco. Em produção são necessários perfis de RH e colaborador ativos e vinculados à unidade.
- A demonstração permite simular o fluxo com dados fictícios. As alterações ficam disponíveis na aba em uso ao alternar entre os dois perfis.

## Ponto, banco de horas e solicitações

- Em **Ponto e jornada**, o RH importa o arquivo Excel `.xlsx` original do aparelho. O navegador lê a aba **Registros** sem enviar o arquivo. Na conferência, o RH vincula os códigos da planilha às pessoas da unidade ou escolhe ignorá-los e vê quantas marcações serão inseridas antes de confirmar.
- Após confirmar, o sistema registra apenas as marcações vinculadas aos colaboradores. Reimportar a mesma pessoa, data e horário não insere outra batida. O RH filtra a unidade por mês e pessoa, e em **Meu ponto** o colaborador vê as próprias batidas originais por dia. O sistema preserva os horários do aparelho sem classificar entrada, intervalo e saída automaticamente.
- Na demo, **Ponto e jornada** e **Meu ponto** continuam mostrando marcações fictícias, situações e o caminho para solicitar um ajuste.
- **Banco de horas** e **Meu banco de horas** mostram saldo anterior, créditos, débitos e extrato. O colaborador pode iniciar uma solicitação de compensação.
- **Minhas solicitações** e **Aprovações** formam um fluxo de demonstração. Envie um pedido como colaborador, alterne para RH na mesma aba e registre uma decisão. O colaborador pode voltar para acompanhar o histórico.
- Os exemplos e decisões da demo são fictícios e ficam na sessão da aba. As regras do banco de horas e a gravação real das solicitações continuam em preparação.

## Identidade visual

A marca completa aparece no login. Os painéis usam o globo da marca ao lado do nome RE-HUMAN, e o mesmo símbolo identifica a aba do navegador. As versões otimizadas para web ficam em `public/brand/`. A paleta de verde e carvão é compartilhada pelo login e pelos painéis.

```sh
npm run build
npm run typecheck
```

## Entrada pelo CEO Club Hub

O RH usa o cadastro existente e as permissões do Supabase para consultar funcionários, escalas e ponto. A vinculação no Hub usa o UUID exato de um perfil ativo, o papel local (`rh` ou `colaborador`) e os IDs de unidade autorizados. O painel usa a interseção das unidades liberadas nas duas bases.

Configure `CEO_HUB_ORIGIN`, `CEO_HUB_RE_HUMAN_SECRET` (segredo exclusivo de pelo menos 32 caracteres) e a chave de servidor do projeto RH (`SUPABASE_SECRET_KEY` ou `SUPABASE_SERVICE_ROLE_KEY`) antes de habilitar o Hub. Registre `/api/hub/start` e `/api/hub/callback/re-human` na origem HTTPS do RH. Com o Hub habilitado, `/entrar` inicia a autorização com PKCE. O servidor confere o vínculo a cada acesso e mantém o token local em cookie cifrado, HttpOnly. Ao expirar, abra o RH novamente pelo Hub. A demonstração continua em `/demo`.

No corte de produção, valide um colaborador, um RH com duas unidades, a revogação e os navegadores utilizados pela equipe. Revise credenciais e sessões locais emitidas antes da troca no projeto Supabase. A configuração do Hub altera o aplicativo; provedores e sessões do projeto Supabase têm configuração própria.

Verificação local com Hub e Supabase simulados: entrada autorizada no painel, recusa de callback sem prova ou com estado incorreto, negação de unidade não habilitada e bloqueio do painel após revogação.

A migração `hub_native_session_gate` exige uma sessão registrada pelo servidor do Hub para chamadas autenticadas à API de dados, ao Storage e às tabelas existentes na publicação Realtime. Aplique-a somente durante a virada coordenada, com o novo adaptador e os vínculos prontos. Antes de ativá-la, confira os outros clientes desse projeto e qualquer hook PostgREST existente. As tarefas com service role preservam sua autorização própria.

Para um colaborador novo, o suporte escolhe **Criar perfil** no Hub e autoriza as unidades. Aplique também a migração `provision_hub_profiles`. Na primeira entrada autorizada, o servidor cria o perfil com o UUID reservado pelo Hub. Um colaborador recebe uma unidade. RH pode receber Sorocaba e Salto. Novas tentativas retomam o mesmo cadastro. Contas existentes precisam de vínculo explícito para preservar o histórico. A colaboradora usa apenas a credencial do Hub.

Para vincular um cadastro anterior, o suporte pode buscar o nome no Hub dentro de uma unidade. A consulta entre servidores retorna somente o nome, o UUID local, o perfil e as unidades válidas de até 35 cadastros ativos.
