CREATE TABLE `ai_source` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`origin` text NOT NULL,
	`detail` text,
	`licence` text,
	`bytes` integer DEFAULT 0 NOT NULL,
	`chunks` integer DEFAULT 0 NOT NULL,
	`flagged` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'review' NOT NULL,
	`knowledge_version` integer,
	`imported_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`imported_by` text
);
--> statement-breakpoint
CREATE INDEX `ai_source_kind_idx` ON `ai_source` (`kind`);--> statement-breakpoint
ALTER TABLE `ai_knowledge` ADD `source_id` text;--> statement-breakpoint
ALTER TABLE `ai_knowledge` ADD `folder` text;--> statement-breakpoint
ALTER TABLE `ai_knowledge` ADD `tags` text;--> statement-breakpoint
ALTER TABLE `ai_knowledge` ADD `flags` text;--> statement-breakpoint
CREATE INDEX `ai_knowledge_source_idx` ON `ai_knowledge` (`source_id`);