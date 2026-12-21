// Learn more https://docs.expo.dev/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// @anthropic-ai/sdk 的 ESM 版本（.mjs）内部有循环引用，在手机端（Hermes）
// 会变成 "Cannot read property 'BetaToolRunner' of undefined"。
// 对这个包强制走 CommonJS 版本（index.js），CJS 的导出是延迟取值，不受循环引用影响。
const defaultResolve = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const fromSdk = context.originModulePath.includes(`${'@anthropic-ai'}`);
  if (moduleName.startsWith('@anthropic-ai/sdk') || fromSdk) {
    const cjsContext = {
      ...context,
      unstable_conditionNames: ['require', 'react-native', 'browser'],
    };
    return (defaultResolve ?? context.resolveRequest)(cjsContext, moduleName, platform);
  }
  return (defaultResolve ?? context.resolveRequest)(context, moduleName, platform);
};

// 网页预览用的 expo-sqlite 需要 wasm 和跨源隔离响应头，手机端用不到
config.resolver.assetExts.push('wasm');
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  middleware(req, res, next);
};

module.exports = config;
