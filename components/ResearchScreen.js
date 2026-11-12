
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
} from 'react-native';

export default function ResearchScreen() {
  const [search, setSearch] = useState('');

  return (
    <View style={styles.container}>
      <Text style={styles.title}>DataSet Library</Text>

      <TextInput
        style={styles.searchBar}
        placeholder="Search datasets..."
        placeholderTextColor="#8C8982"
        value={search}
        onChangeText={setSearch}
        returnKeyType="search"
      />
    </View>
  );
}

const styles = StyleSheet.create({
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
