# Backend setup

## Authentication, Redis and email delivery

1. Create `backend/.env` from `.env.example`. Set the MySQL values, `JWT_SECRET`, SMTP account, and Google OAuth web client ID. Set `GOOGLE_CLIENT_IDS` to the comma-separated client IDs whose ID tokens the API should accept.
2. Generate a random secret for OTP hashing:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   Put the generated value in `OTP_HASH_SECRET` (at least 32 bytes).
3. Apply `migrations/20261130_auth_email_google.sql` and `migrations/20261130_query_indexes.sql` to an existing database. For a new database, use `migrations/db.sql` and skip migrations already represented by the schema.
4. Configure Redis/Valkey with `REDIS_URL` or the `REDIS_HOST` family for authentication rate limits.
5. Start the API with `npm start`. OTP messages are sent directly through SMTP by the API; no email worker is required.

Email delivery happens during the registration or resend request, so the API response waits for SMTP. If SMTP fails, verification registration returns an error and the user can request another code after the cooldown. Auth routes use Redis-backed rate limits and return 503 if Redis is unavailable.

For Google on mobile, provide the Expo `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. For iOS, also set the iOS client ID, URL scheme and matching app bundle ID; add Android package/SHA-1 fingerprints in Google Cloud. Native Google Sign-In requires a development build and does not run in Expo Go.
