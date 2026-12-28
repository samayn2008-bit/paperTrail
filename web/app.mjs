import { searchPapers, getPaperDetails, getGraphPaper } from '../services/openalex.js';

const find = selector => document.querySelector(selector);
const content = find('#content');
const input = find('input');
const dialog = find('dialog');
find('#about').onclick = () => dialog.showModal();
find('dialog button').onclick = () => dialog.close();
find('form').onsubmit = event => {
  event.preventDefault();
  const query = input.value.trim();
  if (!query) return input.focus();
  const hash = '#search/' + encodeURIComponent(query);
  if (location.hash === hash) route();
  else location.hash = hash;
};

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function link(text, href, className) {
  const a = element('a', text, className);
  a.href = href;
  return a;
}
function button(text, action) {
  const b = element('button', text);
  b.onclick = action;
  return b;
}
const short = paper => paper.id.split('/').pop();
const metadata = p => element('small', [p.year, p.citationCount.toLocaleString() + ' citations', p.venue].filter(Boolean).join('  ·  '));
const authors = p => element('p', p.authors.slice(0, 6).join(', ') + (p.authors.length > 6 ? ' et al.' : ''));
const treeLink = p => link('Knowledge Tree →', '#tree/' + short(p), 'primary');
const detailsLink = p => link('Paper details', '#paper/' + short(p), 'secondary');

function results(query, papers) {
  content.replaceChildren(element('h2', 'Results for “' + query + '”'));
  if (!papers.length) content.append(element('p', 'No papers found. Try a different title or topic.'));
  for (const p of papers) {
    const card = element('article');
    const heading = element('h3');
    heading.append(link(p.title, '#paper/' + short(p)));
    card.append(metadata(p), heading, authors(p), link('Knowledge Tree →', '#tree/' + short(p)));
    content.append(card);
  }
}
function details(p) {
  const actions = element('div', '', 'actions');
  actions.append(treeLink(p));
  if (p.sourceUrl) {
    const source = link('View original ↗', p.sourceUrl, 'secondary');
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    actions.append(source);
  }
  content.replaceChildren(metadata(p), element('h2', p.title), authors(p), actions,
    element('h3', 'Abstract'), element('p', p.abstract || 'No abstract is available for this paper.'));
}

let controller;
async function route() {
  controller?.abort();
  controller = new AbortController();
  const { signal } = controller;
  const [page, value] = location.hash.slice(1).split('/');
  const home = !page || page === 'home';
  document.body.classList.toggle('home', home);
  document.body.classList.remove('exploring');
  content.className = '';
  window.scrollTo(0, 0);
  if (home) {
    input.value = '';
    content.replaceChildren();
    return;
  }
  content.replaceChildren(element('p', 'Loading…'));
  try {
    const id = decodeURIComponent(value || '');
    if (page === 'search' && id.trim()) {
      input.value = id;
      const papers = await searchPapers(id, signal);
      if (!signal.aborted) results(id, papers);
    } else if (page === 'paper') {
      const paper = await getPaperDetails(id, signal);
      if (!signal.aborted) details(paper);
    } else if (page === 'tree') {
      const [paper, { showTree }] = await Promise.all([getGraphPaper(id, signal), import('./tree.mjs')]);
      if (!signal.aborted) showTree(content, paper, signal);
    } else location.hash = 'home';
  } catch (error) {
    if (!signal.aborted) content.replaceChildren(element('p', error.message), button('Try again', route));
  }
}
window.addEventListener('hashchange', route);
route();

