const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname)

// Cache transforms per project; the machine-wide Metro cache can serve stale transforms from other projects.
config.cacheStores = ({ FileStore }) => [
  new FileStore({ root: path.join(__dirname, 'node_modules', '.cache', 'metro') }),
]
// The API server lives in ./server with its own packages; keep it out of the app bundle.
config.resolver.blockList = [new RegExp(`${path.join(__dirname, 'server').replace(/[/\\]/g, '[/\\\\]')}[/\\\\].*`)]

module.exports = config
