import React from 'react';
import { Stack } from 'expo-router';

export default function RootLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: '#F7F3EA' },
        headerTintColor: '#292D28',
        headerShadowVisible: false,
        contentStyle: { backgroundColor: '#F7F3EA' },
      }}
    >
      <Stack.Screen
        name="index"
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="research"
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="paper/[id]"
        options={{ title: 'Paper details' }}
      />
      <Stack.Screen
        name="graph/[id]"
        options={{ title: 'Citation graph' }}
      />
    </Stack>
  );
}
