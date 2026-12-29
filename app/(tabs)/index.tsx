import { StatusBar } from 'expo-status-bar';
import { 
  StyleSheet, Text, View, ImageBackground, TouchableOpacity, 
  Animated, PanResponder, Dimensions 
} from 'react-native';
import { useState, useRef, useEffect } from 'react';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');
const MAX_PULL_DISTANCE = 100; 
const MAX_ANGLE = 70; 

const GAME_COLORS = ['#ef4444', '#3b82f6', '#22c55e', '#eab308', '#a855f7']; 

export default function App() {
  const [gameStatus, setGameStatus] = useState('start'); 
  const [score, setScore] = useState(0);
  const [arrowsLeft, setArrowsLeft] = useState(10);
  const [arrowColor, setArrowColor] = useState(GAME_COLORS[0]);
  const [balloons, setBalloons] = useState([]);

  const pullDistance = useRef(new Animated.Value(0)).current; 
  const arrowFlightY = useRef(new Animated.Value(0)).current; 
  const aimAngle = useRef(new Animated.Value(0)).current; 
  const [isShooting, setIsShooting] = useState(false);

  const gameState = useRef({
    balloons: [],
    arrowColor: GAME_COLORS[0],
    currentAngle: 0,
    isShooting: false,
    arrowsLeft: 10,
  });

  useEffect(() => {
    gameState.current = { balloons, arrowColor, currentAngle: gameState.current.currentAngle, isShooting, arrowsLeft };
  }, [balloons, arrowColor, isShooting, arrowsLeft]);

  const startGame = () => {
    const newBalloons = [];
    const spacingX = SCREEN_WIDTH / 5;
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5; col++) {
        newBalloons.push({
          id: `${row}-${col}`,
          x: col * spacingX + (spacingX / 2),
          y: 80 + (row * 70), 
          color: GAME_COLORS[Math.floor(Math.random() * GAME_COLORS.length)],
          active: true
        });
      }
    }
    setBalloons(newBalloons);
    setScore(0);
    setArrowsLeft(10);
    setArrowColor(GAME_COLORS[Math.floor(Math.random() * GAME_COLORS.length)]);
    setGameStatus('playing');
  };

  // --- FIXED COLLISION TRACKER ---
  useEffect(() => {
    const listener = arrowFlightY.addListener(({ value }) => {
      const state = gameState.current;
      if (value === 0 || !state.isShooting) return;

      const distance = Math.abs(value);
      const angleInRadians = state.currentAngle * (Math.PI / 180);

      // PERFECTED SCREEN MATH:
      // Crossbow is bottom: 50. ArrowContainer is bottom: 120. 
      // Arrow total height is 110 (90 shaft + 20 head). 
      // 50 + 120 + 110 = exactly 280 pixels from the bottom of the screen.
      const startX = SCREEN_WIDTH / 2;
      const startY = SCREEN_HEIGHT - 280; 
      
      const currentX = startX + (distance * Math.sin(angleInRadians));
      const currentY = startY - (distance * Math.cos(angleInRadians));

      for (let i = 0; i < state.balloons.length; i++) {
        const b = state.balloons[i];
        
        // FIXED LOGIC: Only check for a hit if the balloon is active AND the color matches.
        // If the color is wrong, the arrow will ignore it and pass right through.
        if (b.active && b.color === state.arrowColor) {
          
          const balloonCenterX = b.x;
          const balloonCenterY = b.y + 25; // Balloon height is 50, so center is +25

          // Centered hitbox for better cross-device accuracy
          if (Math.abs(balloonCenterX - currentX) < 35 && Math.abs(balloonCenterY - currentY) < 40) {
            handleCollision(i);
            break; 
          }
        }
      }
    });

    return () => arrowFlightY.removeListener(listener);
  }, []);

  const handleCollision = (balloonIndex) => {
    // Stop the arrow instantly
    arrowFlightY.stopAnimation();
    arrowFlightY.setValue(0);
    aimAngle.setValue(0);
    setIsShooting(false);
    gameState.current.isShooting = false;
    gameState.current.currentAngle = 0;

    // Blast balloon and increase score
    setScore(s => s + 10);
    setBalloons(prev => prev.map((b, i) => i === balloonIndex ? { ...b, active: false } : b));
    
    // Load a new random arrow color without decreasing ammo
    setArrowColor(GAME_COLORS[Math.floor(Math.random() * GAME_COLORS.length)]);
  };

  const handleOffScreenMiss = () => {
    arrowFlightY.setValue(0);
    aimAngle.setValue(0);
    setIsShooting(false);
    gameState.current.isShooting = false;
    gameState.current.currentAngle = 0;

    // The user missed a matching balloon completely. Penalize 1 arrow.
    setArrowsLeft(prev => prev - 1);
    setArrowColor(GAME_COLORS[Math.floor(Math.random() * GAME_COLORS.length)]);
  };

  const handleShuffle = () => {
    if (arrowsLeft > 0 && !isShooting) {
      setArrowsLeft(prev => prev - 1);
      setArrowColor(GAME_COLORS[Math.floor(Math.random() * GAME_COLORS.length)]);
    }
  };

  useEffect(() => {
    if (gameStatus !== 'playing') return;

    const activeBalloons = balloons.filter(b => b.active);
    if (activeBalloons.length === 0 && balloons.length > 0) {
      setGameStatus('won');
    } else if (arrowsLeft <= 0) {
      setGameStatus('lost');
    }
  }, [balloons, arrowsLeft, gameStatus]);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !isShooting,
      onPanResponderMove: (evt, gestureState) => {
        if (gestureState.dy > 0) {
          const pull = Math.sqrt(Math.pow(gestureState.dx, 2) + Math.pow(gestureState.dy, 2));
          pullDistance.setValue(Math.min(pull, MAX_PULL_DISTANCE));

          let angle = Math.atan2(-gestureState.dx, gestureState.dy) * (180 / Math.PI);
          angle = Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, angle));
          
          aimAngle.setValue(angle);
          gameState.current.currentAngle = angle; 
        }
      },
      onPanResponderRelease: (evt, gestureState) => {
        const pullForce = Math.sqrt(Math.pow(gestureState.dx, 2) + Math.pow(gestureState.dy, 2));
        if (pullForce > 20 && gestureState.dy > 0) { 
          shootArrow(pullForce);
        } else {
          Animated.parallel([
            Animated.spring(pullDistance, { toValue: 0, useNativeDriver: false }), 
            Animated.spring(aimAngle, { toValue: 0, useNativeDriver: false })      
          ]).start();
        }
      }
    })
  ).current;

  const shootArrow = (pullForce) => {
    setIsShooting(true);
    gameState.current.isShooting = true;
    const finalForce = Math.min(pullForce, MAX_PULL_DISTANCE); 
    const flightDuration = 1200 - (finalForce * 8); 

    pullDistance.setValue(0);
    
    Animated.timing(arrowFlightY, {
      toValue: -1200, 
      duration: flightDuration,
      useNativeDriver: false, // Must be false for pixel-perfect tracker syncing
    }).start(({ finished }) => {
      // If the animation finishes playing, it means it never hit a matching balloon
      if (finished) {
        handleOffScreenMiss();
      }
    });
  };

  const rotateInterpolation = aimAngle.interpolate({
    inputRange: [-70, 70], outputRange: ['-70deg', '70deg'], extrapolate: 'clamp'
  });

  if (gameStatus === 'start') {
    return (
      <View style={styles.menuContainer}>
        <Text style={styles.title}>SharpShooter</Text>
        <TouchableOpacity style={styles.menuButton} onPress={startGame}>
          <Text style={styles.menuButtonText}>PLAY NOW</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (gameStatus === 'won' || gameStatus === 'lost') {
    return (
      <View style={styles.menuContainer}>
        <Text style={styles.title}>{gameStatus === 'won' ? 'YOU WIN!' : 'GAME OVER'}</Text>
        <Text style={styles.scoreText}>Final Score: {score}</Text>
        <TouchableOpacity style={styles.menuButton} onPress={startGame}>
          <Text style={styles.menuButtonText}>PLAY AGAIN</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.gameContainer}>
      
      <View style={styles.hud}>
        <Text style={styles.hudText}>Score: {score}</Text>
        <Text style={styles.hudText}>Arrows: {arrowsLeft}</Text>
      </View>

      {balloons.map((balloon) => {
        if (!balloon.active) return null;
        return (
          <View key={balloon.id} style={[styles.balloon, { left: balloon.x - 20, top: balloon.y, backgroundColor: balloon.color }]}>
            <View style={[styles.balloonKnot, { borderBottomColor: balloon.color }]} />
          </View>
        );
      })}

      <TouchableOpacity style={styles.shuffleButton} onPress={handleShuffle}>
        <Text style={styles.shuffleText}>SHUFFLE</Text>
      </TouchableOpacity>

      <Animated.View style={[styles.crossbowContainer, { transform: [{ rotate: rotateInterpolation }] }]}>
        <Animated.View style={[styles.arrowContainer, { transform: [{ translateY: isShooting ? arrowFlightY : pullDistance }] }]}>
          <View style={[styles.arrowHead, { borderBottomColor: arrowColor }]} />
          <View style={[styles.arrowShaft, { backgroundColor: arrowColor }]} />
        </Animated.View>
        
        <View {...panResponder.panHandlers} style={styles.touchableWeapon}>
          <View style={styles.bowArms} />
          <View style={styles.stock} />
        </View>
      </Animated.View>
      
      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  menuContainer: { flex: 1, backgroundColor: '#1e293b', alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 48, fontWeight: 'bold', color: '#ffffff', marginBottom: 20 },
  scoreText: { fontSize: 24, color: '#4ade80', marginBottom: 40 },
  menuButton: { backgroundColor: '#ef4444', padding: 15, borderRadius: 8 },
  menuButtonText: { color: '#ffffff', fontSize: 20, fontWeight: 'bold' },

  gameContainer: { flex: 1, backgroundColor: '#0f172a', paddingTop: 40 },
  hud: { flexDirection: 'row', justifyContent: 'space-between', padding: 20 },
  hudText: { color: '#ffffff', fontSize: 20, fontWeight: 'bold' },

  shuffleButton: { position: 'absolute', bottom: 30, right: 20, backgroundColor: '#334155', padding: 15, borderRadius: 8, zIndex: 10 },
  shuffleText: { color: '#fff', fontWeight: 'bold' },

  balloon: { position: 'absolute', width: 40, height: 50, borderRadius: 20 },
  balloonKnot: { position: 'absolute', bottom: -5, left: 15, width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderBottomWidth: 8, borderLeftColor: 'transparent', borderRightColor: 'transparent' },

  crossbowContainer: { position: 'absolute', bottom: 50, left: (SCREEN_WIDTH / 2) - 100, width: 200, alignItems: 'center', height: 300, justifyContent: 'flex-end' },
  touchableWeapon: { alignItems: 'center', zIndex: 5, padding: 20, width: '100%' },
  stock: { width: 30, height: 120, backgroundColor: '#5c4033', borderBottomLeftRadius: 10, borderBottomRightRadius: 10, zIndex: 1 },
  bowArms: { width: 160, height: 18, backgroundColor: '#94a3b8', borderRadius: 10, position: 'absolute', bottom: 90, zIndex: 2 },
  
  arrowContainer: { position: 'absolute', bottom: 120, alignItems: 'center', zIndex: 3 },
  arrowShaft: { width: 6, height: 90 },
  arrowHead: { width: 0, height: 0, backgroundColor: 'transparent', borderStyle: 'solid', borderLeftWidth: 10, borderRightWidth: 10, borderBottomWidth: 20, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
});