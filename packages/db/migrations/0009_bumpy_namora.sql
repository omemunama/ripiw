CREATE TABLE `pin_failures` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`unit_id` text NOT NULL,
	`ip_hash` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`unit_id`) REFERENCES `units`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `pin_failures_unit_idx` ON `pin_failures` (`unit_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `pin_failures_ip_idx` ON `pin_failures` (`unit_id`,`ip_hash`,`created_at`);--> statement-breakpoint
ALTER TABLE `units` ADD `pin_alert_at` integer;