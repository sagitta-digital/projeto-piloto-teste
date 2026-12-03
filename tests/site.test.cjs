const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');
const { runInNewContext } = require('node:vm');

// Cliente e navegação simulados: estes testes não fazem requisições ao Supabase.
function authPage(file = 'auth.html', query = '', overrides = {}) {
  const dom = new JSDOM(readFileSync(file, 'utf8'), {
    url: `https://example.test/${file}${query}`, pretendToBeVisual: true
  });
  const user = { id: 'usuario-simulado', email_confirmed_at: '2026-01-01T00:00:00Z', email: 'teste@example.test', user_metadata: { name: '<b>Nome de teste</b>' } };
  const redirects = [], callbacks = [];
  let listener;
  const auth = {
    getUser: async () => ({ data: { user }, error: null }),
    signUp: async () => ({ data: { session: null }, error: null }),
    signInWithPassword: async () => ({ data: { session: { user } }, error: null }),
    signOut: async () => ({ error: null }),
    resetPasswordForEmail: async () => ({ error: null }),
    updateUser: async () => ({ data: { user }, error: null }),
    onAuthStateChange(fn) { listener = fn; return { data: { subscription: { unsubscribe() {} } } }; },
    ...overrides
  };
  const browser = {
    location: { href: dom.window.location.href, replace: url => redirects.push(url) },
    history: dom.window.history,
    PILOT_AUTH_CONFIG: { url: 'https://example.test', publishableKey: 'chave-simulada' },
    supabase: { createClient: () => ({ auth }) },
    addEventListener: dom.window.addEventListener.bind(dom.window),
    setTimeout: fn => { callbacks.push(fn); }
  };
  runInNewContext(readFileSync('auth.js', 'utf8'), {
    window: browser, document: dom.window.document, URL, URLSearchParams
  });
  return {
    dom, d: dom.window.document, redirects, auth, user,
    event(type) { listener(type); while (callbacks.length) callbacks.shift()(); }
  };
}
const settleAuth = () => new Promise(resolve => setImmediate(resolve));
function submitAuth(page, id) {
  page.d.getElementById(id).dispatchEvent(new page.dom.window.Event('submit', { bubbles: true, cancelable: true }));
}
function fillAuth(page, prefix) {
  page.d.getElementById(`${prefix}-email`).value = 'teste@example.test';
  const password = page.d.getElementById(`${prefix}-password`);
  if (password) password.value = 'senha-somente-simulada';
}

test('Auth simulado: cadastro exige nome e aguarda confirmação, sem abrir painel', async () => {
  let calls = 0;
  const p = authPage('auth.html', '?mode=signup', {
    signUp: async input => {
      calls++;
      assert.equal(input.options.data.name, 'Nome de teste');
      assert.equal(input.options.emailRedirectTo, 'https://example.test/auth.html?confirmed=1');
      return { data: { session: null }, error: null };
    }
  });
  fillAuth(p, 'signup');
  p.d.getElementById('signup-name').value = '   ';
  submitAuth(p, 'signup-form');
  assert.equal(calls, 0);
  p.d.getElementById('signup-name').value = ' Nome de teste ';
  p.d.getElementById('signup-name').dispatchEvent(new p.dom.window.Event('input'));
  submitAuth(p, 'signup-form');
  await settleAuth();
  assert.equal(calls, 1);
  assert.match(p.d.getElementById('status').textContent, /confirmar/i);
  assert.deepEqual(p.redirects, []);
  assert.equal(p.d.getElementById('signup-password').value, '');
  p.dom.window.close();
});

test('Auth simulado: login válido depende de identidade confirmada pelo serviço', async () => {
  let checks = 0;
  const p = authPage();
  p.auth.getUser = async () => { checks++; return { data: { user: p.user }, error: null }; };
  fillAuth(p, 'login');
  submitAuth(p, 'login-form');
  await settleAuth();
  assert.equal(checks, 1);
  assert.equal(p.redirects[0], 'painel.html');
  p.dom.window.close();

  const unconfirmed = authPage('auth.html', '', {
    getUser: async () => ({
      data: { user: { id: 'usuario-simulado', email_confirmed_at: null } },
      error: null
    })
  });
  fillAuth(unconfirmed, 'login');
  submitAuth(unconfirmed, 'login-form');
  await settleAuth();
  assert.deepEqual(unconfirmed.redirects, []);
  assert.match(unconfirmed.d.getElementById('error').textContent, /Confirme seu e-mail/i);
  assert.equal(unconfirmed.d.getElementById('login-password').value, '');
  assert.equal(unconfirmed.d.querySelector('#login-form button').disabled, false);
  unconfirmed.dom.window.close();
});

