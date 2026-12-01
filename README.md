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

No login, os links de recuperação e de primeiro acesso registram os pedidos na Central de Suporte do CC-ONE HUB. No painel real, **Menu → Central de suporte** abre a mesma central com RE-HUMAN e a unidade selecionados.

- **RH**: consulta perfis da sua unidade, incluindo inativos, pela área Colaboradores.
- **Colaborador**: acessa o próprio perfil ativo e a própria unidade.
- **Perfil inativo ou ausente**: acesso ao painel bloqueado. A aplicação não cria privilégios a partir de metadados editáveis por usuários.

No Supabase, a migração em `supabase/migrations` cria as unidades, os perfis e as políticas de leitura. Para habilitar um acesso, um administrador autorizado cria a conta em **Authentication → Users** e vincula o mesmo ID a um registro de `public.profiles` com nome, função (`rh` ou `colaborador`), unidade (`sorocaba` ou `salto`) e situação ativa. O provisionamento ainda é administrativo. Mantenha o cadastro público desabilitado para um ambiente de uso interno.

## Escopo da primeira versão

A tela inicial usa a mesma navegação de cards em ambos os perfis. Os módulos de férias, documentos, ponto, banco de horas e aprovações serão implementados em etapas posteriores.

## Colaboradores e escalas

- Em **Colaboradores**, o RH busca pessoas da unidade, filtra por situação, abre o perfil e acessa a escala de um colaborador ativo.
- Em **Escalas**, o RH filtra por mês e colaborador e pode cadastrar, corrigir horários ou cancelar um turno. A primeira versão aceita um turno ativo por pessoa e dia, com entrada e saída no mesmo dia e intervalo opcional.
- Em **Meus dados**, o colaborador pode conferir o próprio perfil e abrir **Minha escala**, onde vê somente os turnos ativos atribuídos a ele.
- A migração `create_shifts` cria as regras de acesso e mantém turnos cancelados no banco. Em produção são necessários perfis de RH e colaborador ativos e vinculados à unidade.
- A demonstração permite simular o fluxo com dados fictícios. As alterações ficam disponíveis na aba em uso ao alternar entre os dois perfis.

## Identidade visual

A marca completa aparece no login. Os painéis usam o globo da marca ao lado do nome RE-HUMAN, e o mesmo símbolo identifica a aba do navegador. As versões otimizadas para web ficam em `public/brand/`. A paleta de verde e carvão é compartilhada pelo login e pelos painéis.

```sh
npm run build
npm run typecheck
```
