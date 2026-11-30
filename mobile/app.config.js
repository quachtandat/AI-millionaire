const base = require('./app.json').expo;

module.exports = {
  expo: {
    ...base,
    android: { ...base.android, package: process.env.EXPO_ANDROID_PACKAGE || 'com.aimillionaire.mobile' },
    ios: { ...base.ios, bundleIdentifier: process.env.EXPO_IOS_BUNDLE_IDENTIFIER || 'com.aimillionaire.mobile' },
    plugins: [
      ...base.plugins,
      ...(process.env.GOOGLE_IOS_URL_SCHEME
        ? [['@react-native-google-signin/google-signin', { iosUrlScheme: process.env.GOOGLE_IOS_URL_SCHEME }]]
        : []),
    ],
  },
};
