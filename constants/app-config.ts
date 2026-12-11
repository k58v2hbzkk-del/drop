import { clusterApiUrl } from '@solana/web3.js'
import { SolanaCluster } from '@wallet-ui/react-native-web3js'

export class AppConfig {
  static name = 'Drop'
  static uri = 'https://github.com/k58v2hbzkk-del/drop'
  static mainnetRpc = (process.env.EXPO_PUBLIC_MAINNET_RPC as string | undefined) ?? 'https://api.mainnet-beta.solana.com'
  static networks: SolanaCluster[] = [
    { id: 'solana:devnet', label: 'Test mode (devnet)', url: clusterApiUrl('devnet') },
    { id: 'solana:mainnet', label: 'Real drops (mainnet)', url: AppConfig.mainnetRpc },
  ]
}
