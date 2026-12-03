# Projeto Piloto — Aria (Sagitta Digital)
Repositório de teste da Aria, a developer assistente da Sagitta no ANILLOS.
Fluxo: a Aria trabalha num branch "aria/...", abre um PR com prévia, e só vai para o main com aprovação do Silas.

## Integração de autenticação do piloto

Registro pré-implementação: foram lidos `docs/ARIA-AUTH.md`, a configuração pública fornecida no pedido, `index.html`, `tests/site.test.cjs` e `package.json`. O contrato informa SDK local 2.120.0 em `vendor/supabase.js`, exportando `supabase.createClient`. O conteúdo do SDK e o arquivo físico `auth-config.js` não foram disponibilizados para inspeção nesta etapa; sua disponibilidade real permanece pendente. A aplicação verifica os dois globais antes de habilitar os formulários. Nenhum deles foi alterado.

`auth.html` oferece login, cadastro e recuperação; `auth.html?mode=update` recebe a recuperação e permite definir outra senha após validação remota da identidade. `painel.html` consulta `auth.getUser()` antes de exibir nome/e-mail. Metadados de nome são somente apresentação, nunca autorização. Não há tabela, conteúdo privado adicional, edição da landing ou administrador. As senhas não são persistidas nem registradas pela aplicação; a persistência dos tokens e a renovação ficam a cargo do SDK.

O cadastro exige nome, e-mail e senha. A política de senha é aplicada pelo Supabase, sem inventar comprimento ou regras locais. Respostas de senha fraca são apresentadas como texto. Uma sessão inesperada no retorno do cadastro é encerrada e tratada como divergência da preparação, não como autorização para entrar.

### Preparação humana e validação real pendentes

- Conferir no domínio da prévia que `vendor/supabase.js` e `auth-config.js` respondem corretamente, e que `supabase.createClient` e `PILOT_AUTH_CONFIG` estão disponíveis. Conferir correspondência com o projeto exclusivo do piloto.
- Conferir no dashboard: cadastro permitido, confirmação de e-mail obrigatória e política efetiva de senha. Não desligar confirmação para contornar falhas.
- Conferir Site URL do piloto. Autorizar os retornos exatos da prévia e do domínio do piloto: `<origem e diretório>/auth.html?confirmed=1` e `<origem e diretório>/auth.html?mode=update`. A aplicação calcula esses endereços a partir da página atual. Não usar wildcard global. Confirmar também os templates de confirmação e recuperação, incluindo utilização do destino autorizado.
- Conferir provedor de envio/SMTP, destinatários autorizados, limites de envio e entrega de confirmação e recuperação. Não solicitar credenciais pelo chat.
- Com conta expressamente autorizada, validar cadastro pendente de confirmação, impedimento de acesso antes da confirmação, confirmação pelo e-mail recebido, login, senha incorreta, recarga, saída, acesso direto sem sessão, sessão expirada sem renovação e recuperação completa. Não foram criados usuários nem enviados e-mails nesta etapa.

### Testes e evidências

Executar `npm test` com as dependências existentes. Os testes de Auth usam cliente simulado e navegação interceptada, sem rede: verificam comportamento da interface, não autenticação real, entrega de e-mail, isolamento ou configuração do Supabase. Os testes adicionados ainda não foram executados nesta etapa.

Na prévia, verificar landing, login, cadastro, recuperação, atualização de senha e painel em 320, 375 e 768 px: `document.documentElement.scrollWidth <= window.innerWidth`. Repetir com erro visível e nome/e-mail longos. Conferir teclado, foco, rótulos, anúncios e alvos de pelo menos 24 × 24 px. Medir contraste de todos os textos, inclusive legendas sobre fotografias da landing; exigir 4,5:1 ou 3:1 para texto grande. As telas novas reutilizam a paleta da landing, mas não há medição visual executada nesta etapa.

Verificar separadamente a ordem dos parágrafos após títulos no DOM e sua posição visual, sem inferir uma pela outra. Registrar capturas e medições, além dos resultados reais dos fluxos. Larguras, contraste, execução dos testes e validação real continuam pendentes e devem acompanhar o encaminhamento ao Silas. Não houve criação de branch, abertura de PR, geração de prévia, merge ou publicação por esta resposta.
