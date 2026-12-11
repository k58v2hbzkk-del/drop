import { Tabs } from 'expo-router'
import type { BottomTabBarProps } from 'expo-router/build/layouts/Tabs'
import { Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { Icon, T } from '@/components/ui'
import { C } from '@/constants/theme'
export { ErrorScreen as ErrorBoundary } from '@/components/error-screen'

// Floating black pill tab bar, with the orange "make a drop" button in the middle.
function PillBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets()
  const items: { name: string; icon: 'radar' | 'plus' | 'user'; label: string }[] = [
    { name: 'home', icon: 'radar', label: 'Hunt' },
    { name: 'make', icon: 'plus', label: 'Drop' },
    { name: 'me', icon: 'user', label: 'Me' },
  ]
  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 14, alignItems: 'center' }}
    >
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: C.ink,
          borderRadius: 40,
          padding: 8,
          gap: 6,
          shadowColor: '#000',
          shadowOpacity: 0.25,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 10 },
          elevation: 12,
        }}
      >
        {items.map((it) => {
          const index = state.routes.findIndex((r) => r.name === it.name)
          const route = state.routes[index]
          const focused = state.index === index
          const center = it.name === 'make'
          return (
            <Pressable
              key={it.name}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {})
                // This version of the tab navigator hands the bar navigateToTab, not a navigation object.
                if (route && !focused) navigateToTab(route.key)
              }}
              style={{
                height: 52,
                minWidth: center ? 52 : 92,
                paddingHorizontal: center ? 0 : 16,
                borderRadius: 26,
                backgroundColor: center ? C.orange : focused ? '#2A2A2D' : 'transparent',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
              }}
            >
              <Icon name={it.icon} color={center ? '#fff' : focused ? '#fff' : '#8B8B92'} size={center ? 24 : 20} />
              {!center && (
                <T w="s" size={13} color={focused ? '#fff' : '#8B8B92'}>
                  {it.label}
                </T>
              )}
            </Pressable>
          )
        })}
      </View>
    </View>
  )
}

export default function TabsLayout() {
  return (
    <Tabs
      tabBar={(p) => <PillBar {...p} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: '#fff' } }}
    >
      <Tabs.Screen name="home" />
      <Tabs.Screen name="make" />
      <Tabs.Screen name="me" />
    </Tabs>
  )
}
