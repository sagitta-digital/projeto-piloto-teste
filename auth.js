(() => {
  'use strict';
  const panel = document.body.dataset.page === 'panel';
  const status = document.getElementById('status');
  const errorBox = document.getElementById('error');
  const url = new URL(window.location.href);
  let client;
  let busy = false;
  let closing = false;
  let generation = 0;

  function message(text, error = false) {
    status.textContent = error ? '' : text;
    errorBox.textContent = error ? text : '';
  }

  function errorText(error) {
    const code = error && error.code;
    if (code === 'invalid_credentials') return 'E-mail ou senha incorretos. Confira os dados e tente novamente.';
    if (code === 'email_not_confirmed' || code === 'session_invalid') return 'Confirme seu e-mail e entre novamente. A sessão não pôde ser validada.';
    if (code === 'confirmation_required') return 'O cadastro retornou uma sessão antes da confirmação esperada. O acesso não foi liberado. A equipe precisa conferir a configuração de confirmação de e-mail.';
    if (code === 'weak_password') return 'A senha não atende à política do serviço. ' + (error.message || 'Escolha outra senha e tente novamente.');
    if (code === 'same_password') return 'Escolha uma senha diferente da senha atual.';
    if (code === 'user_already_exists' || code === 'email_exists') return 'Não foi possível cadastrar este endereço. Tente entrar ou recuperar sua senha.';
    if (code === 'signup_disabled') return 'O cadastro está indisponível no serviço. A equipe precisa conferir a configuração do piloto.';
    if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit' || (error && error.status === 429)) return 'O serviço limitou as tentativas. Aguarde antes de tentar novamente.';
    if (code === 'email_address_invalid') return 'Confira o endereço de e-mail informado.';
    return 'Não foi possível concluir. Confira sua conexão e tente novamente. Se persistir, a equipe precisa conferir o serviço de autenticação.';
  }

  // getUser consulta o serviço. Metadados e flags locais não autorizam acesso.
  async function verifiedUser() {
    const result = await client.auth.getUser();
    if (result.error) throw result.error;
    const user = result.data && result.data.user;
    if (!user || !user.id || !user.email_confirmed_at) throw { code: 'session_invalid' };
    return user;
  }

  function hideAccount() {
    if (!panel) return;
    document.getElementById('account').hidden = true;
    document.getElementById('user-name').textContent = '';
    document.getElementById('user-email').textContent = '';
  }

  function leavePanel(reason = 'session') {
    generation++;
    hideAccount();
    window.location.replace('auth.html?reason=' + reason);
  }

  async function validatePanel() {
    if (closing) return;
    const attempt = ++generation;
    hideAccount();
    message('Verificando sua sessão…');
    try {
      const user = await verifiedUser();
      if (attempt !== generation || closing || document.hidden) return;
      const name = user.user_metadata && user.user_metadata.name;
      document.getElementById('user-name').textContent = typeof name === 'string' && name.trim() ? name : 'Nome não informado';
      document.getElementById('user-email').textContent = user.email || '';
      document.getElementById('account').hidden = false;
      message('');
    } catch (_) {
      if (attempt === generation && !closing) leavePanel();
    }
  }

  const config = window.PILOT_AUTH_CONFIG;
  if (!config || !config.url || !config.publishableKey || !window.supabase || typeof window.supabase.createClient !== 'function') {
    message('Autenticação indisponível. A equipe precisa conferir vendor/supabase.js, supabase.createClient e auth-config.js na prévia.', true);
    return;
  }
  try {
    client = window.supabase.createClient(config.url, config.publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' }
    });
  } catch (_) {
    message('Não foi possível iniciar a autenticação. A equipe precisa conferir o SDK e a configuração pública.', true);
    return;
  }

  if (panel) {
    const logout = document.getElementById('logout');
    logout.disabled = false;
    logout.addEventListener('click', async () => {
      if (closing) return;
      closing = true;
      generation++;
      hideAccount();
      logout.disabled = true;
      message('Encerrando sua sessão…');
      try {
        const result = await client.auth.signOut({ scope: 'local' });
        if (result.error) throw result.error;
        leavePanel('logout');
      } catch (error) {
        closing = false;
        message('Não foi possível confirmar a saída. Tente sair novamente. ' + errorText(error), true);
      } finally {
        logout.disabled = false;
      }
    });
    client.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT') {
        generation++;
        hideAccount();
        if (!closing) window.location.replace('auth.html?reason=session');
      } else if (['SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED'].includes(event)) {
        generation++;
        hideAccount();
        // Não chamar outras APIs Auth dentro do callback síncrono do SDK.
        window.setTimeout(() => { if (!document.hidden) validatePanel(); }, 0);
      }
    });
    window.addEventListener('pagehide', () => { generation++; hideAccount(); });
    window.addEventListener('pageshow', () => validatePanel());
    window.addEventListener('focus', () => validatePanel());
    document.addEventListener('visibilitychange', () => {
      generation++;
      hideAccount();
      if (!document.hidden) validatePanel();
    });
    validatePanel();
    return;
  }

  const requested = url.searchParams.get('mode');
  const mode = ['signup', 'recover', 'update'].includes(requested) ? requested : 'login';
  const section = document.getElementById(mode);
  const form = document.getElementById(mode + '-form');
  const nameInput = document.getElementById('signup-name');
  nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
  const callbackError = new URLSearchParams(url.hash.slice(1)).has('error') || url.searchParams.has('error');
  if (callbackError) {
    window.history.replaceState(null, '', 'auth.html?mode=recover');
    message('O link não pôde ser validado ou expirou. Solicite um novo link de recuperação ou tente entrar após confirmar seu e-mail.', true);
    if (mode === 'update') return;
  }

  if (mode === 'update') {
    message('Validando o link e sua sessão…');
    verifiedUser().then(() => {
      section.hidden = false;
      message('Defina sua nova senha.');
    }).catch(() => {
      message('Não foi possível validar a sessão de recuperação. Solicite outro link e abra o mais recente.', true);
    });
  } else {
    section.hidden = false;
    if (!callbackError) {
      if (url.searchParams.get('reason') === 'session') message('Entre para continuar. A sessão estava ausente ou não pôde ser validada.');
      if (url.searchParams.get('reason') === 'logout') message('Você saiu da conta.');
      if (url.searchParams.has('confirmed')) message('Se seu e-mail foi confirmado pelo serviço, entre com sua senha para acessar o painel.');
      if (url.searchParams.get('reason') === 'updated') message('Senha atualizada. Entre com a nova senha.');
    }
  }

  function callback(query) {
    const target = new URL('auth.html', window.location.href);
    target.search = query;
    target.hash = '';
    return target.href;
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || section.hidden) return;
    if (mode === 'signup' && !nameInput.value.trim()) {
      nameInput.setCustomValidity('Informe seu nome.');
    }
    if (!form.reportValidity()) return;
    busy = true;
    const controls = Array.from(form.querySelectorAll('input, button'));
    const button = form.querySelector('button');
    const originalLabel = button.textContent;
    controls.forEach(control => { control.disabled = true; });
    form.setAttribute('aria-busy', 'true');
    button.textContent = 'Aguarde…';
    message('Processando sua solicitação…');
    try {
      if (mode === 'signup') {
        const result = await client.auth.signUp({
          email: document.getElementById('signup-email').value.trim(),
          password: document.getElementById('signup-password').value,
          options: { data: { name: nameInput.value.trim() }, emailRedirectTo: callback('?confirmed=1') }
        });
        if (result.error) throw result.error;
        if (result.data && result.data.session) {
          const signedOut = await client.auth.signOut({ scope: 'local' });
          if (signedOut.error) throw signedOut.error;
          throw { code: 'confirmation_required' };
        }
        message('Cadastro solicitado. Para continuar, é necessário confirmar seu endereço pelo e-mail do serviço e depois entrar. Confira também a pasta de spam. Se já possui conta, tente entrar ou recuperar sua senha.');
      } else if (mode === 'login') {
        const result = await client.auth.signInWithPassword({
          email: document.getElementById('login-email').value.trim(),
          password: document.getElementById('login-password').value
        });
        if (result.error) throw result.error;
        if (!result.data || !result.data.session) throw { code: 'session_invalid' };
        const user = await verifiedUser();
        if (user.id !== result.data.session.user.id) throw { code: 'session_invalid' };
        window.location.replace('painel.html');
      } else if (mode === 'recover') {
        const result = await client.auth.resetPasswordForEmail(document.getElementById('recover-email').value.trim(), {
          redirectTo: callback('?mode=update')
        });
        if (result.error) throw result.error;
        message('Solicitação recebida. Se o endereço puder receber a recuperação, confira o link no e-mail e na pasta de spam. A entrega depende do serviço de envio.');
      } else {
        await verifiedUser();
        const result = await client.auth.updateUser({ password: document.getElementById('update-password').value });
        if (result.error) throw result.error;
        const signedOut = await client.auth.signOut({ scope: 'local' });
        if (signedOut.error) {
          message('Senha atualizada, mas não foi possível confirmar a saída. Entre no painel e tente sair novamente antes de testar a nova senha.', true);
        } else {
          window.location.replace('auth.html?reason=updated');
        }
      }
    } catch (error) {
      message(errorText(error), true);
    } finally {
      form.querySelectorAll('input[type="password"]').forEach(input => { input.value = ''; });
      controls.forEach(control => { control.disabled = false; });
      button.textContent = originalLabel;
      form.removeAttribute('aria-busy');
      busy = false;
    }
  });
})();
