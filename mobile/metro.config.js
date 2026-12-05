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
]

config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  '@recommendation': path.resolve(projectRoot, 'src/features/outfits/recommendation'),
}

module.exports = config
