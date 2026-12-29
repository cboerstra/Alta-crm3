-- Home Filter Search landing pages: visitors filter the homes on a base page.
ALTER TABLE landing_pages MODIFY COLUMN purpose ENUM('webinar','advertising','home_search') NOT NULL DEFAULT 'advertising';
ALTER TABLE landing_pages ADD COLUMN basePageId INT NULL;
