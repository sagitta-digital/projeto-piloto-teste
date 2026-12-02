'use strict';

// Arquivo sugerido: tests/catalogo.test.cjs
// Usa jsdom já instalado no projeto; não instala dependências.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require('jsdom');

const html = fs.readFileSync(path.resolve('index.html'), 'utf8');
const categorias = ['paes', 'doces', 'cafe'];
const texto = node => node.textContent.replace(/\s+/g, ' ').trim();

async function abrir(t) {
  const erros = [];
  const consoleVirtual = new VirtualConsole();
  consoleVirtual.on('jsdomError', erro => erros.push(erro.message));
  const dom = new JSDOM(html, {
    runScripts: 'dangerously',
    // Sem resources: 'usable': imagens, folhas externas e scripts externos
    // não são carregados. Executamos somente os scripts inline do arquivo.
    virtualConsole: consoleVirtual,
    beforeParse(window) {
      // API ausente no jsdom. Não simula largura, layout ou contraste.
      window.matchMedia = query => ({
        media: query,
        matches: false,
        onchange: null,
        addListener() {},
        removeListener() {},
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent() { return true; }
      });
      window.fetch = () => { throw new Error('Rede proibida nos testes'); };
      window.XMLHttpRequest = class {
        constructor() { throw new Error('Rede proibida nos testes'); }
      };
      window.WebSocket = class {
        constructor() { throw new Error('Rede proibida nos testes'); }
      };
    }
  });
  t.after(() => dom.window.close());
  if (dom.window.document.readyState !== 'complete') {
    await new Promise(resolve => dom.window.addEventListener('load', resolve, { once: true }));
  }
  const document = dom.window.document;
  const filters = document.querySelector('#sabores .filters');
  const status = document.getElementById('filter-status');
  const grid = document.getElementById('produtos');
  assert.ok(filters, 'Grupo de filtros presente');
  assert.ok(status, 'Contador presente');
  assert.ok(grid, 'Catálogo presente');
  const buttons = [...filters.querySelectorAll('button')];
  const products = [...grid.querySelectorAll('.product')];
  assert.ok(products.length > 0, 'Catálogo não pode estar vazio');
  assert.deepEqual(erros, [], 'Scripts devem inicializar sem erros');
  t.after(() => assert.deepEqual(erros, [], 'Não deve haver erros de execução'));
  return { window: dom.window, document, filters, status, grid, buttons, products };
}

// Verifica ocultação representada no DOM/CSS, incluindo ancestrais.
// Não mede geometria, recortes, sobreposição nem visibilidade no viewport.
function exposto(window, node) {
  if (!node.isConnected) return false;
  for (let atual = node; atual; atual = atual.parentElement) {
    const css = window.getComputedStyle(atual);
    if (atual.hidden || css.display === 'none' ||
        css.visibility === 'hidden' || css.visibility === 'collapse' ||
        css.opacity === '0') return false;
  }
  return true;
}

function filtro(page, categoria) {
  const encontrados = page.buttons.filter(button => button.dataset.filter === categoria);
  assert.equal(encontrados.length, 1, `Filtro único: ${categoria}`);
  return encontrados[0];
}

function conferirEstado(page, categoria) {
  const { window, document, status, grid, products, buttons } = page;
  assert.deepEqual([...grid.querySelectorAll('.product')], products,
    'Filtrar não remove, substitui nem reordena produtos');
  const esperados = products.filter(product => categoria === 'todos' || product.dataset.category === categoria);
  const exibidos = products.filter(product => exposto(window, product));
  assert.deepEqual(exibidos, esperados, 'Conjunto exibido corresponde à categoria, não apenas à quantidade');
  assert.equal(status.textContent, `Exibindo ${exibidos.length} de ${products.length} produtos`,
    'Texto exato; denominador permanece igual ao catálogo completo');
  assert.ok(exposto(window, status), 'Contador não está oculto no DOM/CSS');
  assert.equal(document.querySelectorAll('#filter-status').length, 1);
  for (const button of buttons) {
    assert.equal(button.getAttribute('aria-pressed'), String(button.dataset.filter === categoria));
  }
}

function conferirRegiao(page) {
  const { status } = page;
  assert.equal(status.getAttribute('role'), 'status');
  assert.equal(status.getAttribute('aria-live'), 'polite');
  assert.equal(status.getAttribute('aria-atomic'), 'true');
  assert.equal(status.closest('[aria-hidden="true"], [inert]'), null,
    'Região não pode ser excluída da árvore acessível');
}

async function acionar(page, categoria) {
  const { window, document, status } = page;
  const button = filtro(page, categoria);
  button.focus();
  assert.equal(document.activeElement, button, 'Filtro aceita foco');
  const focos = [];
  const registrarFoco = event => focos.push(event.target);
  document.addEventListener('focusin', registrarFoco);
  const antes = status.textContent;
  const mutacoes = [];
  const observer = new window.MutationObserver(records => mutacoes.push(...records));
  observer.observe(status, { childList: true, characterData: true, subtree: true });
  try {
    button.click();
    assert.equal(document.activeElement, button, 'Clique não desloca o foco');
    await new Promise(resolve => window.setTimeout(resolve, 0));
    mutacoes.push(...observer.takeRecords());
    assert.equal(document.activeElement, button, 'Foco permanece após tarefas da atualização');
    assert.deepEqual(focos, [], 'Atualização não transfere foco, nem temporariamente');
    assert.equal(document.getElementById('filter-status'), status,
      'Atualização ocorre na região acessível já existente');
    conferirEstado(page, categoria);
    conferirRegiao(page);
    if (antes !== status.textContent) {
      assert.ok(mutacoes.length > 0, 'Mudança de contagem altera o conteúdo da região viva');
    }
  } finally {
    observer.disconnect();
    document.removeEventListener('focusin', registrarFoco);
  }
}

