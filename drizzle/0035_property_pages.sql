ALTER TABLE leads ADD COLUMN leadType ENUM('real_estate','mortgage') NULL;
UPDATE leads l LEFT JOIN landing_pages p ON p.id = l.landingPageId SET l.leadType = CASE
  WHEN l.source = 'tour_request' THEN 'real_estate'
  WHEN p.pageType IN ('re_agent','prospective_re_client') THEN 'real_estate'
  WHEN p.pageType IN ('past_mortgage','prospective_mortgage') THEN 'mortgage'
  WHEN l.campaign LIKE 'altamortgagegroup.net%' THEN 'mortgage'
  ELSE NULL END, l.updatedAt = l.updatedAt
WHERE l.leadType IS NULL;
CREATE TABLE IF NOT EXISTS property_pages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  leadId INT NOT NULL UNIQUE,
  token VARCHAR(64) NOT NULL UNIQUE,
  isActive BOOLEAN NOT NULL DEFAULT TRUE,
  welcomeMessage TEXT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS property_homes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pageId INT NOT NULL,
  sortOrder INT NOT NULL DEFAULT 0,
  isHidden BOOLEAN NOT NULL DEFAULT FALSE,
  kind ENUM('home','land') NOT NULL DEFAULT 'home',
  status ENUM('active','under_contract','sold','off_market') NOT NULL DEFAULT 'active',
  mlsNumber VARCHAR(16) NULL,
  address VARCHAR(255) NOT NULL,
  price INT NULL,
  beds INT NULL,
  baths DOUBLE NULL,
  sqft INT NULL,
  acres DOUBLE NULL,
  details TEXT NULL,
  listingBroker VARCHAR(128) NULL,
  listingUrl VARCHAR(1024) NULL,
  photoUrl VARCHAR(512) NULL,
  useStreetView BOOLEAN NOT NULL DEFAULT TRUE,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_property_homes_page (pageId, sortOrder)
);
CREATE TABLE IF NOT EXISTS property_comments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  pageId INT NOT NULL,
  homeId INT NOT NULL,
  author ENUM('client','staff') NOT NULL,
  authorName VARCHAR(128) NOT NULL,
  body TEXT NOT NULL,
  createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_property_comments_page (pageId, createdAt)
);
CREATE TABLE IF NOT EXISTS maps_settings (
  id INT PRIMARY KEY,
  streetViewKey VARCHAR(128) NOT NULL
);
