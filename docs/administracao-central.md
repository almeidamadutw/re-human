# Administração central do RE-HUMAN

## Operação

A Central de Suporte do CEO Club One lista contas ativas e inativas por unidade para o suporte autorizado. Com o chamado aprovado, o suporte pode incluir uma conta, emitir código de redefinição, ajustar nome, perfil e situação ou transferir uma conta elegível. A pessoa usa o código em **Entrar → Usar código** com o próprio e-mail.

Envie o código por um canal privado à pessoa responsável pela conta. A emissão mostra o código uma vez no momento da operação. O histórico guarda o chamado, o identificador do operador do Hub, a unidade, a ação, a situação e o horário da operação. Registre a comprovação no ticket sem incluir códigos ou senhas. A validade e as tentativas de uso do código seguem as regras configuradas no Supabase Auth.

O e-mail vincula a pessoa à conta do Supabase Auth. A administração central edita o perfil, a situação e a unidade. Uma pessoa com escala ou ponto registrados exige análise para transferência, pois o histórico pertence à unidade original. A mudança de colaborador para RH exige conferir eventuais turnos vigentes ou futuros.

O RH continua usando **Colaboradores**, **Escalas** e a importação local do relatório Excel do relógio de ponto. A importação recebe dados do arquivo escolhido pelo RH. O RE-HUMAN não possui credenciais de integração externa a administrar.

## Configuração

1. Em um ambiente isolado do RE-HUMAN, aplique as migrações Supabase, incluindo `20261202151000_central_support_rh_accounts.sql`. Mantenha desabilitado o cadastro público.
2. Configure `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e a chave privada `SUPABASE_SECRET_KEY` ou `SUPABASE_SERVICE_ROLE_KEY` no ambiente do servidor.
3. Configure `CENTRAL_SUPPORT_BRIDGE_SECRET` no servidor do RE-HUMAN e informe ao CEO Club One a origem deste ambiente e o mesmo segredo para o conector do RH. Use um valor aleatório de pelo menos 32 caracteres e mantenha a chave Supabase apenas no RE-HUMAN.
4. Confira o ciclo completo com uma conta fictícia em cada unidade. Crie a conta, use o código, faça login, redefina a senha, desative e confirme o bloqueio de acesso. Confirme que a solicitação passa pela aprovação e que o comprovante é salvo na central.

A rota de servidor `POST /api/central-suporte/administracao` aceita somente chamadas assinadas pelo Hub. O Hub valida o operador e a aprovação. O RE-HUMAN confere a assinatura e a unidade, executa a alteração e protege reenvios do mesmo identificador. A chave da API, a senha e o código de uso único não são armazenados no histórico operacional.

## Verificação local

```sh
npm run typecheck
npm run build
node --experimental-strip-types --test tests/central-support-protocol.test.mjs
```

Execute `tests/central-support-rh.sql` somente contra PostgreSQL isolado com as migrações e esquema Auth de teste. O script verifica privilégios, repetição e concorrência lógica, manutenção de escopo e bloqueio de transferência quando há ponto registrado. A verificação com Supabase Auth real usa um ambiente de teste com dados fictícios.
