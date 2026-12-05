CREATE TABLE `ai_usage` (
	`unit_id` text NOT NULL,
	`month` text NOT NULL,
	`kind` text NOT NULL,
	`calls` integer DEFAULT 0 NOT NULL,
	`fails` integer DEFAULT 0 NOT NULL,
	`tokens_in` integer DEFAULT 0 NOT NULL,
	`tokens_out` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`unit_id`, `month`, `kind`),
	FOREIGN KEY (`unit_id`) REFERENCES `units`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `units` ADD `trial` integer DEFAULT false NOT NULL;