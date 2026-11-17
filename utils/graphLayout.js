export function createGraphLayout(graph, zoom = 1) {
  const center = graph.nodes.find((node) => node.id === graph.centerId);
  if (!center) return { nodes: [], edges: [], width: 320, height: 400 };
  const incoming = new Set(graph.edges.filter((edge) => edge.target === center.id).map((edge) => edge.source));
  const outgoing = new Set(graph.edges.filter((edge) => edge.source === center.id).map((edge) => edge.target));
  const citing = graph.nodes.filter((node) => incoming.has(node.id) && node.id !== center.id);
  const references = graph.nodes.filter((node) => outgoing.has(node.id) && node.id !== center.id);
  const cardWidth = 144 * zoom;
  const cardHeight = 112;
  const gap = 24 * zoom;
  const columns = Math.max(citing.length, references.length, 1);
  const width = Math.max(320, columns * (cardWidth + gap) + gap);
  const nodes = [];
  function row(items, y, kind) {
    const rowWidth = items.length * cardWidth + Math.max(0, items.length - 1) * gap;
    items.forEach((node, index) => nodes.push({ ...node, kind, x: (width - rowWidth) / 2 + index * (cardWidth + gap), y, width: cardWidth, height: cardHeight, key: `${kind}:${node.id}` }));
  }
  row(citing, 44, 'citing');
  row([center], 232, 'center');
  row(references, 420, 'reference');
  const middle = nodes.find((node) => node.kind === 'center');
  const edges = nodes.filter((node) => node.kind !== 'center').map((node) => {
    const from = node.kind === 'citing' ? node : middle;
    const to = node.kind === 'citing' ? middle : node;
    return { key: node.key, x1: from.x + from.width / 2, y1: from.y + from.height, x2: to.x + to.width / 2, y2: to.y, kind: node.kind };
  });
  return { nodes, edges, width, height: 556 };
}
