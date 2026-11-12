import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function PaperCard({ paper }) {
  const authors = paper.authors.slice(0, 3).join(', ') || 'Authors unavailable';

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{paper.title}</Text>
      <Text style={styles.authors}>
        {authors}{paper.authors.length > 3 ? ', et al.' : ''}
      </Text>
      <Text style={styles.meta}>
        {paper.year} · {paper.citationCount.toLocaleString()} citations
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: '#FFFEFA', borderColor: '#D9D5CC', borderWidth: 1, borderRadius: 8, padding: 18, marginBottom: 12 },
  title: { color: '#292D28', fontSize: 17, fontWeight: '600', lineHeight: 24 },
  authors: { color: '#625F57', fontSize: 14, lineHeight: 21, marginTop: 8 },
  meta: { color: '#625F57', fontSize: 13, marginTop: 10 },
});
