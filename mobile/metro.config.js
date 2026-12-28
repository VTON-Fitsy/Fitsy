const path = require('path')
const { getDefaultConfig } = require('expo/metro-config')

const config = getDefaultConfig(__dirname)

// Giới hạn worker để tránh OOM khi bundle lớn
config.maxWorkers = 2

const projectRoot = path.resolve(__dirname, '..')

config.watchFolders = [
  path.resolve(projectRoot, 'src/features/outfits/recommendation'),
  path.resolve(projectRoot, 'src/types'),
  // Mã dùng chung với web (wardrobe, dot-matrix-loader…).
  path.resolve(projectRoot, 'src/shared'),
  path.resolve(projectRoot, 'server/garments/catalog'),
]

config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  '@recommendation': path.resolve(projectRoot, 'src/features/outfits/recommendation'),
}

// Mã dùng chung (gợi ý outfit, src/shared) import `src/i18n` của web, vốn đọc localStorage/window.
// Trên app, trỏ sang mobile/src/i18n.ts (cùng t, tServer, appLocale, appLanguage; ngôn ngữ lưu trên máy).
const webI18n = path.resolve(projectRoot, 'src/i18n')
const nativeI18n = path.resolve(__dirname, 'src/i18n.ts')
const defaultResolveRequest = config.resolver.resolveRequest
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName.startsWith('.') && path.resolve(path.dirname(context.originModulePath), moduleName) === webI18n) {
    return { type: 'sourceFile', filePath: nativeI18n }
  }
  return defaultResolveRequest
    ? defaultResolveRequest(context, moduleName, platform)
    : context.resolveRequest(context, moduleName, platform)
}

module.exports = config
