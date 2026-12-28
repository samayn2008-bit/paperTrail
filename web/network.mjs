import { Vector3 } from './vendor/three.module.min.js';

import { grow } from './botany.mjs';

export const directions = ['citing', 'references'];
export const workId = value => value.split('/').pop().toUpperCase();

// Only reorder new siblings inside a single directional page. Pair matching
// topics before broader fields. Existing records keep their positions.
function groupedPage(papers,nodes,slot) {
  const incoming=new Map(), existing=[];
  for (const paper of papers) {
    const id=workId(paper.id);
    if (nodes.has(id)) existing.push(paper);
    else if (/^W\d+$/.test(id) && !incoming.has(id)) incoming.set(id,paper);
  }
  const pending=[...incoming.values()], pairs=[];
  const first=slot%2 && pending.length ? [pending.shift()] : [];
  for (const key of ['topic','field']) {
    for (let i=0;i<pending.length;i++) {
      const value=pending[i][key];
      if (!value) continue;
      const j=pending.findIndex((p,k)=>k>i && p[key]===value);
      if (j<0) continue;
      pairs.push(pending[i],pending[j]);
      pending.splice(j,1);
      pending.splice(i--,1);
    }
  }
  return [...existing,...first,...pairs,...pending];
}

export class Network {
  constructor(paper, limit = 400) {
    this.limit = limit;
    this.nodes = new Map();
    this.edges = new Map();
    this.pages = new Map();
    this.citedBy = new Map();
    this.closed = new Set();
    this.root = this.add(paper, null, '', 0);
    this.foundations=new Set((paper.references || []).map(workId));
  }
  add(paper, parent, direction, slot) {
    const id = workId(paper.id);
    const layout = parent ? grow(parent, direction, slot, this.nodes) : { pos:new Vector3(), path:[], slot:0 };
    const node = { id, paper, parent, direction, ...layout, stems:new Map(), depth: parent ? parent.depth + 1 : 0, children: [] };
    this.nodes.set(id, node);
    parent?.children.push(node);
    // The full reference lists can establish links before a page is requested.
    for (const value of paper.references || []) {
      const ref = workId(value);
      if (ref === id || !/^W\d+$/.test(ref)) continue;
      if (!this.citedBy.has(ref)) this.citedBy.set(ref, new Set());
      this.citedBy.get(ref).add(node);
      const target = this.nodes.get(ref);
      if (target) this.edges.set(id+'>'+ref, {from:node,to:target,secondary:true});
    }
    for (const source of this.citedBy.get(id) || []) {
      this.edges.set(source.id+'>'+id, {from:source,to:node,secondary:true});
    }
    return node;
  }
  status(node, dir) {
    const page = this.pages.get(node.id + dir);
    const p = node.paper;
    const total = page?.total ?? (dir === 'citing'
      ? (p.citationCountKnown ? p.citationCount : null)
      : (p.referencesKnown ? p.references.length : null));
    return { total, cursor: page?.next, more: total !== 0 && page?.next !== null };
  }
  merge(parent, dir, page, paginated=true) {
    const key = parent.id + dir;
    const previous = this.pages.get(key);
    const slots = (p,d)=>p.children.filter(n=>n.direction===d).length;
    let slot = slots(parent,dir);
    let truncated = false;
    const batch = parent.depth ? page.papers : groupedPage(page.papers,this.nodes,slot);
    for (const paper of batch) {
      const id = workId(paper.id);
      if (!/^W\d+$/.test(id) || parent.id === id) continue;
      const known = this.nodes.get(id);
      if (!known && this.nodes.size >= this.limit) { truncated = true; continue; }
      // A deeper page may introduce a direct neighbor before its root page.
      // Prefer the central relationship evidenced by an actual reference list.
      const direct = this.foundations.has(id) ? 'references' :
        paper.references?.some(ref=>workId(ref)===this.root.id) ? 'citing' : null;
      const owner = direct ? this.root : parent;
      const side = direct || dir;
      const local = owner===parent && side===dir;
      const node = known || this.add(paper,owner,side,local ? slot++ : slots(owner,side));
      if (!known && !local) {
        const key=side==='references' ? owner.id+'>'+id : id+'>'+owner.id;
        this.edges.get(key).secondary=false;
      }
      if (!known && !owner.depth && node.slot%2) {
        const peer=owner.children.find(n=>n.direction===side && n.slot===node.slot-1);
        if (peer) {
          const topic=paper.topic && peer.paper.topic===paper.topic ? paper.topic : null;
          const field=paper.field && peer.paper.field===paper.field ? paper.field : null;
          if (topic || field) {
            const fork=node.path.at(-2);
            fork.cluster={label:topic || field, kind:topic ? 'Topic' : 'Field',
              accent:classificationTint(topic || field,side==='references'), nodes:[peer,node]};
          }
        }
      }
      const [from, to] = dir === 'citing' ? [node, parent] : [parent, node];
      const edge = from.id + '>' + to.id;
      if (!known || !this.edges.has(edge)) this.edges.set(edge, { from, to, secondary: Boolean(known) || !local });
    }
    if (!paginated) return;
    // Retry an incomplete page from cache if the user raises the budget.
    if (truncated) {
      this.pages.set(key,{slot,total:page.total,next:previous?.next});
      return;
    }
    const next = page.next === previous?.next ? null : page.next ?? null;
    this.pages.set(key, { next, total: page.total, slot });
  }
  path(node) {
    const path = new Set();
    for (; node; node = node.parent) path.add(node);
    return path;
  }
  visible(options) {
    const { depth, year, until, citations, query, secondary } = options;
    const eligible=n=>n && (!options.through || (Number.isInteger(n.paper.year) && n.paper.year>0 && n.paper.year<=options.through))
      && (!n.direction || options[n.direction]!==false);
    const visible = new Set();
    if (eligible(this.root)) visible.add(this.root);
    const matches = new Set();
    const blocked = new Set();
    for (const n of this.nodes.values()) {
      if (n.depth > depth || blocked.has(n.parent) || (!query && this.closed.has(n.parent))) {
        blocked.add(n);
        continue;
      }
      if (!eligible(n)) continue;
      const p = n.paper;
      if (year && (!p.year || p.year < year)) continue;
      if (until && (!p.year || p.year > until)) continue;
      if (citations && (!p.citationCountKnown || p.citationCount < citations)) continue;
      if (query && ![p.title, n.id, ...p.authors].join(' ').toLowerCase().includes(query.toLowerCase())) continue;
      matches.add(n);
      // Ancestors remain as muted context even when they fail a filter.
      for (let a = n; a && !visible.has(a); a = a.parent) if (eligible(a)) visible.add(a);
    }
    const edges = [...this.edges.values()].filter(e => (secondary || !e.secondary) && visible.has(e.from) && visible.has(e.to));
    return { nodes: [...this.nodes.values()].filter(n => visible.has(n)), edges, matches };
  }
}

export function nodeColor(n, grouping) {
  if (!n.parent) return '#ffe0a0';
  const label=grouping==='field' ? n.paper.field : n.paper.topic;
  if (n.direction==='references') return label ? classificationTint(label,true) : '#ffbf69';
  return label ? classificationTint(label) : '#42e8f5';
}
function classificationTint(field,warm=false) {
  let hash = 0;
  for (const c of field) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  const colors=warm ? ['#ffbf69','#eda05c','#ffc477','#e49459'] :
    ['#42e8f5','#39d9c2','#599eff','#a78bfa','#53caff','#6ef1da'];
  return colors[hash%colors.length];
}
export function size(n, encoding) {
  if (!n.parent) return 8.4;
  return encoding === 'fixed' ? 3.1 : 2.45 + Math.min(2.7, Math.log10(1 + n.paper.citationCount) * .67);
}
