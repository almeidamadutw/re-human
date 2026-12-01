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

- **RH**: consulta perfis da sua unidade, incluindo inativos, pela área Colaboradores.
- **Colaborador**: acessa o próprio perfil ativo e a própria unidade.
- **Perfil inativo ou ausente**: acesso ao painel bloqueado. A aplicação não cria privilégios a partir de metadados editáveis por usuários.

No Supabase, a migração em `supabase/migrations` cria as unidades, os perfis e as políticas de leitura. Para habilitar um acesso, um administrador autorizado cria a conta em **Authentication → Users** e vincula o mesmo ID a um registro de `public.profiles` com nome, função (`rh` ou `colaborador`), unidade (`sorocaba` ou `salto`) e situação ativa. O provisionamento ainda é administrativo. Mantenha o cadastro público desabilitado para um ambiente de uso interno.

## Escopo da primeira versão

A tela inicial usa a mesma navegação de cards em ambos os perfis. Férias e documentos continuam como etapas futuras.

## Colaboradores e escalas

- Em **Colaboradores**, o RH busca pessoas da unidade, filtra por situação, abre o perfil e acessa a escala de um colaborador ativo.
- Em **Escalas**, o RH filtra por mês e colaborador e pode cadastrar, corrigir horários ou cancelar um turno. A primeira versão aceita um turno ativo por pessoa e dia, com entrada e saída no mesmo dia e intervalo opcional.
- Em **Meus dados**, o colaborador pode conferir o próprio perfil e abrir **Minha escala**. No calendário mensal, os dias com turno ficam destacados. Ao selecionar uma data, ele consulta a entrada, a saída e o intervalo do próprio turno.
- A migração `create_shifts` cria as regras de acesso e mantém turnos cancelados no banco. Em produção são necessários perfis de RH e colaborador ativos e vinculados à unidade.
- A demonstração permite simular o fluxo com dados fictícios. As alterações ficam disponíveis na aba em uso ao alternar entre os dois perfis.

## Ponto, banco de horas e solicitações

- **Ponto e jornada** e **Meu ponto** mostram como consultar o espelho de marcações, identificar registros incompletos e iniciar um pedido de ajuste com a data preenchida.
- **Banco de horas** e **Meu banco de horas** mostram saldo anterior, créditos, débitos e extrato. O colaborador pode iniciar uma solicitação de compensação.
- **Minhas solicitações** e **Aprovações** formam um fluxo de demonstração. Envie um pedido como colaborador, alterne para RH na mesma aba e registre uma decisão. O colaborador pode voltar para acompanhar o histórico.
- Os exemplos e decisões são fictícios e ficam na sessão da aba. O painel autenticado informa o estado de preparação desses módulos. A integração de ponto, as regras do banco de horas e a gravação real das solicitações ainda precisam ser definidas e implementadas.

## Identidade visual

A marca completa aparece no login. Os painéis usam o globo da marca ao lado do nome RE-HUMAN, e o mesmo símbolo identifica a aba do navegador. As versões otimizadas para web ficam em `public/brand/`. A paleta de verde e carvão é compartilhada pelo login e pelos painéis.

```sh
npm run build
npm run typecheck
```
