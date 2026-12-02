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

No login, os links de recuperação e de primeiro acesso registram os pedidos na Central de Suporte do CEO Club One. No painel real, **Menu → Central de suporte** abre a central com RE-HUMAN e a unidade selecionados.

- **RH**: consulta perfis da sua unidade, incluindo inativos, pela área Colaboradores.
- **Colaborador**: acessa o próprio perfil ativo e a própria unidade.
- **Perfil inativo ou ausente**: acesso ao painel bloqueado. A aplicação não cria privilégios a partir de metadados editáveis por usuários.

No CEO Club One, **Central de Suporte → Acessos → RE-HUMAN** consulta as contas por unidade. Com o chamado aprovado, o suporte cria a conta, emite um código individual ou altera nome, perfil e situação. A transferência de unidade está disponível para contas sem ponto ou escala registrados. Antes de promover um colaborador para RH, revise os turnos atuais e futuros.

Entregue o código de uso único à pessoa em um canal privado. Ela define a senha em **Entrar → Usar código**, com o e-mail vinculado à conta. Consulte [a administração central de acessos](docs/administracao-central.md) para configurar e validar a integração.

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
