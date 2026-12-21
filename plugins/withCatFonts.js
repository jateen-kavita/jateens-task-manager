const fs = require('node:fs')
const path = require('node:path')
const { withFinalizedMod } = require('expo/config-plugins')
const plist = require('@expo/plist').default

/**
 * Registers the running-cat fonts (scripts/make-cat-fonts.py) with the widget extension. The files travel
 * with the other Live Activity images, in the extension's ExpoWidgets.bundle.
 */
module.exports = (config) => withFinalizedMod(config, ['ios', (mod) => {
  const { projectRoot, platformProjectRoot } = mod.modRequest
  const file = path.join(platformProjectRoot, 'ExpoWidgetsTarget/Info.plist')
  const info = plist.parse(fs.readFileSync(file, 'utf8'))
  info.UIAppFonts = fs.readdirSync(path.join(projectRoot, 'assets/widget')).filter((name) => name.endsWith('.ttf')).sort()
    .map((name) => 'ExpoWidgets.bundle/' + name)
  fs.writeFileSync(file, plist.build(info))
  return mod
}])
