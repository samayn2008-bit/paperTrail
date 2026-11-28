
import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  FlatList,
  Pressable,
} from 'react-native';
import PaperCard from './PaperCard';
import { searchPapers } from '../services/openalex';
import { router } from 'expo-router';



export default function ResearchScreen() {
  const [search, setSearch] = useState('');
  const [papers, setPapers] = useState([]);
  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const request = useRef(null);

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  async function submitSearch() {
    const query = search.trim();
    request.current?.abort();
    request.current = null;
    if (!query) {
      setPapers([]);
      setStatus('idle');
      setError('');
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setSubmittedQuery(query);
    setStatus('loading');
    setError('');
    setPapers([]);
    // Allow time for mobile networks and the local API proxy to respond.
    const timeout = setTimeout(() => controller.abort(), 30000);

    try {
      const results = await searchPapers(query, controller.signal);
      if (request.current !== controller) return;
      setPapers(results);
      setStatus('success');
    } catch (failure) {
      if (request.current !== controller) return;
      setError(controller.signal.aborted
        ? 'The search timed out. Check that the backend is running, then tap Search to try again.'
        : failure instanceof TypeError
          ? 'Could not connect. Check your internet connection and try again.'
          : failure.message);
      setStatus('error');
    } finally {
      clearTimeout(timeout);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>DataSet Library</Text>

      <TextInput
        style={styles.searchBar}
        placeholder="Search papers or topics..."
        placeholderTextColor="#8C8982"
        value={search}
        onChangeText={setSearch}
        returnKeyType="search"
        onSubmitEditing={submitSearch}
        autoCorrect={false}
        accessibilityLabel="Search papers or topics"
      />
      <Pressable
        onPress={submitSearch}
        disabled={!search.trim()}
        accessibilityRole="button"
        style={({ pressed }) => [styles.button, (!search.trim() || pressed) && styles.dimmed]}
      >
        <Text style={styles.buttonText}>Search</Text>
      </Pressable>

      {status === 'loading' && (
        <View style={styles.message} accessibilityLiveRegion="polite">
          <ActivityIndicator color="#414D3C" />
          <Text style={styles.messageText}>Searching OpenAlex…</Text>
        </View>
      )}
      {status === 'error' && <Text accessibilityRole="alert" style={styles.messageText}>{error}</Text>}
      {status === 'success' && (
        <FlatList
          data={papers}
          keyExtractor={(paper) => paper.id}
          renderItem={({ item }) => (
            <PaperCard
              paper={item}
              onPress={() => {
                const id = item.id.split('/').pop();

                router.push({
                  pathname: '/paper/[id]',
                  params: { id },
                });
              }}
            />
          )}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.results}
          ListHeaderComponent={<Text style={styles.resultLabel}>Results for “{submittedQuery}” · OpenAlex</Text>}
          ListEmptyComponent={<Text style={styles.messageText}>No papers found. Try another title or topic.</Text>}
          ListFooterComponent={papers.length > 0 ? <Text style={styles.resultLabel}>Showing up to 20 results.</Text> : null}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { minHeight: 48, backgroundColor: '#414D3C', borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginTop: 12, marginBottom: 20 },
  buttonText: { color: '#FFFEFA', fontSize: 16, fontWeight: '600' },
  dimmed: { opacity: 0.5 },
  message: { alignItems: 'center', gap: 12, paddingVertical: 24 },
  messageText: { color: '#625F57', fontSize: 15, lineHeight: 23 },
  results: { paddingBottom: 36 },
  resultLabel: { color: '#625F57', fontSize: 13, marginBottom: 16 },
  container: {
    flex: 1,
    backgroundColor: '#F7F3EA',
    paddingHorizontal: 24,
    paddingTop: 100,
  },
  title: {
    fontSize: 34,
    fontWeight: '600',
    color: '#292D28',
    textAlign: 'center',
    letterSpacing: -0.8,
    marginBottom: 36,
  },
  searchBar: {
    height: 52,
    backgroundColor: '#FFFEFA',
    borderWidth: 1,
    borderColor: '#D9D5CC',
    borderRadius: 8,
    paddingHorizontal: 18,
    fontSize: 16,
    color: '#292D28',
  },
});
