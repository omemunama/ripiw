CREATE TABLE `ai_reports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`unit_id` text NOT NULL,
	`period` text NOT NULL,
	`period_start` text NOT NULL,
	`period_end` text NOT NULL,
	`feedback_count` integer NOT NULL,
	`content` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`unit_id`) REFERENCES `units`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ai_reports_unique` ON `ai_reports` (`unit_id`,`period`,`period_start`);--> statement-breakpoint
CREATE TABLE `feedback_history` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`feedback_id` text NOT NULL,
	`status` text NOT NULL,
	`note` text,
	`actor` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`feedback_id`) REFERENCES `feedback`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `feedback_history_fb_idx` ON `feedback_history` (`feedback_id`,`created_at`);--> statement-breakpoint
ALTER TABLE `feedback` ADD `src` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `contact_consent` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `feedback` ADD `kind` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `sentiment` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `priority` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `ai_summary` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `ai_action` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `ai_tags` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `analyzed_at` integer;--> statement-breakpoint
ALTER TABLE `feedback` ADD `handled_note` text;--> statement-breakpoint
ALTER TABLE `feedback` ADD `resolved_at` integer;--> statement-breakpoint
ALTER TABLE `units` ADD `tg_chat_id` text;--> statement-breakpoint
ALTER TABLE `units` ADD `notify_high` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `units` ADD `notify_all` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `units` ADD `notify_weekly` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `units` ADD `notify_monthly` integer DEFAULT true NOT NULL;