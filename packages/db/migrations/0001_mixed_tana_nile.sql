-- Kartu pra-cetak: units berevolusi menjadi tabel kartu (tanpa akun merchant, akses kode+PIN).
-- units dibangun ulang (hapus user_id). Karena DROP TABLE units men-cascade ke tabel anak,
-- anak dicadangkan ke tabel sementara dulu lalu dipulihkan agar data lama tidak hilang.
PRAGMA defer_foreign_keys=on;--> statement-breakpoint
CREATE TABLE `_bk_events` AS SELECT * FROM `events`;--> statement-breakpoint
CREATE TABLE `_bk_feedback` AS SELECT * FROM `feedback`;--> statement-breakpoint
CREATE TABLE `_bk_daily_stats` AS SELECT * FROM `daily_stats`;--> statement-breakpoint
CREATE TABLE `card_places` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`unit_id` text NOT NULL,
	`place_id` text,
	`place_name` text,
	`review_url` text,
	`started_at` integer DEFAULT (unixepoch()) NOT NULL,
	`ended_at` integer,
	FOREIGN KEY (`unit_id`) REFERENCES `units`(`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX `card_places_unit_idx` ON `card_places` (`unit_id`,`started_at`);--> statement-breakpoint
CREATE TABLE `__new_units` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`pin_hash` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'unclaimed' NOT NULL,
	`name` text,
	`place_id` text,
	`google_review_url` text,
	`merchant_name` text,
	`wa_number` text,
	`logo_key` text,
	`plan` text DEFAULT 'free' NOT NULL,
	`pro_until` integer,
	`active` integer DEFAULT true NOT NULL,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`locked_until` integer,
	`batch_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`activated_at` integer,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);--> statement-breakpoint
INSERT INTO `__new_units`("id", "slug", "name", "google_review_url", "wa_number", "logo_key", "plan", "pro_until", "active", "created_at", "updated_at")
  SELECT "id", "slug", "name", "google_review_url", "wa_number", "logo_key", "plan", "pro_until", "active", "created_at", "updated_at" FROM `units`;--> statement-breakpoint
DROP TABLE `units`;--> statement-breakpoint
ALTER TABLE `__new_units` RENAME TO `units`;--> statement-breakpoint
CREATE UNIQUE INDEX `units_slug_unique` ON `units` (`slug`);--> statement-breakpoint
CREATE INDEX `units_status_idx` ON `units` (`status`);--> statement-breakpoint
CREATE INDEX `units_batch_idx` ON `units` (`batch_id`);--> statement-breakpoint
-- pulihkan data anak yang ikut ter-cascade
DELETE FROM `events`;--> statement-breakpoint
DELETE FROM `feedback`;--> statement-breakpoint
DELETE FROM `daily_stats`;--> statement-breakpoint
INSERT INTO `events` SELECT * FROM `_bk_events`;--> statement-breakpoint
INSERT INTO `feedback` SELECT * FROM `_bk_feedback`;--> statement-breakpoint
INSERT INTO `daily_stats` SELECT * FROM `_bk_daily_stats`;--> statement-breakpoint
DROP TABLE `_bk_events`;--> statement-breakpoint
DROP TABLE `_bk_feedback`;--> statement-breakpoint
DROP TABLE `_bk_daily_stats`;--> statement-breakpoint
-- unit lama (data uji) dianggap sudah aktif; PIN-nya kosong, admin perlu membuat PIN
UPDATE `units` SET `status` = 'active', `activated_at` = `created_at` WHERE `name` IS NOT NULL;
