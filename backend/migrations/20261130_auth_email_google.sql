-- Upgrade existing installations for verified email, password reset OTP, and Google provider identities.
-- Back up the database first. Existing users remain unverified until they complete email OTP verification.
SET @has_email_verified_at = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'email_verified_at'
);
SET @add_email_verified_at = IF(@has_email_verified_at = 0,
  'ALTER TABLE users ADD COLUMN email_verified_at DATETIME NULL AFTER avatar_url',
  'SELECT "users.email_verified_at already exists"');
PREPARE add_email_verified_at_stmt FROM @add_email_verified_at;
EXECUTE add_email_verified_at_stmt;
DEALLOCATE PREPARE add_email_verified_at_stmt;

SET @password_nullable = (
  SELECT is_nullable FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'users' AND column_name = 'password_hash'
  LIMIT 1
);
SET @allow_google_only = IF(@password_nullable = 'NO',
  'ALTER TABLE users MODIFY COLUMN password_hash VARCHAR(255) NULL',
  'SELECT "users.password_hash already allows NULL"');
PREPARE allow_google_only_stmt FROM @allow_google_only;
EXECUTE allow_google_only_stmt;
DEALLOCATE PREPARE allow_google_only_stmt;

CREATE TABLE IF NOT EXISTS auth_providers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  provider VARCHAR(32) NOT NULL,
  provider_user_id VARCHAR(191) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_auth_provider_identity (provider, provider_user_id),
  UNIQUE KEY unique_user_auth_provider (user_id, provider),
  CONSTRAINT fk_auth_providers_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_otp_challenges (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  purpose ENUM('verify_email', 'password_reset') NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  failed_attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_sent_at DATETIME(3) NOT NULL,
  consumed_at DATETIME(3) NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  KEY idx_auth_otp_active (user_id, purpose, consumed_at, expires_at),
  CONSTRAINT fk_auth_otp_challenges_user FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
