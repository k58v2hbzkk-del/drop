import { LinearGradient } from 'expo-linear-gradient'
import * as Haptics from 'expo-haptics'
import { ReactNode, useEffect } from 'react'
import { ActivityIndicator, Image, Modal, Pressable, StyleProp, Text, TextProps, TextStyle, View, ViewStyle } from 'react-native'
import Svg, { Circle, Path, Rect } from 'react-native-svg'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated'
import { C, F, METAL } from '@/constants/theme'

export const crate = require('@/assets/images/crate.png')

export function T({ w = 'r', size = 15, color = C.ink, style, ...rest }: TextProps & { w?: keyof typeof F; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  return <Text {...rest} style={[{ fontFamily: F[w], fontSize: size, color, letterSpacing: size >= 24 ? -0.6 : -0.1 }, style]} />
}

export function Btn({ title, onPress, kind = 'dark', disabled, busy, icon, style }: { title: string; onPress?: () => void; kind?: 'dark' | 'orange' | 'light'; disabled?: boolean; busy?: boolean; icon?: ReactNode; style?: StyleProp<ViewStyle> }) {
  const bg = kind === 'dark' ? C.ink : kind === 'orange' ? C.orange : C.card
  const fg = kind === 'light' ? C.ink : '#fff'
  return (
    <Pressable
      disabled={disabled || busy}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {})
        onPress?.()
      }}
      style={({ pressed }) => [
        { height: 56, borderRadius: 28, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, opacity: disabled ? 0.35 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={fg} /> : icon}
      <T w="b" size={16} color={fg}>
        {title}
      </T>
    </Pressable>
  )
}

export function Pill({ label, active, onPress, count }: { label: string; active?: boolean; onPress?: () => void; count?: number }) {
  return (
    <Pressable onPress={onPress} style={{ paddingHorizontal: 16, height: 38, borderRadius: 19, backgroundColor: active ? C.ink : '#fff', borderWidth: 1, borderColor: active ? C.ink : C.line, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <T w="s" size={13} color={active ? '#fff' : C.ink2}>
        {label}
      </T>
      {count != null && (
        <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: active ? '#333' : C.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}>
          <T w="s" size={11} color={active ? '#fff' : C.muted}>
            {count}
          </T>
        </View>
      )}
    </Pressable>
  )
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ backgroundColor: '#fff', borderRadius: 24, padding: 18, borderWidth: 1, borderColor: C.line, shadowColor: '#4a2a14', shadowOpacity: 0.06, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 2 }, style]}>{children}</View>
}

export function Progress({ value, color = C.orange }: { value: number; color?: string }) {
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: C.line, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: '100%', backgroundColor: color, borderRadius: 3 }} />
    </View>
  )
}

/** The token cards from the card-picker reference: brushed metal, contactless mark, token name. */
export function MetalCard({ kind, symbol, name, price, sub, width = 300 }: { kind: keyof typeof METAL; symbol: string; name: string; price: string; sub?: string; width?: number }) {
  const m = METAL[kind]
  const h = width * 1.45
  return (
    <LinearGradient colors={m.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width, height: h, borderRadius: 26, padding: 22, justifyContent: 'space-between', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 22, shadowOffset: { width: 0, height: 16 }, elevation: 10 }}>
      <LinearGradient colors={['rgba(255,255,255,0.22)', 'rgba(255,255,255,0)']} start={{ x: 0, y: 0 }} end={{ x: 0.6, y: 0.6 }} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderRadius: 26 }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T w="x" size={13} color={m.sub} style={{ letterSpacing: 3 }}>
          DROP
        </T>
        <Svg width={26} height={26} viewBox="0 0 24 24">
          <Path d="M8 6a9 9 0 0 1 0 12M12 3.5a13 13 0 0 1 0 17M4.5 9a4.5 4.5 0 0 1 0 6" stroke={m.sub} strokeWidth={1.8} fill="none" strokeLinecap="round" />
        </Svg>
      </View>
      <View style={{ width: 44, height: 34, borderRadius: 7, backgroundColor: kind === 'onyx' ? '#C9A15A' : '#B8B8BE', opacity: 0.85 }} />
      <View>
        <T w="x" size={44} color={m.text} style={{ letterSpacing: -1.5 }}>
          {symbol}
        </T>
        <T w="m" size={14} color={m.sub}>
          {name}
        </T>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 }}>
          <T w="b" size={16} color={m.text}>
            {price}
          </T>
          {sub ? (
            <T w="m" size={13} color={m.sub}>
              {sub}
            </T>
          ) : null}
        </View>
      </View>
    </LinearGradient>
  )
}

export function CrateImg({ size = 64 }: { size?: number }) {
  return <Image source={crate} style={{ width: size, height: size }} resizeMode="contain" />
}

export function Attribution({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', paddingVertical: 10 }, style]}>
      <Svg width={14} height={14} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={11} fill="#8DC63F" />
        <Circle cx={15} cy={9} r={2.6} fill="#fff" />
      </Svg>
      <T w="m" size={12} color={C.muted}>
        Data by Coingecko API
      </T>
    </View>
  )
}

