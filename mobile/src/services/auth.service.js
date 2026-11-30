import { api } from './api';

export const authService = {
  async register(credentials) {
    const response = await api.post('/auth/register', credentials);
    return response.data.data;
  },
  async login(credentials) {
    const response = await api.post('/auth/login', credentials);
    return response.data.data;
  },
  async getCurrentUser() {
    const response = await api.get('/auth/me');
    return response.data.data;
  },
  async verifyEmail(email, code) {
    const response = await api.post('/auth/verify-email', { email, code });
    return response.data.data;
  },
  async resendVerification(email) {
    const response = await api.post('/auth/resend-verification', { email });
    return response.data;
  },
  async requestPasswordReset(email) {
    const response = await api.post('/auth/password/forgot', { email });
    return response.data;
  },
  async resetPassword(email, code, newPassword) {
    const response = await api.post('/auth/password/reset', { email, code, newPassword });
    return response.data;
  },
  async loginWithGoogle(idToken) {
    const response = await api.post('/auth/google', { idToken });
    return response.data.data;
  },
  async linkGoogle(idToken) {
    const response = await api.post('/auth/google/link', { idToken });
    return response.data.data;
  },
  async getLinkedProviders() {
    const response = await api.get('/auth/providers');
    return response.data.data;
  },
};
