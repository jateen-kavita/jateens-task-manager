const fs = require('node:fs')
const path = require('node:path')
const { IOSConfig, withFinalizedMod } = require('expo/config-plugins')
const { generateImageAsync } = require('@expo/image-utils')

/** iPhone icon sizes in points: 20 is notifications, 29 Settings, 40 Spotlight, 60 the Home Screen. */
const sizes = [20, 29, 40, 60].flatMap((points) => [2, 3].map((scale) => ({ points, scale })))

/**
 * Expo writes one 1024 px icon and leaves iOS to derive the rest. Notifications showed a blank white
 * icon that way, so ship the logo at every iPhone size. Runs last, after Expo has written its icon set.
 */
module.exports = (config) => withFinalizedMod(config, ['ios', async (mod) => {
  const { projectRoot, platformProjectRoot } = mod.modRequest
  const set = path.join(platformProjectRoot, IOSConfig.XcodeUtils.getProjectName(projectRoot), 'Images.xcassets/AppIcon.appiconset')
  const image = async (pixels) => {
    const name = 'icon-' + pixels + '.png'
    const { source } = await generateImageAsync({ projectRoot, cacheType: 'daymark-icon' },
      { src: mod.icon, name, width: pixels, height: pixels, resizeMode: 'cover', removeTransparency: true, backgroundColor: '#ffffff' })
    fs.writeFileSync(path.join(set, name), source)
    return name
  }
  const images = []
  for (const { points, scale } of sizes) {
    images.push({ filename: await image(points * scale), idiom: 'iphone', scale: scale + 'x', size: points + 'x' + points })
  }
  images.push({ filename: await image(1024), idiom: 'ios-marketing', scale: '1x', size: '1024x1024' })
  for (const file of fs.readdirSync(set)) if (file.startsWith('App-Icon-')) fs.unlinkSync(path.join(set, file))
  fs.writeFileSync(path.join(set, 'Contents.json'), JSON.stringify({ images, info: { version: 1, author: 'expo' } }, null, 2))
  return mod
}])
