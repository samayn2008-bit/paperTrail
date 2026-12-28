import {navigatorUI,overlay} from './navigator.mjs';
import { getCitationLinks,navigatorPage } from '../services/openalex.js';
import { Network, directions } from './network.mjs';
import { scene } from './scene.mjs';

const symbols = {
 navigate:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6M10 6v8m-4-4h8',
 reset:'M4 10a8 8 0 1 1 1 7M4 4v6h6',
 fit:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
 home:'M12 2v4m0 12v4M2 12h4m12 0h4M12 5a7 7 0 1 1 0 14 7 7 0 1 1 0-14m0 5a2 2 0 1 1 0 4 2 2 0 1 1 0-4',
 all:'M12 21V9M5 4v4c0 4 7 4 7 9m7-13v4c0 4-7 4-7 9M9 5h6m-3-3v6',
 fold:'M12 21v-6m-7-4c0 4 7 3 7 8m7-8c0 4-7 3-7 8M7 5h10',
 time:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18m0 4v5l4 2',
 tune:'M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11M9 4v4m6 2v4M7 16v4',
 key:'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
 close:'M6 6l12 12M6 18 18 6',plus:'M5 12h14M12 5v14',minus:'M5 12h14'
};
function icon(id,name,key=id) {
  return `<button type="button" class="icon" id="${id}" title="${name}" aria-label="${name}">
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${symbols[key]}"/></svg>
  </button>`;
}
const template = `
<div class="stage">
  <canvas aria-hidden="true"></canvas><canvas aria-hidden="true"></canvas>
  <canvas tabindex="0" aria-label="Knowledge tree. Arrow keys orbit, Shift and arrows pan, plus and minus zoom. Select papers by keyboard in settings."></canvas>
</div>
${overlay}
<div class="corner">${icon('navigate','Research Navigator')}${icon('tune','Tree settings')}</div>
<div class="dock glass" role="group" aria-label="Tree controls">
  ${icon('reset','Reset view')}${icon('fit','Fit tree')}${icon('home','Focus central paper')}
  <i></i>${icon('all','Expand visible branches')}${icon('fold','Collapse all branches')}<i></i>${icon('time','Publication timeline')}
</div>
<div class="zoom glass">${icon('plus','Zoom in')}${icon('minus','Zoom out')}</div>
<div class="key glass">
  ${icon('key','Tree legend')}
  <div id="legend" hidden></div>
</div>
<section class="glass" id="timeline" aria-label="Publication timeline" hidden>
  <label for="years">Published through <output id="date"></output></label>
  <input type="range" id="years" step="1" aria-label="Published through year">
  <small id="range"></small>
</section>
<output id="message" role="status" hidden></output>
<section class="glass drawer" id="filters" aria-label="Tree settings" hidden>
  <div class="row"><h3>Tree settings</h3>${icon('dismiss','Close settings','close')}</div>
  <output id="stats"></output>
  <label>Find in tree<input id="query" type="search" placeholder="Title, author or ID"></label>
  <label>Visible papers<select id="papers"></select></label>
  <label id="cluster-list">Focus research cluster<select id="clusters"></select></label>
  <div class="pair">
    <label>Depth<input id="depth" type="number" min="0" max="12" value="5"></label>
    <label>Node limit<input id="limit" type="number" min="17" max="800" value="400"></label>
    <label>From year<input id="year" type="number" min="1" max="9999"></label>
    <label>To year<input id="until" type="number" min="1" max="9999"></label>
    <label>Min. citations<input id="citations" type="number" min="0"></label>
    <label>Size<select id="size"><option value="count">Citations</option><option value="fixed">Uniform</option></select></label>
    <label>Color<select id="group"><option value="direction">Relationship</option><option value="field">Research field</option></select></label>
    <label>Quality<select id="quality"><option value="auto">Adaptive</option><option value="high">High</option><option value="low">Reduced</option></select></label>
    <label><input id="canopy" type="checkbox" checked> Citations</label>
    <label><input id="roots" type="checkbox" checked> References</label>
    <label><input id="labels" type="checkbox" checked> Labels</label>
    <label><input id="secondary" type="checkbox"> Cross-links</label>
    <label><input id="foliage" type="checkbox" checked> Foliage</label>
    <label><input id="stars" type="checkbox" checked> Starfield</label>
  </div>
  <button id="clear">Clear filters</button>
  <p>Drag to orbit. Shift-drag or use two fingers to pan. Pinch or scroll to zoom. Double-click a paper to focus.</p>
</section>
<aside class="glass drawer" id="inspector" aria-label="Paper inspector" hidden>
  ${icon('close','Close paper details')}
  <div id="info"></div>
  <div class="tree-actions">
    <button id="center">Focus paper</button><button id="focus">Focus branch</button>
    <button id="back">Return to center</button><button id="collapse"></button>
  </div>
  <h4>Connections</h4>
  <button class="expand" id="citing"></button>
  <button class="expand" id="references"></button>
  <div id="notice" role="status"></div>
  <div id="links"></div>
  <div id="abstract"></div>
</aside>`;

