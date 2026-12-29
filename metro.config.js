// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The Tauri desktop shell (Rust sources and its large build output) and the sync server
// (a Cloudflare Worker with its own dependencies) are not app code.
config.resolver.blockList = [...[].concat(config.resolver.blockList ?? []), /[\\/]src-tauri[\\/].*/, /[\\/]sync-server[\\/].*/];

module.exports = config;
