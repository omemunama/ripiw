-- Ganti nama paket: free -> basic, pro -> plus; kolom pro_until -> plus_until.
-- Sengaja memakai ALTER (bukan bangun ulang tabel units): DROP TABLE units di D1 memicu ON DELETE CASCADE
-- pada tabel anak (masukan, riwayat tempat, dll.) dan akan menghapus datanya.
ALTER TABLE `units` RENAME COLUMN `pro_until` TO `plus_until`;--> statement-breakpoint
ALTER TABLE `units` RENAME COLUMN `plan` TO `plan_old`;--> statement-breakpoint
ALTER TABLE `units` ADD `plan` text DEFAULT 'basic' NOT NULL;--> statement-breakpoint
UPDATE `units` SET `plan` = CASE `plan_old` WHEN 'pro' THEN 'plus' ELSE 'basic' END;--> statement-breakpoint
ALTER TABLE `units` DROP COLUMN `plan_old`;
