const {
  withVarlockMetroConfig,
} = require("@varlock/expo-integration/metro-config");
const { getDefaultConfig } = require("expo/metro-config");
const { withUniwindConfig } = require("uniwind/metro");
const {
  wrapWithReanimatedMetroConfig,
} = require("react-native-reanimated/metro-config");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);
// Alchemy writes runtime state here; block it to avoid Metro refresh loops.
const blockList = config.resolver.blockList ?? [];
const blockListPatterns = Array.isArray(blockList) ? blockList : [blockList];

config.resolver.blockList = [
  ...blockListPatterns,
  /[/\\]packages[/\\]infra[/\\]\.alchemy(?:[/\\]|$)/,
];

const uniwindConfig = withUniwindConfig(wrapWithReanimatedMetroConfig(config), {
  cssEntryFile: "./global.css",
  dtsFile: "./uniwind-types.d.ts",
  // Palettes beyond Forest (light, dark); see global.css and lib/appearance.
  extraThemes: [
    "fjord-light",
    "fjord-dark",
    "heather-light",
    "heather-dark",
    "graphite-light",
    "graphite-dark",
  ],
});

// Uniwind swaps `react-native` for its own module, which doesn't re-export
// AssetRegistry (new in React Native 0.88), so expo-asset, and every font
// with it, fails to load. Let expo-asset reach React Native directly.
const uniwindResolve = uniwindConfig.resolver.resolveRequest;
const EXPO_ASSET = /[/\\]node_modules[/\\]expo-asset[/\\]/;
uniwindConfig.resolver.resolveRequest = (context, moduleName, platform) =>
  moduleName === "react-native" && EXPO_ASSET.test(context.originModulePath)
    ? context.resolveRequest(context, moduleName, platform)
    : uniwindResolve(context, moduleName, platform);

module.exports = withVarlockMetroConfig(uniwindConfig);
