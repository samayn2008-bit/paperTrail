import React from 'react';
import { Pressable, Text, StyleSheet } from 'react-native';

//
export default function PaperCard({ paper, onPress }) {
  // Join author names with commas
  const authors = paper.authors.slice(0, 3).join(', ') || 'Authors unavailable';
  
  // toLocaleString formats number according to the device's preferences
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`View details for ${paper.title}`}
      style={({ pressed }) => [
        styles.card,
        pressed && styles.pressed,
      ]}
    >
      <Text style={styles.title}>{paper.title}</Text>

      <Text style={styles.authors}>
        {authors}
        {paper.authors.length > 3 ? ', et al.' : ''}
      </Text>


      <Text style={styles.meta}>
        {paper.year} · {paper.citationCount.toLocaleString()} citations
      </Text>

      <Text style={styles.details}>View details →</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { 
    backgroundColor: '#FFFEFA', 
    borderColor: '#D9D5CC', 
    borderWidth: 1, 
    borderRadius: 8, 
    padding: 18, 
    marginBottom: 12 
  },
  pressed: {
    opacity: 0.7,
  },
  title: { 
    color: '#292D28', 
    fontSize: 17, 
    fontWeight: '600', 
    lineHeight: 24 
  },
  authors: { 
    color: '#625F57', 
    fontSize: 14, 
    lineHeight: 21, 
    marginTop: 8 },
  meta: { 
    color: '#625F57', 
    fontSize: 13, 
    marginTop: 10 
  },
  details: {
    color: '#414D3C',
    fontSize: 14,
    fontWeight: '600',
    marginTop: 14,
  },
});
