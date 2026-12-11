import { Pressable, Text, View } from 'react-native'

// Shown instead of a crash when a screen fails to draw. "Try again" re-renders it.
export function ErrorScreen({ error, retry }: { error: Error; retry: () => Promise<void> }) {
  console.error('[boundary]', error?.message)
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: '#FFF8F3',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 28,
        gap: 14,
      }}
    >
      <Text style={{ fontSize: 44 }}>📦</Text>
      <Text style={{ fontSize: 24, fontWeight: '800', color: '#0B0B0C', textAlign: 'center' }}>
        This screen tripped
      </Text>
      <Text style={{ fontSize: 15, color: '#5B5B66', textAlign: 'center', maxWidth: 300 }}>
        Drop is still open. Tap below to load it again.
      </Text>
      <Text style={{ fontSize: 12, color: '#9A9AA5', textAlign: 'center', maxWidth: 300 }} numberOfLines={3}>
        {error?.message}
      </Text>
      <Pressable
        onPress={() => retry().catch(() => {})}
        style={{
          marginTop: 8,
          backgroundColor: '#0B0B0C',
          paddingHorizontal: 28,
          paddingVertical: 16,
          borderRadius: 30,
        }}
      >
        <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>Try again</Text>
      </Pressable>
    </View>
  )
}
