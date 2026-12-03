# Desafio de autenticação — contrato para a equipe Aria

## Base preparada pelo Codex (não é a funcionalidade)
- Projeto Supabase exclusivo: projetos-teste-piloto.
- `auth-config.js`: URL e chave PUBLICÁVEL do cliente. Nunca usar service_role, chave secreta ou banco do ANILLOS.
- `vendor/supabase.js`: SDK @supabase/supabase-js 2.120.0, local, versão fixa, exporta global `supabase.createClient`. Carregar antes do código da aplicação, junto de auth-config.js. Não alterar SDK/configuração.
- Recriação do SDK pelo mantenedor: `node scripts/build-auth-sdk.cjs`; dependências e lockfile versionados. Sem build obrigatório na Vercel.
- E-mail habilitado, cadastro permitido e confirmação de e-mail exigida na consulta de preparação. Nenhum usuário foi criado, nenhum e-mail enviado.

## Responsabilidade dos agentes
Criar as telas e lógica em branch própria, após autorização no ANILLOS: cadastro (nome/email/senha), login, recuperar senha, painel e sair. Preservar a landing page. Nome é informação de exibição, nunca permissão. Usar API do SDK, não guardar senha, não simular autenticação com localStorage ou flag.

Neste primeiro desafio, painel mostra informações já públicas da landing page e o nome/email do próprio usuário autenticado. Não criar tabela ou prometer proteção de conteúdo público. A segurança real vem da validação da sessão pelo serviço; se houver dados privados adicionais, interromper e solicitar tabela com políticas RLS antes de implementar esse acesso.

Planejar em incrementos de até três arquivos novos por etapa, limite atual do executor. Exemplo: autenticação HTML, controlador JS e painel HTML; reutilizar estilos existentes. Não refatorar todo o site.

## Testes a escrever pelo Qualidade
- Fluxos com cliente Auth simulado: cadastro aguardando confirmação (sessão nula), login válido/inválido, erro de rede, botão ocupado, logout e sessão ausente/expirada.
- Não executar rede ou usar credenciais reais no GitHub Actions. Simulação não prova configuração do serviço ou segurança do banco.
- Declarar no relatório quais cenários exigem validação real. Não afirmar que email foi entregue nem que proteção RLS existe sem testar.

## Validação real antes de publicação funcional
- Mantenedor confere Site URL e redirect allowlist para o domínio do piloto e callback definido pelos agentes. Não habilitar wildcard global de redirecionamento.
- Conferir SMTP: o envio padrão do Supabase é limitado; testar confirmação/recuperação somente com destinatários autorizados. Não desligar confirmação para contornar falha.
- Com conta de teste do dono: confirmar cadastro, login, recarregar, sair, acesso direto ao painel sem sessão, recuperação e sessão expirada.
- Se forem incluídos dados privados: dois usuários distintos, negar leitura/escrita cruzada na API, além da interface; RLS obrigatória. Isso não foi implementado na preparação.

A preparação NÃO altera configuração do Auth, SMTP, usuários ou schema. Redirecionamentos e entrega de email ainda precisam ser conferidos no dashboard. O app não está pronto e não deve ser apresentado como feito pelo Codex: será implementado pelos agentes.

Referências: https://supabase.com/docs/guides/auth/passwords e https://supabase.com/docs/guides/auth/redirect-urls e https://supabase.com/docs/guides/auth/auth-smtp
