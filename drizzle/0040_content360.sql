-- The Content 360 connection (one row, token encrypted) and what each campaign has sent there.
CREATE TABLE IF NOT EXISTS content360_settings (
  id INT PRIMARY KEY,
  workspaceId VARCHAR(64) NOT NULL,
  accessToken TEXT NOT NULL,
  updatedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS content360_posts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  adCampaignId INT NOT NULL,
  format VARCHAR(16) NOT NULL,
  status VARCHAR(32) NOT NULL,
  postUuid VARCHAR(64) NULL,
  createdBy INT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_content360_posts_campaign (adCampaignId)
);
