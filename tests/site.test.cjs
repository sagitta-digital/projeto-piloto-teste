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
