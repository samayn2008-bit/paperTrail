import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getPaperDetails } from '../services/openalex';

export default function PaperDetailsScreen() {
  const { id } = useLocalSearchParams();
  const paperId = Array.isArray(id) ? id[0] : id;
  const insets = useSafeAreaInsets();

  const [paper, setPaper] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [linkError, setLinkError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    // A route change or retry starts a fresh request and resets the loading UI.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    setError('');
    setLinkError('');
    setPaper(null);

    const timeout = setTimeout(() => controller.abort(), 15000);

    async function loadPaper() {
      try {
        const result = await getPaperDetails(
          paperId,
          controller.signal
        );

        if (active) setPaper(result);
      } catch (failure) {
        if (!active) return;

        setError(
          controller.signal.aborted
            ? 'The request took too long. Please try again.'
            : failure instanceof TypeError
              ? 'Could not connect. Check your internet connection.'
              : failure.message
        );
      } finally {
        clearTimeout(timeout);

        if (active) setLoading(false);
      }
    }

    loadPaper();

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [paperId, attempt]);


  async function openSource() {
    if (!paper?.sourceUrl) return;

    setLinkError('');

    try {
      await Linking.openURL(paper.sourceUrl);
    } catch {
      setLinkError('Could not open the source link.');
    }
  }

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#414D3C" />
        <Text style={styles.status}>Loading paper…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centered}>
        <Text accessibilityRole="alert" style={styles.status}>
          {error}
        </Text>

        <Pressable
          accessibilityRole="button"
          onPress={() => setAttempt((value) => value + 1)}
          style={({ pressed }) => [
            styles.button,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.buttonText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  if (!paper) return null;

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom, 24) + 24 },
      ]}
    >
      <Text style={styles.eyebrow}>PAPER DETAILS · OPENALEX</Text>

      <Text accessibilityRole="header" style={styles.title}>
        {paper.title}
      </Text>

      <Text selectable style={styles.authors}>
        {paper.authors.join(', ') || 'Authors unavailable'}
      </Text>

      <View style={styles.metadata}>
        <Text style={styles.metaText}>{paper.year}</Text>
        <Text style={styles.metaText}>{paper.venue}</Text>
        <Text style={styles.metaText}>
          {paper.citationCount.toLocaleString()} citations
        </Text>
      </View>

      <Text accessibilityRole="header" style={styles.sectionTitle}>
        Abstract
      </Text>

      <Text selectable style={styles.abstract}>
        {paper.abstract || 'No abstract is available for this paper.'}
      </Text>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push({ pathname: '/knowledge-tree', params: { id: paperId } })}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Text style={styles.buttonText}>Explore Knowledge Tree</Text>
      </Pressable>

      {paper.sourceUrl ? (
        <>
          <Pressable
            accessibilityRole="link"
            accessibilityHint="Opens the paper source in your browser"
            onPress={openSource}
            style={({ pressed }) => [
              styles.button,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.buttonText}>Open original source</Text>
          </Pressable>

          <Text style={styles.note}>
            Full text may require access through a publisher or institution.
          </Text>
        </>
      ) : (
        <Text style={styles.note}>
          No original-source link is available.
        </Text>
      )}

      {linkError ? (
        <Text accessibilityRole="alert" style={styles.linkError}>
          {linkError}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F7F3EA',
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  centered: {
    flex: 1,
    backgroundColor: '#F7F3EA',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  status: {
    color: '#625F57',
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
    marginTop: 16,
  },
  eyebrow: {
    color: '#625F57',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1.2,
    marginBottom: 16,
  },
  title: {
    color: '#292D28',
    fontSize: 28,
    fontWeight: '600',
    lineHeight: 36,
    letterSpacing: -0.5,
  },
  authors: {
    color: '#625F57',
    fontSize: 16,
    lineHeight: 25,
    marginTop: 18,
  },
  metadata: {
    marginTop: 24,
    paddingVertical: 18,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#D9D5CC',
    gap: 8,
  },
  metaText: {
    color: '#625F57',
    fontSize: 14,
    lineHeight: 21,
  },
  sectionTitle: {
    color: '#292D28',
    fontSize: 21,
    fontWeight: '600',
    marginTop: 28,
    marginBottom: 12,
  },
  abstract: {
    color: '#45483F',
    fontSize: 16,
    lineHeight: 27,
  },
  button: {
    backgroundColor: '#414D3C',
    borderRadius: 8,
    minHeight: 50,
    paddingHorizontal: 24,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 28,
  },
  pressed: {
    opacity: 0.7,
  },
  buttonText: {
    color: '#FFFEFA',
    fontSize: 16,
    fontWeight: '600',
  },
  note: {
    color: '#625F57',
    fontSize: 13,
    lineHeight: 20,
    marginTop: 12,
  },
  linkError: {
    color: '#9B352D',
    fontSize: 14,
    marginTop: 12,
  },
});
