// Adds to app.json. Each GitHub build gets its own build number, so iOS sees an update and refreshes the app's icon.
module.exports = ({ config }) => ({
  ...config,
  ios: { ...config.ios, buildNumber: process.env.GITHUB_RUN_NUMBER || '1' },
  plugins: [...config.plugins, './plugins/withIconSizes', './plugins/withCatFonts'],
})
