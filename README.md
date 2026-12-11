# Drop

**Hide real money in real places.**

Drop is a native Android app for the Solana Seeker. You stand somewhere, put real tokens in a drop (SOL, USDC, SKR or any Solana token that passes Coingecko's safety check), and leave a short clue. Anyone who walks to that exact spot can claim a share, straight to their wallet. Nothing to install on a computer, no gas for the person who finds it.

Built for Long Tail, the Coingecko API × Superteam hackathon on Solana, Seeker Mobile Apps track (Dec 1 to 15, 2026).

**Who it's for:** anyone who wants to get people off the couch with real money. Creators running a scavenger hunt, a shop handing out a reward to people who come in, friends hiding a birthday gift in a park, a community welcoming new Seeker owners in their city.

**The problem it solves:** sending crypto is easy, but it never brings anyone anywhere. Airdrops get farmed by bots from a desk. Drop ties a payout to a place, so the only way to claim is to show up, and a drop can be locked to real Seeker phones so one person can't claim it fifty times.

## Try it

Drop has two modes, switched in the **Me** tab:

- **Real money** (default): Solana mainnet. A drop can be as small as about $1.
- **Test mode**: Solana devnet. The app gives you free test SOL, and you can claim your own drop, so one phone is enough to try the whole flow.

1. Download the APK: [drop.apk (latest release)](https://github.com/k58v2hbzkk-del/drop/releases/latest/download/drop.apk). It installs on any Android 10+ phone, Seeker included. Allow "install unknown apps" when Android asks.
2. Open Drop and connect a wallet (Seed Vault on Seeker, or Phantom / Solflare on any Android phone). You need a little SOL: the amount you drop plus a small fee that lets every finder claim for free (about 0.001 SOL for a SOL drop, about 0.007 SOL for a USDC or SKR drop with 3 finders).
3. **Make** tab: pick SOL, USDC or SKR, or search any Solana token (Coingecko decides if it's safe to drop), tap the smallest amount (about $1 in your currency), choose how many people can claim, write a clue, and **Make a drop**, either right where you're standing or at any spot in the world you pick on the map.
4. **Home** tab: live drops show nearest first. Open one, walk within 40 m, and **Claim**. The phone taps faster the closer you get. On mainnet you can't claim your own drop, so ask a friend with a second phone or wallet. In test mode you can claim it yourself.

## How it works

- **Make a drop:** the app uses your GPS (fake-location apps are refused) or a spot you pick on the map anywhere in the world, the server builds one transaction that moves your tokens into a fresh wallet for that drop and writes the drop's details (place, amount, number of claims, clue) into an on-chain memo. You sign and send it with Mobile Wallet Adapter.
- **Find a drop:** the home screen shows a turning globe with every drop on it and lists live drops nearest first, valued in your own currency. Tap the globe for a full-screen world map that flies to you and pins each drop at its exact spot. The hunt screen switches between a compass radar with hot/cold haptics and a map that draws your walk to the drop.
- **The map** is a real worldwide street map: OpenStreetMap data served by [OpenFreeMap](https://openfreemap.org) and drawn with [MapLibre](https://maplibre.org) in globe view. It needs no API key. Tap to zoom from country to state to local government to street, or search any place (search and "where is this?" use OpenStreetMap's Photon and Nominatim services).
- **Claim:** when you're inside the radius, your wallet signs a short message with the drop id, your position and the time. The server checks the signature, the distance and (if the drop asks for it) your Seeker Genesis Token, then pays you from the drop wallet. The drop wallet pays the fee, so the finder needs no SOL. The last claimer gets the leftover rent back too.
- **Everything is on chain:** drops and claims are read back from Solana memos, so the server keeps no database. Each claim links to Solscan.

## How Coingecko API is used

Coingecko data decides **what can be dropped at all**, and what every drop is worth while people walk to it. All calls happen on the server, so the API key never ships in the APK.

**The long tail:** Drop isn't limited to a few tokens. Search any Solana token by name, symbol or address (or pick from what's trending on Solana right now), and Coingecko's onchain data checks it, token by token, before anyone can fund a drop with it:

- **Real liquidity:** at least $50K in Solana pools
- **No new supply:** nobody can mint more
- **Can't be frozen:** nobody can freeze the finder's tokens
- **Trust score:** GeckoTerminal score of 40/100 or more
- **Plain transfers** (read from the mint on Solana): no transfer fee, hook or permanent delegate that could break a claim

A token that passes can be dropped; one that fails shows exactly which check it failed and the server refuses to build the drop. The price at the moment a drop is hidden is written into its on-chain memo, so every drop card shows its live value and how much it has moved **since it was hidden**: the prize changes while people walk to it.

| What | Endpoint | Where you see it |
|---|---|---|
| SOL and USDC price with 24h change | `/simple/price` | Metal cards on the Make tab, drop values on Home |
| SKR (and any SPL token) price | `/onchain/simple/networks/solana/token_price/{mint}` | SKR card, drop values |
| Show money in your own currency | `/exchange_rates` | Every price in the app, in your phone region's currency (change it on the Me tab) |
| Search any Solana token, or what's trending on Solana | `/onchain/search/pools`, `/onchain/networks/solana/trending_pools` | "Or any Solana token" search on the Make tab |
| Price when hidden vs now | price stored in the drop's memo, compared with the live price | "+4.2% since hidden" on every drop card and hunt screen |
| Token safety gate before anyone can fund a drop | `/onchain/networks/solana/tokens/{mint}` (liquidity) and `/onchain/networks/solana/tokens/{mint}/info` (mint and freeze authority, GeckoTerminal trust score) | "Safe to drop" / "Blocked" badge on the Make tab. The server refuses to build a drop for a token that fails. |

"Data by Coingecko API" is shown on every screen that shows prices.

## How Solana is used

- **Mobile Wallet Adapter** (`@wallet-ui/react-native-web3js`) to connect, sign and send the funding transaction, and to sign the claim message. Works with Seed Vault on Seeker.
- **Seeker Genesis Token check:** a drop can be set to "one claim per Seeker". The server looks up the claimer's SGT (Token-2022 group member of `GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te`) and allows one claim per SGT, so the drop can't be farmed by many wallets.
- **SKR**, Seeker's own token, can be dropped alongside SOL and USDC, and so can any other Solana token that passes the safety check (SPL Token or Token-2022).
- **SPL Token and Token-2022 transfers**, associated token accounts created for the finder, and the drop wallet closed on the last claim.
- **SPL Memo** holds each drop's and claim's data on chain.
- Real money mode runs on mainnet with real SOL, USDC and SKR. Test mode runs the same code on devnet.

## Run it yourself

### The API (`server/`)

```bash
cd server
cp .env.example .env   # add your Coingecko key and a random DROP_SECRET
npm ci --include=dev
npm run build
npm start              # http://localhost:3000/api/health
```

One-click deploy on Render: `render.yaml` sets up the `drop-api` web service (free plan). Add `COINGECKO_API_KEY` in the Render dashboard; `DROP_SECRET` is generated for you.

### The app

The app only needs the API's URL, set in `app.json` (`expo.extra.apiUrl`) or with `EXPO_PUBLIC_API_URL`. No keys live in the app.

```bash
npm ci
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```

Or let GitHub build it: `.github/workflows/apk.yml` builds the APK on every push to `main` and attaches it to a release.

## Screenshots

See `docs/screenshots/`.

## Built during the hackathon

Everything in this repo was built from Dec 11, 2026, during the Long Tail build window.

Data by Coingecko API.
