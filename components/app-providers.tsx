import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PropsWithChildren } from 'react'
import { clusterApiUrl } from '@solana/web3.js'
import { MobileWalletProvider } from '@wallet-ui/react-native-web3js'
import { AppStateProvider, useApp } from '@/lib/state'
import { AppConfig } from '@/constants/app-config'

const identity = { name: AppConfig.name, uri: AppConfig.uri, icon: 'favicon.png' }
const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 10_000 } } })

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={queryClient}>
      <AppStateProvider>
        <SolanaNetworkProvider>{children}</SolanaNetworkProvider>
      </AppStateProvider>
    </QueryClientProvider>
  )
}

// Test mode runs on devnet, real drops on mainnet. The wallet session follows whichever is selected.
function SolanaNetworkProvider({ children }: PropsWithChildren) {
  const { net } = useApp()
  const chain = net === 'devnet' ? 'solana:devnet' : 'solana:mainnet'
  const endpoint = net === 'devnet' ? clusterApiUrl('devnet') : AppConfig.mainnetRpc
  return (
    <MobileWalletProvider key={chain} chain={chain} endpoint={endpoint} identity={identity}>
      {children}
    </MobileWalletProvider>
  )
}
