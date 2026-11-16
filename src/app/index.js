import React from 'react';
import { router } from 'expo-router';
import WelcomeScreen from '../../components/WelcomeScreen';

export default function WelcomeRoute() {
  return (
    <WelcomeScreen
      onStart={() => router.push('/research')}
    />
  );
}