import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AppInput from '../../components/AppInput';
import { authService } from '../../services/auth.service';
import { getApiError } from '../../services/api';

export default function EmailOtpScreen({ route, navigation }) {
  const initialEmail = route.params?.email || '';
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [mode, setMode] = useState(route.params?.mode === 'reset' ? 'reset-request' : 'verify');

  const run = async (action, successMessage) => {
    setLoading(true); setError(''); setNotice('');
    try { await action(); setNotice(successMessage); }
    catch (e) { setError(getApiError(e)); }
    finally { setLoading(false); }
  };

  const verify = () => run(async () => {
    await authService.verifyEmail(email.trim(), code.trim());
    navigation.replace('Login', { verifiedEmail: email.trim() });
  }, 'Email đã được xác minh. Bạn có thể đăng nhập.');

  const requestReset = () => run(async () => {
    await authService.requestPasswordReset(email.trim());
    setMode('reset');
  }, 'Nếu email thuộc tài khoản đã xác minh, mã đặt lại mật khẩu sẽ được gửi đến hộp thư.');

  const reset = () => run(async () => {
    await authService.resetPassword(email.trim(), code.trim(), password);
    setMode('reset-request'); setCode(''); setPassword('');
  }, 'Đặt lại mật khẩu thành công. Bạn có thể đăng nhập bằng mật khẩu mới.');

  const isReset = mode.startsWith('reset');
  const title = mode === 'verify' ? 'Xác minh email' : mode === 'reset-request' ? 'Quên mật khẩu' : 'Đặt lại mật khẩu';
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable onPress={() => navigation.navigate('Login')} style={styles.back}><Text style={styles.link}>‹  Đăng nhập</Text></Pressable>
        <Text style={styles.kicker}>AI MILLIONAIRE</Text><Text style={styles.title}>{title}</Text>
        <Text style={styles.subtitle}>{mode === 'verify' ? 'Nhập email và mã 6 chữ số đã gửi tới hộp thư của bạn.' : 'Nhập email đã đăng ký để nhận mã xác thực qua hộp thư.'}</Text>
        <View style={styles.form}>
          <AppInput label="Email" accessibilityLabel="Email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} placeholder="ban@email.com" style={styles.input} editable={!loading} />
          {mode === 'reset-request' ? null : <AppInput label="Mã OTP 6 số" accessibilityLabel="Mã OTP 6 số" keyboardType="number-pad" maxLength={6} value={code} onChangeText={setCode} placeholder="000000" style={styles.input} editable={!loading} />}
          {mode === 'reset' ? <AppInput label="Mật khẩu mới" accessibilityLabel="Mật khẩu mới" secureTextEntry value={password} onChangeText={setPassword} placeholder="Ít nhất 8 ký tự" style={styles.input} editable={!loading} /> : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
          <Pressable accessibilityRole="button" disabled={loading || !email.trim()} onPress={mode === 'verify' ? verify : mode === 'reset-request' ? requestReset : reset} style={[styles.button, (loading || !email.trim()) && styles.disabled]}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{mode === 'verify' ? 'XÁC MINH EMAIL' : mode === 'reset-request' ? 'GỬI MÃ OTP' : 'ĐẶT LẠI MẬT KHẨU'}</Text>}
          </Pressable>
          {mode === 'verify' ? <Pressable disabled={loading || !email.trim()} onPress={() => run(() => authService.resendVerification(email.trim()), 'Nếu tài khoản cần xác minh, mã mới sẽ được gửi đến email.')} style={styles.secondary}><Text style={styles.link}>Gửi lại mã xác minh</Text></Pressable> : null}
          {mode === 'reset' ? <Pressable disabled={loading} onPress={() => { setMode('reset-request'); setCode(''); setNotice(''); }} style={styles.secondary}><Text style={styles.link}>Yêu cầu mã mới</Text></Pressable> : null}
          {isReset && mode !== 'reset-request' && password.length > 0 && password.length < 8 ? <Text style={styles.hint}>Mật khẩu cần ít nhất 8 ký tự.</Text> : null}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F5F7F4' }, container: { flex: 1, justifyContent: 'center', padding: 24 },
  back: { minHeight: 44, justifyContent: 'center', marginBottom: 20 }, kicker: { color: '#176B5B', fontSize: 12, fontWeight: '700', letterSpacing: 1.3 },
  title: { color: '#14251F', fontSize: 30, fontWeight: '700', marginTop: 8 }, subtitle: { color: '#66736D', fontSize: 16, lineHeight: 23, marginTop: 8, marginBottom: 24 },
  form: { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 24, elevation: 3 }, input: { minHeight: 52, borderWidth: 1, borderColor: '#DCE4DE', borderRadius: 14, paddingHorizontal: 16, color: '#14251F', fontSize: 16 },
  link: { color: '#176B5B', fontWeight: '700', fontSize: 14 }, error: { color: '#B63838', fontSize: 12, marginTop: 12 }, notice: { color: '#176B5B', fontSize: 12, marginTop: 12 }, hint: { color: '#66736D', fontSize: 12, marginTop: 10 },
  button: { minHeight: 52, borderRadius: 16, backgroundColor: '#176B5B', alignItems: 'center', justifyContent: 'center', marginTop: 24 }, disabled: { opacity: 0.55 }, buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', letterSpacing: 0.5 }, secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
});
