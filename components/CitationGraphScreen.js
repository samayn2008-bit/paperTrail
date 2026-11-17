import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getCitationGraph } from '../services/openalex';
import { createGraphLayout } from '../utils/graphLayout';

const colors = { citing: '#587787', center: '#414D3C', reference: '#A66B40' };

export default function CitationGraphScreen() {
  const { id } = useLocalSearchParams();
  const paperId = Array.isArray(id) ? id[0] : id;
  const insets = useSafeAreaInsets();
  const [graph, setGraph] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [selectedId, setSelectedId] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [viewport, setViewport] = useState(320);
  const scroll = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setGraph(null);
    setError('');
    setZoom(1);
    getCitationGraph(paperId, controller.signal).then((result) => {
      if (!active) return;
      setGraph(result);
      setSelectedId(result.centerId);
    }).catch((failure) => {
      if (active) setError(failure instanceof TypeError ? 'Could not connect. Check your internet connection.' : failure.message);
    });
    return () => { active = false; controller.abort(); };
  }, [paperId, attempt]);

  const layout = graph ? createGraphLayout(graph, zoom) : null;
  const selected = graph?.nodes.find((node) => node.id === selectedId);

  function control(label, action, disabled = false) {
    return <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={action} style={({ pressed }) => [styles.control, (pressed || disabled) && styles.dimmed]}><Text style={styles.controlText}>{label}</Text></Pressable>;
  }

  if (!graph) {
    return <View style={styles.loading}>
      {error ? <>
        <Text accessibilityRole="alert" style={styles.body}>{error}</Text>
        {control('Try again', () => setAttempt((value) => value + 1))}
      </> : <><ActivityIndicator color="#414D3C" size="large" /><Text style={styles.body}>Finding connections…</Text></>}
    </View>;
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
      <View style={styles.intro}>
        <Text style={styles.heading}>Follow the paper trail</Text>
        <Text style={styles.body}>Arrows point from a paper to the work it cites. Tap a node to inspect it. Swipe across the graph to explore.</Text>
        <View style={styles.controls}>
          {control('Zoom −', () => setZoom((value) => Math.max(0.85, value - 0.15)), zoom <= 0.85)}
          {control('Zoom +', () => setZoom((value) => Math.min(1.6, value + 0.15)), zoom >= 1.6)}
          {control('Reset', () => { setZoom(1); setSelectedId(graph.centerId); scroll.current?.scrollTo({ x: Math.max(0, (createGraphLayout(graph).width - viewport) / 2), animated: true }); })}
        </View>
      </View>
      <ScrollView
        ref={scroll}
        horizontal
        nestedScrollEnabled
        onLayout={(event) => setViewport(event.nativeEvent.layout.width)}
        onContentSizeChange={(width) => scroll.current?.scrollTo({ x: Math.max(0, (width - viewport) / 2), animated: false })}
        style={styles.graph}
      >
        <View style={{ width: layout.width, height: layout.height }}>
          <Text style={[styles.rowLabel, { top: 16, color: colors.citing }]}>CITING PAPERS · {layout.nodes.filter((node) => node.kind === 'citing').length}</Text>
          <Text style={[styles.rowLabel, { top: 204, color: colors.center }]}>SELECTED PAPER</Text>
          <Text style={[styles.rowLabel, { top: 392, color: colors.reference }]}>REFERENCES · {layout.nodes.filter((node) => node.kind === 'reference').length}</Text>
          {layout.edges.map((edge) => {
            const dx = edge.x2 - edge.x1;
            const dy = edge.y2 - edge.y1;
            const length = Math.hypot(dx, dy);
            const angle = Math.atan2(dy, dx);
            const color = colors[edge.kind];
            return <React.Fragment key={edge.key}>
              <View pointerEvents="none" style={{ position: 'absolute', left: (edge.x1 + edge.x2) / 2 - length / 2, top: (edge.y1 + edge.y2) / 2 - 1, width: length, height: 2, backgroundColor: color, transform: [{ rotate: `${angle}rad` }] }} />
              <View pointerEvents="none" style={{ position: 'absolute', left: edge.x2 - 8 * Math.cos(angle) - 5, top: edge.y2 - 8 * Math.sin(angle) - 5, width: 0, height: 0, borderTopWidth: 5, borderBottomWidth: 5, borderLeftWidth: 10, borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: color, transform: [{ rotate: `${angle}rad` }] }} />
            </React.Fragment>;
          })}
          {layout.nodes.map((node) => <Pressable
            key={node.key}
            accessibilityRole="button"
            accessibilityLabel={`${node.kind === 'center' ? 'Selected paper' : node.kind === 'citing' ? 'Citing paper' : 'Reference'}: ${node.title}`}
            accessibilityState={{ selected: selectedId === node.id }}
            onPress={() => setSelectedId(node.id)}
            style={({ pressed }) => [styles.node, { left: node.x, top: node.y, width: node.width, height: node.height, borderColor: colors[node.kind], backgroundColor: node.kind === 'center' ? '#414D3C' : '#FFFEFA', borderWidth: selectedId === node.id ? 3 : 1 }, pressed && styles.dimmed]}
          >
            <Text numberOfLines={3} style={[styles.nodeTitle, node.kind === 'center' && styles.light]}>{node.title}</Text>
            <Text style={[styles.year, node.kind === 'center' && styles.light]}>{node.year ?? 'Year unavailable'}</Text>
          </Pressable>)}
        </View>
      </ScrollView>
      <View style={styles.intro}>
        {graph.edges.length === 0 && <Text style={styles.body}>No citation connections were found in OpenAlex for this paper.</Text>}
        <Text style={styles.note}>A sample of up to 5 references and 5 citing papers. Blue: citing papers. Brown: references. The same paper can appear in both rows.</Text>
        {selected && <View style={styles.preview}>
          <Text style={styles.previewTitle}>{selected.title}</Text>
          <Text style={styles.body}>{selected.year ?? 'Year unavailable'} · {selected.citationCount.toLocaleString()} citations</Text>
          {control('Open paper details', () => router.push({ pathname: '/paper/[id]', params: { id: selected.id } }))}
        </View>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F7F3EA' },
  loading: { flex: 1, backgroundColor: '#F7F3EA', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 16 },
  intro: { padding: 20, gap: 12 },
  heading: { color: '#292D28', fontSize: 25, fontWeight: '600' },
  body: { color: '#625F57', fontSize: 15, lineHeight: 23 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  control: { minHeight: 44, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: '#E8E4D9', borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  controlText: { color: '#414D3C', fontWeight: '600', fontSize: 14 },
  dimmed: { opacity: 0.5 },
  graph: { backgroundColor: '#EFECE3', borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#D9D5CC' },
  rowLabel: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontSize: 11, fontWeight: '700', letterSpacing: 1 },
  node: { position: 'absolute', borderRadius: 12, padding: 12, justifyContent: 'space-between' },
  nodeTitle: { color: '#292D28', fontSize: 13, fontWeight: '600', lineHeight: 18 },
  year: { color: '#625F57', fontSize: 11 },
  light: { color: '#FFFEFA' },
  note: { color: '#625F57', fontSize: 12, lineHeight: 19 },
  preview: { backgroundColor: '#FFFEFA', borderRadius: 12, padding: 18, gap: 12, borderWidth: 1, borderColor: '#D9D5CC' },
  previewTitle: { color: '#292D28', fontSize: 18, lineHeight: 26, fontWeight: '600' },
});
