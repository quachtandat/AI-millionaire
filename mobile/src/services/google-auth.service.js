import { GoogleSignin, isSuccessResponse } from '@react-native-google-signin/google-signin';

const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
let configured = false;

function configureGoogleSignIn() {
  if (configured || !webClientId) return;
  GoogleSignin.configure({
    webClientId,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || undefined,
  });
  configured = true;
}

configureGoogleSignIn();

export async function getGoogleIdToken() {
  if (!webClientId) {
    const error = new Error('Google OAuth is not configured');
    error.code = 'GOOGLE_NOT_CONFIGURED';
    throw error;
  }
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
