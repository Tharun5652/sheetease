CREATE TABLE `ai_eval_run` (
	`id` text PRIMARY KEY NOT NULL,
	`engine` text NOT NULL,
	`dataset` text NOT NULL,
	`n` integer NOT NULL,
	`intent_accuracy_x10` integer NOT NULL,
	`param_accuracy_x10` integer NOT NULL,
	`safety_refusal_x10` integer NOT NULL,
	`detail` text DEFAULT '{}' NOT NULL,
	`ran_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`ran_by` text
);
--> statement-breakpoint
CREATE TABLE `ai_example` (
	`id` text PRIMARY KEY NOT NULL,
	`text` text NOT NULL,
	`lang` text DEFAULT 'en' NOT NULL,
	`intent` text,
	`params` text DEFAULT '{}' NOT NULL,
	`split` text DEFAULT 'train' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`source` text DEFAULT 'admin' NOT NULL,
	`note` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`created_by` text
);
--> statement-breakpoint
CREATE INDEX `ai_example_status_idx` ON `ai_example` (`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `ai_example_text_idx` ON `ai_example` (`text`);--> statement-breakpoint
CREATE TABLE `ai_knowledge` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`category` text DEFAULT 'custom' NOT NULL,
	`body` text NOT NULL,
	`keywords` text,
	`status` text DEFAULT 'draft' NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_by` text
);
--> statement-breakpoint
CREATE INDEX `ai_knowledge_status_idx` ON `ai_knowledge` (`status`);--> statement-breakpoint
CREATE TABLE `ai_release` (
	`id` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`notes` text,
	`snapshot` text NOT NULL,
	`rollout` integer DEFAULT 100 NOT NULL,
	`status` text DEFAULT 'published' NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`created_by` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_release_version_idx` ON `ai_release` (`version`);