function conteudoPreservado(page) {
  return {
    products: page.products.map(product => {
      const clone = product.cloneNode(true);
      // Apenas os estados transitórios de filtragem/animação são desconsiderados.
      clone.removeAttribute('hidden');
      clone.classList.remove('is-pending');
      return clone.outerHTML;
    }),
    contact: page.document.querySelector('#contato').outerHTML,
    footer: page.document.querySelector('footer').outerHTML,
    whatsapp: page.document.querySelector('.whatsapp-float').outerHTML,
    styles: [...page.document.querySelectorAll('style, link[rel="stylesheet"]')].map(node => node.outerHTML)
  };
}

test('abertura: Todos ativo, catálogo completo e contador exato', async t => {
  const page = await abrir(t);
  assert.deepEqual(page.buttons.map(button => button.dataset.filter), ['todos', ...categorias]);
  assert.ok(exposto(page.window, page.filters), 'Filtros disponíveis após inicialização');
  conferirEstado(page, 'todos');
  conferirRegiao(page);
  for (const button of page.buttons) {
    assert.equal(button.tagName, 'BUTTON', 'Controle nativo com suporte de teclado');
    assert.equal(button.type, 'button');
    assert.equal(button.disabled, false);
    assert.ok(button.tabIndex >= 0, 'Filtro participa da navegação sequencial');
    assert.equal(button.closest('[inert], [aria-hidden="true"]'), null);
    assert.ok(exposto(page.window, button));
    assert.ok(texto(button).length > 0, 'Filtro tem rótulo textual');
    assert.equal(button.getAttribute('aria-controls'), page.grid.id);
  }
});

for (const categoria of categorias) {
  test(`categoria ${categoria}: produtos corretos, anúncio, foco e retorno a Todos`, async t => {
    const page = await abrir(t);
    const baseline = conteudoPreservado(page);
    conferirEstado(page, 'todos');
    await acionar(page, categoria);
    assert.deepEqual(conteudoPreservado(page), baseline, 'Filtragem preserva conteúdo e estilos declarados');
    await acionar(page, 'todos');
    assert.deepEqual(conteudoPreservado(page), baseline, 'Retorno preserva conteúdo e estilos declarados');
  });
}

test('trocas consecutivas entre categorias e acionamento repetido não acumulam contagem', async t => {
  const page = await abrir(t);
  for (const categoria of [...categorias, ...categorias.slice().reverse(), 'todos', 'todos']) {
    await acionar(page, categoria);
  }
});

test('ordem no HTML: título, filtros, contador e produtos; não verifica posição visual', async t => {
  const page = await abrir(t);
  const title = page.document.getElementById('sabores-title');
  assert.ok(title);
  const seguinte = page.window.Node.DOCUMENT_POSITION_FOLLOWING;
  assert.ok(title.compareDocumentPosition(page.filters) & seguinte);
  assert.ok(page.filters.compareDocumentPosition(page.status) & seguinte);
  assert.ok(page.status.compareDocumentPosition(page.grid) & seguinte);
  assert.equal(page.status.parentElement, page.filters.parentElement,
    'Contador permanece no mesmo contexto estrutural dos filtros');
  assert.equal(page.status.parentElement, page.grid.parentElement);
});

test('referência fornecida: nomes, categorias e contatos permanecem presentes', async t => {
  const page = await abrir(t);
  assert.deepEqual(page.products.map(product => ({
    categoria: product.dataset.category,
    nome: texto(product.querySelector('h3')),
    descricao: texto(product.querySelector('p'))
  })), [
    { categoria: 'paes', nome: 'Pão de longa fermentação', descricao: 'Uma casca que estala, um miolo cheio de personalidade. A beleza de dar tempo ao tempo.' },
    { categoria: 'doces', nome: 'Croissant amanteigado', descricao: 'Delicado por fora, leve por dentro. Mil motivos, em muitas camadas, para saborear devagar.' },
    { categoria: 'cafe', nome: 'Café para ficar', descricao: 'Aroma envolvente e uma pausa merecida. O par perfeito para um pão e uma boa conversa.' }
  ]);
  assert.deepEqual([...page.document.querySelectorAll('#contato details p')].map(texto), [
    'Esta é uma página demonstrativa. O endereço e os horários de funcionamento serão informados quando a padaria real for definida.',
    'O canal de contato ainda não foi configurado. Esta demonstração não recebe pedidos nem realiza pagamentos.',
    'As receitas são ilustrativas. Antes de consumir, confirme ingredientes, alergênicos e possíveis contaminações cruzadas diretamente com o estabelecimento.'
  ]);
  assert.equal(page.document.querySelector('.whatsapp-float').getAttribute('href'), 'https://wa.me/59175750797');
  assert.ok(texto(page.document.querySelector('footer')).includes('Horário de funcionamento: segunda a sábado, das 7h às 19h'));
});