export function Icon({ name, size = 22, color = C.ink }: { name: 'radar' | 'plus' | 'user' | 'back' | 'pin' | 'search' | 'share' | 'check' | 'bolt' | 'globe'; size?: number; color?: string }) {
  const s = { stroke: color, strokeWidth: 2, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'radar' && (
        <>
          <Circle cx={12} cy={12} r={9} {...s} />
          <Circle cx={12} cy={12} r={4.5} {...s} />
          <Path d="M12 12l6-6" {...s} />
        </>
      )}
      {name === 'plus' && <Path d="M12 5v14M5 12h14" {...s} strokeWidth={2.6} />}
      {name === 'user' && (
        <>
          <Circle cx={12} cy={8} r={4} {...s} />
          <Path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" {...s} />
        </>
      )}
      {name === 'back' && <Path d="M15 5l-7 7 7 7" {...s} strokeWidth={2.4} />}
      {name === 'pin' && (
        <>
          <Path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" {...s} />
          <Circle cx={12} cy={10} r={2.5} {...s} />
        </>
      )}
      {name === 'search' && (
        <>
          <Circle cx={11} cy={11} r={7} {...s} />
          <Path d="M20 20l-4-4" {...s} />
        </>
      )}
      {name === 'share' && <Path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" {...s} />}
      {name === 'check' && <Path d="M5 12.5l4.5 4.5L19 7" {...s} strokeWidth={2.6} />}
      {name === 'bolt' && <Path d="M13 2L4 14h7l-1 8 9-12h-7z" {...s} />}
      {name === 'globe' && (
        <>
          <Circle cx={12} cy={12} r={9} {...s} />
          <Path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" {...s} />
        </>
      )}
    </Svg>
  )
}

export function Badge({ text, tone = 'orange' }: { text: string; tone?: 'orange' | 'dark' | 'green' | 'grey' }) {
  const map = { orange: [C.orangeSoft, '#B9470A'], dark: [C.ink, '#fff'], green: ['#DCFCE7', '#166534'], grey: [C.card, C.ink2] } as const
  const [bg, fg] = map[tone]
  return (
    <View style={{ backgroundColor: bg, paddingHorizontal: 10, height: 24, borderRadius: 12, justifyContent: 'center', alignSelf: 'flex-start' }}>
      <T w="s" size={11} color={fg}>
        {text}
      </T>
    </View>
  )
}

export function Dot({ color = C.orange, size = 8 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size}>
      <Rect width={size} height={size} rx={size / 2} fill={color} />
    </Svg>
  )
}

/**
 * Full-screen "working on it" sheet, after the Parcel loading screens: the screen fades behind a
 * soft white veil, a crate bobs inside pulsing rings, and one line says what is happening.
 */
export function BusyOverlay({ text, sub }: { text: string | null; sub?: string }) {
  return (
    <Modal visible={!!text} transparent animationType="fade" statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: 'rgba(255,248,243,0.9)', alignItems: 'center', justifyContent: 'center', padding: 32 }}>
        <BusyArt />
        <T w="x" size={22} style={{ marginTop: 26, textAlign: 'center' }}>
          {text}
        </T>
        {sub ? (
          <T w="m" size={13} color={C.muted} style={{ marginTop: 6, textAlign: 'center', maxWidth: 260 }}>
            {sub}
          </T>
        ) : null}
      </View>
    </Modal>
  )
}

function Ring({ delay }: { delay: number }) {
  const v = useSharedValue(0)
  useEffect(() => {
    v.value = withDelay(delay, withRepeat(withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }), -1))
  }, [])
  const st = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - v.value), transform: [{ scale: 0.5 + v.value * 0.9 }] }))
  return <Animated.View style={[{ position: 'absolute', width: 200, height: 200, borderRadius: 100, borderWidth: 2, borderColor: C.orange }, st]} />
}

function BusyArt() {
  const bob = useSharedValue(0)
  useEffect(() => {
    bob.value = withRepeat(withSequence(withTiming(-10, { duration: 600, easing: Easing.inOut(Easing.quad) }), withTiming(0, { duration: 600, easing: Easing.inOut(Easing.quad) })), -1)
  }, [])
  const st = useAnimatedStyle(() => ({ transform: [{ translateY: bob.value }] }))
  return (
    <View style={{ width: 200, height: 200, alignItems: 'center', justifyContent: 'center' }}>
      <Ring delay={0} />
      <Ring delay={900} />
      <View style={{ width: 132, height: 132, borderRadius: 66, backgroundColor: C.orangeSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Animated.View style={st}>
          <CrateImg size={96} />
        </Animated.View>
      </View>
    </View>
  )
}

/** Slanted corner tag for list cards, after the TRANSIT / DELIVERED ribbons in the parcel list. */
export function Ribbon({ text, tone = 'orange' }: { text: string; tone?: 'orange' | 'dark' | 'grey' }) {
  const bg = tone === 'orange' ? C.orange : tone === 'dark' ? C.ink : C.faint
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 14, right: -34, width: 120, paddingVertical: 4, backgroundColor: bg, transform: [{ rotate: '45deg' }], alignItems: 'center' }}>
      <T w="x" size={9} color="#fff" style={{ letterSpacing: 1.4 }}>
        {text}
      </T>
    </View>
  )
}

/** One dot per finder slot, joined by a dotted line, like a delivery tracker. Falls back to a bar for big drops. */
export function SlotTrack({ slots, claimed }: { slots: number; claimed: number }) {
  if (slots > 10) return <Progress value={claimed / slots} />
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {Array.from({ length: slots }).map((_, i) => {
        const got = i < claimed
        const next = i === claimed
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', flex: i === slots - 1 ? 0 : 1 }}>
            <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: got ? C.orange : '#fff', borderWidth: 2, borderColor: got || next ? C.orange : C.faint, alignItems: 'center', justifyContent: 'center' }}>
              {got ? <Icon name="check" size={9} color="#fff" /> : null}
            </View>
            {i < slots - 1 && (
              <View style={{ flex: 1, height: 2, marginHorizontal: 3, borderTopWidth: 2, borderStyle: 'dashed', borderColor: got ? C.orange : C.faint }} />
            )}
          </View>
        )
      })}
    </View>
  )
}
