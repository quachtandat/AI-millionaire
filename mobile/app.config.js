module.exports = ({ config }) => ({
  ...config,
  android: { ...config.android, package: process.env.EXPO_ANDROID_PACKAGE || 'com.quachtandat.aimillionaire' },
  ios: { ...config.ios, bundleIdentifier: process.env.EXPO_IOS_BUNDLE_IDENTIFIER || 'com.aimillionaire.mobile' },
  plugins: [
    ...config.plugins,
    require('./plugins/withCleartextTraffic'),
    ...(process.env.GOOGLE_IOS_URL_SCHEME
      ? [['@react-native-google-signin/google-signin', { iosUrlScheme: process.env.GOOGLE_IOS_URL_SCHEME }]]
      : []),
  ],
});