function el(tag, text, style) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (style) node.className = style;
  return node;
}
const number = n => n == null ? 'Unknown' : n.toLocaleString();
const relation = dir => dir === 'citing' ? 'Incoming citations' : 'Outgoing references';

export function showTree(content, paper, signal) {
  document.body.classList.add('exploring');
  content.className = 'tree';
  content.setAttribute('aria-live','off');
  signal.addEventListener('abort', () => content.setAttribute('aria-live','polite'), { once:true });
  content.innerHTML = template;
  const $ = id => content.querySelector('#' + id);
  const graph = new Network(paper);
  let selected = graph.root, view, settings, active = 0, bulk = false;
  const pending = new Map(), errors = new Map(), queue = [];
  const camera = scene(content.querySelector('.stage'), select, signal);
  const click = (id, fn) => { $(id).onclick = fn; };

  let through=null, clusters=[];
  const inspector=$('inspector'), filters=$('filters');
  for (const id of ['inspector','filters','legend','timeline']) $(id).hidden=true;
  function toggle(id,button,open) {
    $(id).hidden=!open;
    $(button).setAttribute('aria-controls',id);
    $(button).setAttribute('aria-expanded',String(open));
    camera.overlays();
  }
  function hideInfo() {
    inspector.hidden=true;
    $('message').hidden=!$('message').textContent;
    camera.overlays();
  }
  const nav=navigatorUI({$,graph,request:navigatorPage,signal,refresh,camera,select,
    current:()=>selected,visible:n=>view.nodes.includes(n),depth:()=>settings.depth,
    prepare:()=>{hideInfo();toggle('filters','tune',false);nav.render();},
    expand:(node,dir)=>{select(node,true);if (!$(dir).disabled) $(dir).click();}
  });
  function metadata() {
    const p = selected.paper;
    const fields = [
      el('small', (selected.parent ? 'Depth ' + selected.depth : 'Root paper') + '   /   ' + selected.id),
      el('h3',p.title),
      el('p',p.authors.join(', ') || 'Authors unavailable','byline'),
      el('strong',(p.year || 'Year unavailable') + '   ·   ' + (p.citationCountKnown ? number(p.citationCount)+' citations' : 'Citation count unavailable')),
      el('p',[p.field,p.topic].filter(Boolean).join('  /  ') || 'Field unavailable','field')
    ];
    const source = el('a',p.sourceUrl ? 'Open original ↗' : 'OpenAlex ↗');
    source.href = p.sourceUrl || 'https://openalex.org/' + selected.id;
    source.target = '_blank';
    source.rel = 'noopener noreferrer';
    const details = el('a','Paper details');
    details.href = '#paper/' + selected.id;
    if (selected.parent && (!through || view.nodes.includes(selected.parent))) {
      const side = selected.direction === 'citing' ? 'Cites ' : 'Cited by ';
      const parent = el('button',side + selected.parent.id,'parent-link');
      parent.onclick = () => select(selected.parent,true);
      fields.push(parent);
    }
    $('info').replaceChildren(...fields, details, source);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      $('info').animate?.([{opacity:.35,transform:'translateY(4px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'ease-out'});
    }
    $('abstract').replaceChildren(el('h4','Abstract'), el('p',p.abstract || 'No abstract available.'));
    content.querySelector('aside').scrollTop = 0;
  }
  function select(n, focus = false, locate = false) {
    if (locate && !view.nodes.includes(n)) return;
    if (!locate) nav.close();
    if (!n) return;
    selected = n;
    toggle('filters','tune',false);
    inspector.hidden=locate;
    metadata();
    refresh();
    if (focus) camera.focus(selected);
    else camera.select(selected);
    if (!locate) $('close').focus?.({preventScroll:true});
  }
  function legend() {
    const key = $('legend');
    key.replaceChildren();
    for (const [name,color] of [['Central paper','#ffe0a0'],['Citations above','#42e8f5'],['References below','#ffbf69']]) {
      const entry=el('span',name);
      const dot=el('b','● ');
      dot.style.color=color;
      entry.prepend(dot);
      key.append(entry);
    }
    key.append(el('span','━  Selected path','gold-key'),el('span','→  Cites'),
      el('span',settings.size==='count' ? 'Size · log citations' : 'Uniform size'),
      el('span','Only round orbs are papers.'));
    if (settings.secondary) key.append(el('span','┄  Cross-link'));
    if (settings.group==='field') key.append(el('span','Shade varies by field.'));
  }
  function timeline() {
    const years=[...graph.nodes.values()].map(n=>n.paper.year).filter(y=>Number.isInteger(y) && y>0);
    const min=Math.min(...years),max=Math.max(...years);
    $('years').disabled=years.length===0 || min===max;
    if (!years.length && !$('timeline').hidden) through=-1;
    if (years.length) {
      $('years').min=String(min); $('years').max=String(max);
      if ((through===null || through<0) && !$('timeline').hidden) through=max;
      $('years').value=String(through ?? max);
    }
    $('date').textContent=through>0 ? String(through) : '—';
    $('range').textContent=years.length ? min+' – '+max+' · Dated papers only · Counts are current' : 'Publication years unavailable';
  }
  function panel() {

    const locked = selected.depth >= settings.depth;
    const full = graph.nodes.size >= graph.limit;
    const closed = graph.closed.has(selected);
    $('collapse').hidden = !selected.children.length;
    $('collapse').textContent = closed ? 'Restore branch' : 'Collapse branch';
    $('back').disabled = !selected.parent || !view.nodes.includes(graph.root);
    const notices = [];
    if (through && !view.nodes.includes(graph.root)) notices.push(through<0 ? 'No publication years available.' : 'The central paper is outside this date range.');
    if (!settings.citing && !settings.references) notices.push('Both directions are hidden in settings.');
    if (pending.size) notices.push('Loading ' + pending.size + ' connection lists…');
    if (full) notices.push('Node limit reached. Raise it in Filters & style.');
    if (closed) notices.push('Branch collapsed. Restore it to see previously loaded papers.');
    if (locked) notices.push('Depth limit reached. Raise it in Filters & style.');
    if (!view.matches.size) notices.push('No matches in open branches. Clear filters or restore branches.');
    $('links').replaceChildren();
    for (const dir of directions) {
      const key = selected.id + dir;
      const status = graph.status(selected,dir);
      const button = $(dir);
      const busy = pending.has(key);
      const action = busy ? 'Loading…' : status.more ? (status.cursor != null ? 'Load more' : 'Explore') : 'No more';
      button.textContent = relation(dir) + ' · ' + number(status.total) + '   /   ' + action;
      button.disabled = busy || !status.more || locked || full;
      if (errors.has(key)) notices.push(relation(dir) + ' — ' + errors.get(key));
      const peers = [];
      for (const e of graph.edges.values()) {
        if (through && (!view.nodes.includes(e.from) || !view.nodes.includes(e.to))) continue;
        if (dir === 'citing' && e.to === selected) peers.push(e.from);
        if (dir === 'references' && e.from === selected) peers.push(e.to);
      }
      if (!peers.length) continue;
      const list = el('details','');
      list.append(el('summary',relation(dir)+' loaded ('+peers.length+')'));
      for (const n of peers) {
        const b = el('button',n.paper.title);
        b.onclick = () => {
          for (const a of graph.path(n)) graph.closed.delete(a);
          clearFilters();
          $('depth').value = Math.max(settings.depth,n.depth);
          select(n,true);
        };
        list.append(b);
      }
      $('links').append(list);
    }
    if (!selected.children.length && directions.every(d => !graph.status(selected,d).more) && !$('links').childElementCount)
      notices.push('No connections available for this paper.');
    if (errors.size && !directions.some(d => errors.has(selected.id+d))) {
      const failed = [...errors.keys()][0].match(/^W\d+/)?.[0];
      notices.push('Could not load a branch at ' + failed + '. Select it to retry.');
    }
    $('notice').textContent = notices.join(' ');
    const action=bulk ? 'Stop expanding' : 'Expand visible branches';
    $('all').title=action;
    $('all').querySelector?.('path')?.setAttribute('d',bulk ? 'M6 6h12v12H6z' : symbols.all);
    $('all').setAttribute('aria-label',action);
    $('all').setAttribute('aria-pressed',String(bulk));
    const status=$('message');
    status.textContent=notices.join(' ');
    status.hidden= !inspector.hidden || !notices.length;
    $('home').disabled=!view.nodes.includes(graph.root);
    $('fit').disabled=$('reset').disabled=!view.nodes.length;
  }
  function refresh() {
    timeline();
    settings = {
      search:nav.marks,through,citing:$('canopy').checked,references:$('roots').checked,
      quality:$('quality').value,stars:$('stars').checked,foliage:$('foliage').checked,
      depth: Math.max(0,Math.min(12,Math.floor(+$('depth').value))),
      query:$('query').value.trim(), year:+$('year').value, until:+$('until').value,
      citations:+$('citations').value, secondary:$('secondary').checked, labels:$('labels').checked,
      size:$('size').value, group:$('group').value
    };
    graph.limit = Math.max(17,Math.min(800,Math.floor(+$('limit').value)));
    view = graph.visible(settings);
    if (!view.nodes.includes(selected)) {
      selected=view.nodes.includes(graph.root) ? graph.root : view.nodes[0] || graph.root;
      hideInfo();
    }
    const visible=new Set(view.nodes);
    clusters=[...new Set(view.nodes.filter(n=>n.depth===1 && n.direction==='citing')
      .map(n=>n.path.at(-2).cluster).filter(c=>c && c.nodes.every(n=>visible.has(n))))];
    $('cluster-list').hidden=!clusters.length;
    const choices=clusters.map((c,i)=>{
      const opt=el('option',c.label+' · '+c.nodes.map(n=>n.id).join(', '));
      opt.value=String(i);
      return opt;
    });
    const placeholder=el('option','Choose a cluster');
    placeholder.value='';
    $('clusters').replaceChildren(placeholder,...choices);
    const options = document.createDocumentFragment();
    const prompt=el('option','Select a paper');
    prompt.value='';
    options.append(prompt);
    for (const n of view.nodes) {
      const opt = el('option',(n.parent ? n.depth+' · ' : 'Root · ')+n.paper.title);
      opt.value = n.id;
      options.append(opt);
    }
    $('papers').replaceChildren(options);
    $('papers').value = inspector.hidden ? '' : selected.id;
    const matches = view.matches.size;
    const filtered = settings.query || settings.year || settings.until || settings.citations;
    const matching = filtered ? matches+(matches === 1 ? ' match · ' : ' matches · ') : '';
    $('stats').textContent = matching+view.nodes.length+' visible / '+graph.nodes.size+' loaded';
    panel();
    legend();
    nav.updateSelection(selected);
    if (!settings.secondary && nav.marks.links.size) {
      for (const key of nav.marks.links) {
        const e=graph.edges.get(key);
        if (e?.secondary && visible.has(e.from) && visible.has(e.to)) view.edges.push(e);
      }
    }
    const path=graph.path(selected);
    const connected=[...path].every(n=>visible.has(n));
    camera.set(view,visible.has(selected) ? selected : null,connected ? path : new Set(),settings,new Set(pending.values()));
  }

  // Keep requests bounded even when expanding an entire layer.
  function cancelQueued() {
    for (const job of queue.splice(0)) pending.delete(job.key);
    bulk = false;
  }
  async function load({node, dir, key}) {
    active++;
    try {
      const page = await getCitationLinks(node.paper, dir, signal, graph.status(node,dir).cursor);
      if (!signal.aborted) graph.merge(node,dir,page);
    } catch (error) {
      errors.set(key,error.message);
      if (bulk) cancelQueued();
    } finally {
      pending.delete(key);
      active--;
      if (!signal.aborted) pump();
    }
  }
  function pump() {
    while (active < 3 && queue.length) {
      const job = queue.shift();
      if (graph.nodes.size >= graph.limit || job.node.depth >= settings.depth) pending.delete(job.key);
      else load(job);
    }
    if (!pending.size) bulk = false;
    refresh();
  }
  function enqueue(node, dir) {
    const key = node.id+dir;
    if (pending.has(key) || !graph.status(node,dir).more || node.depth >= settings.depth) return;
    errors.delete(key);
    pending.set(key,node);
    queue.push({node,dir,key});
  }

  function clearFilters() {
    $('canopy').checked=$('roots').checked=true;
    for (const id of ['year','until','query','citations']) $(id).value = '';
  }
  click('clear',() => { clearFilters(); refresh(); });
  for (const [panelId,buttonId] of [['filters','tune'],['legend','key'],['timeline','time']]) {
    $(buttonId).setAttribute('aria-controls',panelId);
    $(buttonId).setAttribute('aria-expanded','false');
  }
  click('tune',()=>{
    nav.close();
    hideInfo();
    const open=filters.hidden;
    toggle('filters','tune',open);
    if (open) { $('papers').value=''; $('dismiss').focus?.(); }
  });
  click('dismiss',()=>{toggle('filters','tune',false);$('tune').focus?.();});
  click('key',()=>toggle('legend','key',$('legend').hidden));
  click('close',()=>{hideInfo();content.querySelector('.stage canvas:last-child')?.focus?.();});
  click('time',()=>{
    toggle('timeline','time',$('timeline').hidden);
    through=null;
    hideInfo();
    refresh();
  });
  $('years').oninput=()=>{
    through=Number($('years').value);
    hideInfo();
    refresh();
  };
  $('filters').oninput=e=>{
    if (e?.target!==$('papers') && e?.target!==$('clusters')) refresh();
  };
  $('papers').onchange=()=>select(graph.nodes.get($('papers').value),true);
  $('clusters').onchange=()=>{
    const cluster=clusters[$('clusters').value];
    if (!cluster) return;
    toggle('filters','tune',false);
    camera.cluster(cluster.nodes);
  };
  document.addEventListener?.('keydown',e=>{
    if (e.key!=='Escape') return;
    if (!$('navigator').hidden) $('nav-exit').click();
    else if (!inspector.hidden) $('close').click();
    else if (!filters.hidden) $('dismiss').click();
    else if (!$('legend').hidden) $('key').click();
    else if (!$('timeline').hidden) $('time').click();
  },{signal});
  click('center',()=>camera.focus(selected));
  click('plus',() => camera.zoom(.8));
  click('minus',() => camera.zoom(1.25));
  click('reset',() => camera.fit(true));
  click('fit',() => camera.fit());
  click('home',() => { if (view.nodes.includes(graph.root)) camera.focus(graph.root); });
  click('back',() => select(graph.root,true));
  click('focus',() => camera.branch(selected));
  click('collapse',() => {
    $('query').value = '';
    if (graph.closed.has(selected)) graph.closed.delete(selected);
    else graph.closed.add(selected);
    refresh();
  });
  click('fold',() => {
    cancelQueued();
    $('query').value = '';
    graph.closed.add(graph.root);
    selected=graph.root;
    hideInfo();
    refresh();
    if (view.nodes.includes(graph.root)) camera.focus(graph.root);
  });
  click('all',() => {
    if (bulk) cancelQueued();
    else {
      bulk = true;
      for (const node of view.nodes) {
        if (graph.closed.delete(node)) continue;
        for (const dir of directions) if (settings[dir]) enqueue(node,dir);
      }
    }
    pump();
  });
  for (const dir of directions) click(dir,() => {
    graph.closed.delete(selected);
    $(dir==='citing' ? 'canopy' : 'roots').checked=true;
    enqueue(selected,dir);
    pump();
  });
  metadata();
  refresh();
  for (const dir of directions) enqueue(graph.root,dir);
  pump();
}
