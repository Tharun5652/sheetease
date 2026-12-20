CREATE TABLE `beta_note` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`body` text,
	`version` text,
	`status` text,
	`published` integer DEFAULT true NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `beta_note_kind_idx` ON `beta_note` (`kind`,`created_at`);--> statement-breakpoint
ALTER TABLE `feedback` ADD `title` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `steps` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `expected` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `actual` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `severity` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `rating` integer;--> statement-breakpoint
ALTER TABLE `feedback` ADD `device` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `screenshot` text;--> statement-breakpoint
UPDATE `feedback` SET `status` = 'investigating' WHERE `status` = 'triaged';--> statement-breakpoint
UPDATE `feedback` SET `status` = 'fixed' WHERE `status` = 'resolved';
