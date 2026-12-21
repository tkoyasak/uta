CREATE TABLE `entry_versions` (
	`id` integer PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`body` text NOT NULL,
	`saved_at` text NOT NULL,
	`source` text NOT NULL CHECK (`source` IN ('server', 'device'))
) STRICT;
CREATE INDEX `entry_versions_date_id` ON `entry_versions` (`date`, `id`);
