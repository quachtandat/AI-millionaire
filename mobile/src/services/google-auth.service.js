const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;

export async function getGoogleIdToken() {
  if (!webClientId) {
    const error = new Error('Google OAuth is not configured');
    error.code = 'GOOGLE_NOT_CONFIGURED';
    throw error;
  }
  // Google Sign-In includes native code and is not part of the Expo Go binary.
  // Load it only when requested so Expo Go can still run the rest of the app.
  let googleSignIn;
  try {
    googleSignIn = await import('@react-native-google-signin/google-signin');
  } catch {
    const error = new Error('Google Sign-In requires a custom native build');
    error.code = 'GOOGLE_NATIVE_MODULE_UNAVAILABLE';
    throw error;
  }
  const { GoogleSignin, isSuccessResponse } = googleSignIn;
  GoogleSignin.configure({
    webClientId,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || undefined,
  });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const response = await GoogleSignin.signIn();
  if (!isSuccessResponse(response)) return null;
  if (!response.data.idToken) {
    const error = new Error('Google did not return an ID token');
    error.code = 'GOOGLE_ID_TOKEN_MISSING';
    throw error;
  }
  return response.data.idToken;
}
