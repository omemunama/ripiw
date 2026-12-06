ALTER TABLE `ai_reports` ADD `rollup_id` integer;--> statement-breakpoint
ALTER TABLE `feedback` ADD `report_id` integer;--> statement-breakpoint
CREATE INDEX `feedback_report_idx` ON `feedback` (`unit_id`,`report_id`);--> statement-breakpoint
-- Masukan lama dianggap sudah tercakup laporan mingguan/bulanan sebelumnya (0), agar laporan harian baru mulai dari masukan baru.
UPDATE `feedback` SET `report_id` = 0 WHERE `report_id` IS NULL;
