import {
    View,
    Text, 
    Image,
    Pressable,
    StyleSheet,
} from 'react-native';

export default function WelcomeScreen({ onStart }) {
    return (
        <View style = {styles.container}>
            <Image
        source={require('../assets/Background.png')}
        style={styles.background}
        resizeMode="stretch"
      />

      <View style={styles.welcomeContent}>
        <Text style={styles.title}>PaperTrail</Text>

        <Text style={styles.tagline}>
          Discover the connections behind research.
        </Text>

        <Pressable
          style={styles.startButton}
          onPress={onStart}
        >
          <Text style={styles.buttonText}>Get Started →</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#101820',
  },
  background: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    opacity: 0.89,
  },
  welcomeContent: {
    position: 'absolute',
    top: '28%',
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  title: {
    fontSize: 52,
    fontWeight: '900',
    color: '#e2bc26',
    letterSpacing: 1.5,
    textShadowColor: 'rgba(0, 0, 0, 0.85)',
    textShadowOffset: { width: 2, height: 3 },
    textShadowRadius: 12,
  },
  tagline: {
    fontSize: 16,
    color: '#fdfdfd',
    textAlign: 'center',
    marginTop: 12,
    textShadowColor: '#000000',
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 6,
  },
  startButton: {
    backgroundColor: '#e7e4c3',
    paddingVertical: 16,
    paddingHorizontal: 42,
    borderRadius: 30,
    marginTop: 38,
    borderWidth: 1,
    borderColor: '##231e1e',
    elevation: 6,
    opacity: 0.86,
  },
  buttonText: {
    color: '#231e1e',
    fontSize: 18,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
});