test('Auth simulado: senha incorreta e falha de rede permitem nova tentativa', async () => {
  for (const network of [false, true]) {
    const p = authPage('auth.html', '', {
      signInWithPassword: async () => {
        if (network) throw new TypeError('rede simulada indisponível');
        return { error: { code: 'invalid_credentials' } };
      }
    });
    fillAuth(p, 'login');
    submitAuth(p, 'login-form');
    await settleAuth();
    assert.match(p.d.getElementById('error').textContent, network ? /conexão/i : /senha incorretos/i);
    assert.equal(p.d.querySelector('#login-form button').disabled, false);
    assert.deepEqual(p.redirects, []);
    assert.equal(p.d.getElementById('login-password').value, '');
    p.dom.window.close();
  }
});

test('Auth simulado: envio ocupado bloqueia duplicação', async () => {
  let complete, calls = 0;
  const p = authPage('auth.html', '', {
    signInWithPassword: () => { calls++; return new Promise(resolve => { complete = resolve; }); }
  });
  fillAuth(p, 'login');
  submitAuth(p, 'login-form');
  submitAuth(p, 'login-form');
  assert.equal(calls, 1);
  assert.equal(p.d.querySelector('#login-form button').disabled, true);
  complete({ error: { code: 'invalid_credentials' } });
  await settleAuth();
  assert.equal(p.d.querySelector('#login-form button').disabled, false);
  p.dom.window.close();
});

test('Auth simulado: painel e recarga verificam identidade e não interpretam nome como HTML', async () => {
  for (let reload = 0; reload < 2; reload++) {
    const p = authPage('painel.html');
    assert.equal(p.d.getElementById('account').hidden, true);
    await settleAuth();
    assert.equal(p.d.getElementById('account').hidden, false);
    assert.equal(p.d.getElementById('user-name').textContent, '<b>Nome de teste</b>');
    assert.equal(p.d.getElementById('user-name').children.length, 0);
    p.dom.window.close();
  }
});

test('Auth simulado: sessão ausente, expirada ou não confirmada não revela painel', async () => {
  for (const result of [
    { data: { user: null }, error: null },
    { data: { user: null }, error: { code: 'refresh_token_not_found' } },
    { data: { user: { id: 'simulado', email_confirmed_at: null } }, error: null }
  ]) {
    const p = authPage('painel.html', '', { getUser: async () => result });
    await settleAuth();
    assert.equal(p.d.getElementById('account').hidden, true);
    assert.equal(p.d.getElementById('user-name').textContent, '');
    assert.equal(p.redirects[0], 'auth.html?reason=session');
    p.dom.window.close();
  }
});

test('Auth simulado: saída limpa os dados e encerra a sessão local', async () => {
  let scope;
  const p = authPage('painel.html', '', { signOut: async options => { scope = options.scope; return { error: null }; } });
  await settleAuth();
  p.d.getElementById('logout').click();
  assert.equal(p.d.getElementById('account').hidden, true);
  assert.equal(p.d.getElementById('user-name').textContent, '');
  await settleAuth();
  assert.equal(scope, 'local');
  assert.equal(p.redirects[0], 'auth.html?reason=logout');
  p.dom.window.close();
});

test('Auth simulado: perda de sessão em outra aba remove usuário anterior', async () => {
  const p = authPage('painel.html');
  await settleAuth();
  p.event('SIGNED_OUT');
  assert.equal(p.d.getElementById('account').hidden, true);
  assert.equal(p.d.getElementById('user-email').textContent, '');
  assert.equal(p.redirects[0], 'auth.html?reason=session');
  p.dom.window.close();
});

test('Auth simulado: recuperação usa callback explícito e não afirma entrega', async () => {
  let destination;
  const p = authPage('auth.html', '?mode=recover', {
    resetPasswordForEmail: async (email, options) => { destination = options.redirectTo; return { error: null }; }
  });
  fillAuth(p, 'recover');
  submitAuth(p, 'recover-form');
  await settleAuth();
  assert.equal(destination, 'https://example.test/auth.html?mode=update');
  assert.match(p.d.getElementById('status').textContent, /Se o endereço/i);
  assert.deepEqual(p.redirects, []);
  p.dom.window.close();
});

