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

A tela inicial usa a mesma navegação de cards em ambos os perfis. Colaboradores e Meus Dados já consultam o banco de acordo com as permissões. Os outros cards mostram o status de cada módulo. Escalas, férias, documentos, ponto, aprovações e os demais processos terão implementação própria. A integração com o financeiro depende de definição posterior.

## Identidade visual

A marca completa aparece no login. Os painéis usam o globo da marca ao lado do nome RE-HUMAN, e o mesmo símbolo identifica a aba do navegador. As versões otimizadas para web ficam em `public/brand/`. A paleta de verde e carvão é compartilhada pelo login e pelos painéis.

```sh
npm run build
npm run typecheck
```
