const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { JSDOM } = require('jsdom');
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
test('contador fica entre os filtros e os produtos na ordem do HTML', () => {
  const dom = page(), d = dom.window.document;
  const status = d.getElementById('filter-status');
  assert.equal(d.querySelector('.filters').nextElementSibling, status);
  assert.equal(status.nextElementSibling, d.getElementById('produtos'));
  assert.equal(status.classList.contains('sr-only'), false);
  dom.window.close();
});
test('contador inicia com o total e acompanha cada categoria e o retorno a Todos', () => {
  const dom = page(true), d = dom.window.document;
  const products = [...d.querySelectorAll('[data-category]')];
  const buttons = [...d.querySelectorAll('.filters button')];
  const todos = buttons.find(b => b.dataset.filter === 'todos');
  const status = d.getElementById('filter-status');
  assert.ok(products.length > 0);
  assert.ok(todos);
  assert.equal(d.querySelector('.filters').hidden, false);
  function check(button) {
    const visible = products.filter(p => !p.hidden);
    const expected = products.filter(p => button.dataset.filter === 'todos' || p.dataset.category === button.dataset.filter);
    assert.deepEqual(visible, expected);
    assert.equal(status.textContent, `Exibindo ${visible.length} de ${products.length} produtos`);
    assert.equal(status.hidden, false);
    assert.equal(d.getElementById('filter-status'), status);
    assert.equal(status.getAttribute('role'), 'status');
    assert.equal(status.getAttribute('aria-live'), 'polite');
    assert.equal(status.getAttribute('aria-atomic'), 'true');
    assert.equal(d.querySelectorAll('.filters button[aria-pressed="true"]').length, 1);
    assert.equal(button.getAttribute('aria-pressed'), 'true');
  }
  check(todos);
  for (const b of buttons.filter(button => button !== todos)) {
    assert.equal(b.type, 'button');
    assert.equal(b.disabled, false);
    assert.equal(b.tabIndex, 0);
    b.focus();
    b.click();
    check(b);
    assert.equal(d.activeElement, b, 'Atualizar o contador não deve mover o foco');
    todos.focus();
    todos.click();
    check(todos);
    assert.equal(d.activeElement, todos);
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