test('Auth simulado: cadastro ocupado bloqueia duplicação e rejeita sessão inesperada', async () => {
  let complete, calls = 0, logoutScope;
  const p = authPage('auth.html', '?mode=signup', {
    signUp: () => { calls++; return new Promise(resolve => { complete = resolve; }); },
    signOut: async options => { logoutScope = options.scope; return { error: null }; }
  });
  fillAuth(p, 'signup');
  p.d.getElementById('signup-name').value = 'Nome de teste';
  submitAuth(p, 'signup-form');
  submitAuth(p, 'signup-form');
  assert.equal(calls, 1);
  assert.equal(p.d.querySelector('#signup-form button').disabled, true);
  assert.equal(p.d.getElementById('signup-form').getAttribute('aria-busy'), 'true');
  complete({ data: { session: { user: p.user } }, error: null });
  await settleAuth();
  assert.equal(logoutScope, 'local');
  assert.deepEqual(p.redirects, []);
  assert.match(p.d.getElementById('error').textContent, /configuração de confirmação de e-mail/i);
  assert.equal(p.d.getElementById('signup-password').value, '');
  assert.equal(p.d.querySelector('#signup-form button').disabled, false);
  assert.equal(p.d.getElementById('signup-form').hasAttribute('aria-busy'), false);
  p.dom.window.close();
});

test('Auth simulado: política de senha e falha de rede no cadastro permitem nova tentativa', async () => {
  for (const network of [false, true]) {
    let calls = 0;
    const p = authPage('auth.html', '?mode=signup', {
      signUp: async () => {
        calls++;
        if (calls > 1) return { data: { session: null }, error: null };
        if (network) throw new TypeError('rede simulada indisponível');
        return { error: { code: 'weak_password', message: 'Política simulada.' } };
      }
    });
    fillAuth(p, 'signup');
    p.d.getElementById('signup-name').value = 'Nome de teste';
    submitAuth(p, 'signup-form');
    await settleAuth();
    assert.match(p.d.getElementById('error').textContent, network ? /conexão/i : /política do serviço/i);
    assert.equal(p.d.getElementById('signup-password').value, '');
    assert.equal(p.d.querySelector('#signup-form button').disabled, false);
    fillAuth(p, 'signup');
    submitAuth(p, 'signup-form');
    await settleAuth();
    assert.equal(calls, 2);
    assert.equal(p.d.getElementById('error').textContent, '');
    assert.match(p.d.getElementById('status').textContent, /confirmar/i);
    assert.deepEqual(p.redirects, []);
    p.dom.window.close();
  }
});

test('Auth simulado: falha ao sair oculta identificação e permite repetir a saída', async () => {
  let calls = 0;
  const p = authPage('painel.html', '', {
    signOut: async () => {
      calls++;
      if (calls === 1) throw new TypeError('rede simulada indisponível');
      return { error: null };
    }
  });
  await settleAuth();
  p.d.getElementById('logout').click();
  await settleAuth();
  assert.equal(p.d.getElementById('account').hidden, true);
  assert.equal(p.d.getElementById('user-name').textContent, '');
  assert.equal(p.d.getElementById('user-email').textContent, '');
  assert.equal(p.d.getElementById('logout').disabled, false);
  assert.match(p.d.getElementById('error').textContent, /Não foi possível confirmar a saída/i);
  assert.deepEqual(p.redirects, []);
  p.d.getElementById('logout').click();
  await settleAuth();
  assert.equal(calls, 2);
  assert.deepEqual(p.redirects, ['auth.html?reason=logout']);
  p.dom.window.close();
});

test('Auth simulado: cadastro rejeita e-mail inválido antes de chamar o serviço', async () => {
  let calls = 0;
  const p = authPage('auth.html', '?mode=signup', {
    signUp: async () => { calls++; return { data: { session: null }, error: null }; }
  });
  fillAuth(p, 'signup');
  p.d.getElementById('signup-name').value = 'Nome de teste';
  p.d.getElementById('signup-email').value = 'endereco-invalido';
  submitAuth(p, 'signup-form');
  await settleAuth();
  assert.equal(calls, 0);
  assert.equal(p.d.getElementById('signup-email').validity.typeMismatch, true);
  assert.equal(p.d.querySelector('#signup-form button').disabled, false);
  assert.deepEqual(p.redirects, []);
  p.dom.window.close();
});

