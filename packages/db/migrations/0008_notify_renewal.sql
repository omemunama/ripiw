ALTER TABLE `units` RENAME COLUMN `notify_high` TO `notify_severe`;--> statement-breakpoint
ALTER TABLE `units` RENAME COLUMN `notify_weekly` TO `notify_daily`;--> statement-breakpoint
ALTER TABLE `units` ADD `pin_changed_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `units` ADD `renewal_stage` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
-- Hanya masukan yang diterima saat Pro yang masuk laporan harian: masukan kartu yang kini Free dianggap di luar laporan (0).
UPDATE `feedback` SET `report_id` = 0 WHERE `report_id` IS NULL AND `unit_id` IN (SELECT `id` FROM `units` WHERE NOT (`plan` = 'pro' AND `pro_until` >= CAST(strftime('%s', 'now') AS integer)));
