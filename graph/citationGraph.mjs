import { branchPaths } from './treeArtwork.mjs';
export const edgeKey = (source, target) => `${source}>${target}`;
export const radiusFor = count => Math.max(8, Math.min(21, 8 + Math.log10(Math.max(0, count || 0) + 1) * 3));
const canopy = [1,2,3,4,5,6,7,12];
const roots = [21,22,23,24,25,28,34,26];
function template(direction, index) {
  const pathIndex = (direction === 'citing' ? canopy : roots)[index];
  const [path, color, width] = branchPaths[pathIndex];
  const coords = path.match(/-?\d+(?:\.\d+)?/g).map(Number);
  let stem = `M512 805 L${coords[0]} ${coords[1]} `;
  if (pathIndex === 12) stem = 'M512 805 L512 520 ' + branchPaths[3][0] + ' ';
  if (pathIndex === 28) stem = branchPaths[21][0] + ' ';
  if (pathIndex === 34) stem = branchPaths[22][0] + ' ';
  if (pathIndex === 26) stem = branchPaths[21][0] + ' ';
  return { x: coords.at(-2), y: coords.at(-1), path: stem + path, color, width };
}
export function createGraph(paper) {
  return { original: paper.id, nodes: { [paper.id]: { paper, x:512, y:805, color:'#67351F', radius:22 } }, edges:{}, pages:{}, history:[], trail:{} };
}
export function mergePage(graph, parentId, direction, page) {
  const nodes = { ...graph.nodes }, edges = { ...graph.edges };
  const parent = nodes[parentId];
  if (!parent) return graph;
  const key = `${parentId}:${direction}`;
  const loadedIds = new Set(graph.pages[key]?.loadedIds || []);
  const loaded = loadedIds.size;
  // Continue outward from this paper's existing connections. Computing this once
  // per batch keeps siblings on the same tier instead of cascading down a column.
  const upward = direction === 'citing';
  const related = Object.values(graph.edges)
    .filter(edge => upward ? edge.target === parentId : edge.source === parentId)
    .map(edge => graph.nodes[upward ? edge.source : edge.target])
    .filter(Boolean);
  const frontier = upward
    ? Math.min(parent.y, ...related.map(node => node.y))
    : Math.max(parent.y, ...related.map(node => node.y));
  const growthY = frontier + (upward ? -1 : 1) * (related.length ? 96 : 170);
  page.papers.forEach((paper, i) => {
    if (paper.id === parentId) return;
    loadedIds.add(paper.id);
    const index = loaded + i;
    const initial = parentId === graph.original && index < 8;
    const slot = initial ? template(direction,index) : null;
    if (!nodes[paper.id]) {
      let x = slot?.x ?? parent.x + (i-(page.papers.length-1)/2)*90;
      let y = slot?.y ?? growthY + (upward ? -1 : 1) * (i % 3) * 24;
      // Move only the new node when its destination is occupied.
      let attempts = 0;
      while (Object.values(nodes).some(n => Math.hypot(n.x-x,n.y-y) < n.radius + radiusFor(paper.citationCount) + 22) && attempts++ < 120) {
        x += attempts % 2 ? 44 : -44;
        y += direction === 'citing' ? -40 : 40;
      }
      const colors = direction === 'citing' ? ['#853A50','#17617A','#34756D','#61405F'] : ['#944B2D','#A85A2B','#B76A38'];
      const hash = [...paper.id].reduce((n,c)=>n+c.charCodeAt(0),0);
      nodes[paper.id] = { paper, x, y, radius:radiusFor(paper.citationCount), color:slot?.color || colors[hash%colors.length] };
    }
    const node = nodes[paper.id];
    const source = direction === 'citing' ? paper.id : parentId;
    const target = direction === 'citing' ? parentId : paper.id;
    const id = edgeKey(source,target);
    if (!edges[id]) {
      const path = slot && slot.x === node.x && slot.y === node.y ? slot.path : `M${parent.x} ${parent.y} C${parent.x} ${(parent.y+node.y)/2} ${node.x} ${(parent.y+node.y)/2} ${node.x} ${node.y}`;
      edges[id] = { id, source, target, path, color:node.color, width:slot?.width || 2.5 };
    }
  });
  return { ...graph, nodes, edges, pages:{...graph.pages,[key]:{next:page.next,total:page.total,loaded:loadedIds.size,loadedIds:[...loadedIds]}} };
}
export function visit(graph, id) {
  const previous = graph.history.at(-1);
  const realEdge = graph.edges[edgeKey(previous,id)] || graph.edges[edgeKey(id,previous)];
  return {...graph,history:previous===id?graph.history:[...graph.history,id],trail:realEdge?{...graph.trail,[realEdge.id]:true}:graph.trail};
}

// Count actual displayed relationships, including links discovered through another paper.
export function connectionStatus(graph, id, direction) {
  const paper = graph?.nodes[id]?.paper;
  if (!paper) return { hasMore:false, remaining:null, displayed:0 };
  const state = graph.pages[`${id}:${direction}`];
  const peers = new Set();
  Object.values(graph.edges).forEach(edge => {
    if (direction === 'citing' && edge.target === id) peers.add(edge.source);
    if (direction === 'references' && edge.source === id) peers.add(edge.target);
  });
  const metadataTotal = direction === 'references'
    ? (paper.referencesKnown ? paper.references.length : null)
    : (paper.citationCountKnown ? paper.citationCount : null);
  const total = state?.total ?? metadataTotal;
  const known = Number.isInteger(total) && total >= 0;
  const remaining = known ? Math.max(0, total - peers.size) : null;
  return {
    hasMore: state?.next !== null && remaining !== 0,
    remaining,
    displayed: peers.size,
  };
}