test('Auth simulado: sessão que deixa de ser válida remove identificação já exibida', async () => {
  const p = authPage('painel.html');
  await settleAuth();
  assert.equal(p.d.getElementById('account').hidden, false);
  p.auth.getUser = async () => ({ data: { user: null }, error: { code: 'refresh_token_not_found' } });
  p.event('TOKEN_REFRESHED');
  assert.equal(p.d.getElementById('account').hidden, true);
  assert.equal(p.d.getElementById('user-name').textContent, '');
  assert.equal(p.d.getElementById('user-email').textContent, '');
  await settleAuth();
  assert.equal(p.d.getElementById('account').hidden, true);
  assert.equal(p.redirects[0], 'auth.html?reason=session');
  p.dom.window.close();
});

test('Auth simulado: resposta de validação atrasada não restaura dados após saída', async () => {
  const p = authPage('painel.html');
  await settleAuth();
  let complete;
  p.auth.getUser = () => new Promise(resolve => { complete = resolve; });
  p.event('TOKEN_REFRESHED');
  assert.equal(typeof complete, 'function');
  p.event('SIGNED_OUT');
  complete({ data: { user: p.user }, error: null });
  await settleAuth();
  assert.equal(p.d.getElementById('account').hidden, true);
  assert.equal(p.d.getElementById('user-name').textContent, '');
  assert.equal(p.d.getElementById('user-email').textContent, '');
  assert.deepEqual(p.redirects, ['auth.html?reason=session']);
  p.dom.window.close();
});

test('telas Auth: rótulos, anúncio de erros e SDK anterior ao controlador', () => {
  for (const file of ['auth.html', 'painel.html']) {
    const dom = new JSDOM(readFileSync(file, 'utf8'));
    const d = dom.window.document;
    for (const input of d.querySelectorAll('input')) assert.ok(d.querySelector(`label[for="${input.id}"]`));
    assert.equal(d.getElementById('error').getAttribute('role'), 'alert');
    assert.deepEqual([...d.querySelectorAll('script[src]')].map(s => s.getAttribute('src')), ['vendor/supabase.js', 'auth-config.js', 'auth.js']);
    assert.equal(d.querySelector('h1').nextElementSibling.tagName, 'P');
    dom.window.close();
  }
});
function page(scripts = false) {
  return new JSDOM(readFileSync('index.html', 'utf8'), {
    url: 'https://example.test/', runScripts: scripts ? 'dangerously' : undefined,
    beforeParse(window) { window.matchMedia = () => ({ matches: true, addEventListener() {} }); }
  });
}
test('página tem idioma, título, viewport e destino dos links internos', () => {
  const dom = page(), d = dom.window.document;
  assert.equal(d.documentElement.lang, 'pt-BR');
  assert.ok(d.title.trim()); assert.match(d.querySelector('meta[name=viewport]').content, /width=device-width/);
  assert.equal(d.querySelectorAll('h1').length, 1); assert.ok(d.querySelector('main'));
  const ids = [...d.querySelectorAll('[id]')].map(e=>e.id); assert.equal(new Set(ids).size, ids.length);
  for (const a of d.querySelectorAll('a[href^="#"]')) assert.ok(d.getElementById(a.hash.slice(1)), `Destino ausente: ${a.hash}`);
  dom.window.close();
});
test('filtro de sabores muda produtos, seleção acessível e anúncio', () => {
  const dom = page(true), d = dom.window.document, products = [...d.querySelectorAll('[data-category]')];
  assert.ok(products.length > 0); assert.equal(d.querySelector('.filters').hidden, false);
  for (const b of d.querySelectorAll('.filters button')) {
    b.click(); const visible = products.filter(p => !p.hidden);
    const expected = products.filter(p => b.dataset.filter === 'todos' || p.dataset.category === b.dataset.filter);
    assert.deepEqual(visible, expected); assert.ok(visible.length > 0);
    assert.equal(d.querySelectorAll('.filters button[aria-pressed="true"]').length, 1);
    assert.equal(b.getAttribute('aria-pressed'), 'true');
    assert.ok(d.getElementById('filter-status').textContent.startsWith(String(visible.length)));
  }
  dom.window.close();
});
test('sem JavaScript o catálogo continua visível e links de contato são seguros', () => {
  const dom = page(), d = dom.window.document;
  assert.ok([...d.querySelectorAll('[data-category]')].every(p=>!p.hidden));
  const contact=d.querySelector('.whatsapp-float');assert.ok(contact.getAttribute('aria-label'));
  assert.equal(new URL(contact.href).protocol,'https:');
  dom.window.close();
});
