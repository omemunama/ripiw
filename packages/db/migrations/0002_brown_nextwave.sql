ALTER TABLE `units` ADD `alias` text;--> statement-breakpoint
CREATE UNIQUE INDEX `units_alias_unique` ON `units` (`alias`);