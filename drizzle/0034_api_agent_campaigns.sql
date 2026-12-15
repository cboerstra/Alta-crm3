ALTER TABLE api_keys ADD COLUMN maxDailyBudget DECIMAL(10,2) NULL;
ALTER TABLE api_keys ADD COLUMN maxTotalDailyBudget DECIMAL(10,2) NULL;
ALTER TABLE ad_campaigns ADD COLUMN createdByApiKeyId INT NULL;
ALTER TABLE ad_campaigns ADD COLUMN startRequestedAt TIMESTAMP NULL;
ALTER TABLE ad_campaigns ADD COLUMN startRequestedByKeyId INT NULL;
CREATE TABLE IF NOT EXISTS api_key_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  apiKeyId INT NOT NULL,
  keyName VARCHAR(128) NOT NULL,
  action VARCHAR(64) NOT NULL,
  targetType VARCHAR(32) NULL,
  targetId INT NULL,
  detail TEXT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_api_key_events_key (apiKeyId, createdAt)
);
