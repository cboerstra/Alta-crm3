-- Homes leads heart on a results page, and each lead's private link back to it.
CREATE TABLE IF NOT EXISTS lead_favorites (
  id INT AUTO_INCREMENT PRIMARY KEY,
  leadId INT NOT NULL,
  mls VARCHAR(16) NOT NULL,
  address VARCHAR(255) NOT NULL,
  price INT NULL,
  broker VARCHAR(128) NULL,
  favoritedAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  removedAt TIMESTAMP NULL DEFAULT NULL,
  UNIQUE KEY uq_lead_favorites_home (leadId, mls)
);
CREATE TABLE IF NOT EXISTS lead_favorite_links (
  leadId INT PRIMARY KEY,
  code VARCHAR(32) NOT NULL,
  resultsUrl VARCHAR(512) NULL,
  changedAt TIMESTAMP NULL DEFAULT NULL,
  emailDueAt TIMESTAMP NULL DEFAULT NULL,
  emailedAt TIMESTAMP NULL DEFAULT NULL,
  emailsOffAt TIMESTAMP NULL DEFAULT NULL
);
