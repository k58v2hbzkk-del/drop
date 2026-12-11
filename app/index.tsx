import { router } from 'expo-router'
import { useEffect } from 'react'
import { View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated'
import { StatusBar } from 'expo-status-bar'
import { T, CrateImg } from '@/components/ui'
import { C } from '@/constants/theme'

// Opening screen: black, a wide-spaced DROP wordmark, and a crate falling onto its pin.
export default function Splash() {
  const word = useSharedValue(0)
  const fall = useSharedValue(-260)
  const squash = useSharedValue(1)
  const shadow = useSharedValue(0)

  useEffect(() => {
    word.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) })
    fall.value = withDelay(500, withSpring(0, { damping: 9, stiffness: 120 }))
    shadow.value = withDelay(500, withTiming(1, { duration: 600 }))
    squash.value = withDelay(820, withSequence(withTiming(0.86, { duration: 90 }), withSpring(1, { damping: 6 })))
    const t = setTimeout(() => router.replace('/home'), 2100)
    return () => clearTimeout(t)
  }, [])

  const wordStyle = useAnimatedStyle(() => ({ opacity: word.value, letterSpacing: 18 - 8 * word.value, transform: [{ translateY: (1 - word.value) * 12 }] }))
  const crateStyle = useAnimatedStyle(() => ({ transform: [{ translateY: fall.value }, { scaleY: squash.value }, { scaleX: 2 - squash.value }] }))
  const shadowStyle = useAnimatedStyle(() => ({ opacity: shadow.value * 0.5, transform: [{ scaleX: 0.4 + 0.6 * shadow.value }] }))

  return (
    <View style={{ flex: 1, backgroundColor: '#0B0B0C', alignItems: 'center', justifyContent: 'center' }}>
      <StatusBar style="light" />
      <Animated.View style={crateStyle}>
        <CrateImg size={120} />
      </Animated.View>
      <Animated.View style={[{ width: 90, height: 14, borderRadius: 7, backgroundColor: C.orange, marginTop: 4 }, shadowStyle]} />
      <Animated.View style={[{ marginTop: 40 }, wordStyle]}>
        <T w="x" size={30} color="#F5F5F5">
          DROP
        </T>
      </Animated.View>
      <Animated.View style={[{ position: 'absolute', bottom: 64 }, { opacity: 0.5 }]}>
        <T w="m" size={12} color="#8B8B92">
          Real money, hidden in real places
        </T>
      </Animated.View>
    </View>
  )
}
