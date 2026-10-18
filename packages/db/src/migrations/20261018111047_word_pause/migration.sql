CREATE TABLE `word_pause` (
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`reason` text NOT NULL,
	`until` integer,
	`user_id` text NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `word_pause_pk` PRIMARY KEY(`user_id`, `word_id`),
	CONSTRAINT `fk_word_pause_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_word_pause_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `word_pause_recent_idx` ON `word_pause` (`user_id`,`created_at`);