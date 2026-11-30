# Backend setup

## Authentication, Redis and email queue

1. Create `backend/.env` from `.env.example`. Set the MySQL values, `JWT_SECRET`, SMTP account, and Google OAuth web client ID. Set `GOOGLE_CLIENT_IDS` to the comma-separated client IDs whose ID tokens the API should accept.
2. Generate independent random secrets for OTP hashing and queue encryption:

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

   Put one generated value in `OTP_HASH_SECRET` (it may be a 32-byte random string) and a second value in `OTP_QUEUE_ENCRYPTION_KEY` (64 hex characters).
3. Apply `migrations/20261130_auth_email_google.sql` and `migrations/20261130_query_indexes.sql` to an existing database. For a new database, use `migrations/db.sql` and skip migrations already represented by the schema.
4. Start a Redis/Valkey instance and configure `REDIS_URL` or the `REDIS_HOST` family. Use `maxmemory-policy noeviction` for BullMQ.
5. Start the API and email worker in separate terminals with `npm start` and `npm run worker`.

OTP payloads in BullMQ are encrypted with AES-256-GCM. The worker checks the related MySQL challenge before sending so an expired, consumed, or superseded OTP is discarded. Email delivery uses retries and is at-least-once; an SMTP timeout after provider acceptance can still result in a duplicate email containing the same OTP.

Auth routes use Redis-backed rate limits and return 503 if Redis is unavailable. Email sending is queue-only; the API does not send SMTP inline when Redis is down.

For Google on mobile, provide the Expo `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. For iOS, also set the iOS client ID, URL scheme and matching app bundle ID; add Android package/SHA-1 fingerprints in Google Cloud. Native Google Sign-In requires a development build and does not run in Expo Go.
