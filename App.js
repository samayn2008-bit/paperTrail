import React, { useState } from 'react';
import WelcomeScreen from './components/WelcomeScreen';
import ResearchScreen from './components/ResearchScreen';


export default function App() {
  const [started, setStarted] = useState(false);

  if (!started) {
    return <WelcomeScreen onStart={() => setStarted(true)}/>;
  }

  return <ResearchScreen onBack = {() => setStarted(false)}/>;
}