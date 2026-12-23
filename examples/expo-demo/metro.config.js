// Metro config for consuming the Kopees SDK straight from the monorepo.
//
// The repo root hoists its own react / react-native (for Studio and SDK typings), and those
// versions differ from this Expo SDK's. This app is deliberately NOT an npm workspace, and the
// resolver below:
//   1. maps @kopees/core, @kopees/react-native and the MCP package's templates to their built dist/, and
//   2. forces react, react-native and zod to this app's node_modules, so there is exactly one
//      copy of each (no "invalid hook call" or duplicate-RN errors).
//
// Rebuild the SDK after editing it: `npm run sdk:build`, or keep `npm run sdk:watch` running.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const repoRoot = path.resolve(projectRoot, '../..');
const coreDir = path.join(repoRoot, 'packages/core');
const rnSdkDir = path.join(repoRoot, 'packages/react-native');
const mcpDir = path.join(repoRoot, 'packages/mcp');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [path.join(coreDir, 'dist'), path.join(rnSdkDir, 'dist'), path.join(mcpDir, 'dist')];
config.resolver.nodeModulesPaths = [path.join(projectRoot, 'node_modules')];

const SDK_ENTRIES = {
  '@kopees/core': path.join(coreDir, 'dist/index.js'),
  '@kopees/react-native': path.join(rnSdkDir, 'dist/index.js'),
  '@kopees/mcp/templates': path.join(mcpDir, 'dist/templates.js'),
};

const PINNED = ['react', 'react-native', 'zod'];
// Any file inside the app, used as the origin so lookups start from the app's node_modules.
const appOrigin = path.join(projectRoot, 'index.ts');

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const sdkEntry = SDK_ENTRIES[moduleName];
  if (sdkEntry) {
    return { type: 'sourceFile', filePath: sdkEntry };
  }
  const isPinned = PINNED.some((p) => moduleName === p || moduleName.startsWith(`${p}/`));
  if (isPinned && !context.originModulePath.startsWith(projectRoot + path.sep)) {
    return context.resolveRequest({ ...context, originModulePath: appOrigin }, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
