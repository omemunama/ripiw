ALTER TABLE `feedback` ADD `read_at` integer;--> statement-breakpoint
ALTER TABLE `feedback` ADD `outcome` text;--> statement-breakpoint
-- Status "diproses" dulu berarti "sudah dibaca". Kini dibaca dicatat terpisah (read_at); yang hanya dibaca kembali ke "baru".
UPDATE `feedback` SET `read_at` = `created_at` WHERE `status` <> 'baru';--> statement-breakpoint
UPDATE `feedback` SET `status` = 'baru' WHERE `status` = 'diproses' AND `handled_note` IS NULL AND `resolved_at` IS NULL;
