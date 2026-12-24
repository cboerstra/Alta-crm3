-- A base page has no lead: it has a name and its own address, and its homes are copied to clients' pages.
ALTER TABLE property_pages MODIFY COLUMN leadId INT NULL;
ALTER TABLE property_pages ADD COLUMN title VARCHAR(128) NULL;
ALTER TABLE property_pages ADD COLUMN slug VARCHAR(128) NULL UNIQUE;
