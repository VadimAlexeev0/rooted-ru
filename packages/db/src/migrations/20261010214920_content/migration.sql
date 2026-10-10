CREATE TABLE `audio` (
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`duration_ms` integer,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`key` text NOT NULL,
	`review` text DEFAULT 'pending' NOT NULL,
	`sentence_id` integer,
	`source_id` text NOT NULL,
	`speed` text DEFAULT 'normal' NOT NULL,
	`voice` text,
	`word_id` integer,
	CONSTRAINT `fk_audio_sentence_id_sentence_id_fk` FOREIGN KEY (`sentence_id`) REFERENCES `sentence`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_audio_source_id_content_source_id_fk` FOREIGN KEY (`source_id`) REFERENCES `content_source`(`id`),
	CONSTRAINT `fk_audio_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE,
	CONSTRAINT "audio_owner_check" CHECK(("word_id" is null) != ("sentence_id" is null))
);
--> statement-breakpoint
CREATE TABLE `collection` (
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`description` text,
	`edited_at` integer,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`kind` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`review` text DEFAULT 'pending' NOT NULL,
	`slug` text NOT NULL,
	`source_id` text NOT NULL,
	`starter` integer DEFAULT false NOT NULL,
	`title` text NOT NULL,
	CONSTRAINT `fk_collection_source_id_content_source_id_fk` FOREIGN KEY (`source_id`) REFERENCES `content_source`(`id`)
);
--> statement-breakpoint
CREATE TABLE `collection_word` (
	`collection_id` integer NOT NULL,
	`position` integer NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `collection_word_pk` PRIMARY KEY(`collection_id`, `word_id`),
	CONSTRAINT `fk_collection_word_collection_id_collection_id_fk` FOREIGN KEY (`collection_id`) REFERENCES `collection`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_collection_word_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `content_source` (
	`attribution` text NOT NULL,
	`id` text PRIMARY KEY,
	`licence` text NOT NULL,
	`licence_url` text,
	`name` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`url` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `root` (
	`alternants` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`edited_at` integer,
	`gloss` text,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`review` text DEFAULT 'pending' NOT NULL,
	`root` text NOT NULL,
	`source_id` text NOT NULL,
	`source_ref` text NOT NULL,
	CONSTRAINT `fk_root_source_id_content_source_id_fk` FOREIGN KEY (`source_id`) REFERENCES `content_source`(`id`)
);
--> statement-breakpoint
CREATE TABLE `search_term` (
	`kind` text NOT NULL,
	`term` text NOT NULL,
	`weight` integer NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `search_term_pk` PRIMARY KEY(`kind`, `term`, `word_id`),
	CONSTRAINT `fk_search_term_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `sense` (
	`gloss` text NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`labels` text,
	`position` integer NOT NULL,
	`source_id` text NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `fk_sense_source_id_content_source_id_fk` FOREIGN KEY (`source_id`) REFERENCES `content_source`(`id`),
	CONSTRAINT `fk_sense_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `sentence` (
	`author` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`edited_at` integer,
	`en` text NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`max_rank` integer,
	`review` text DEFAULT 'pending' NOT NULL,
	`ru` text NOT NULL,
	`seed_run` text,
	`source_id` text NOT NULL,
	`source_ref` text NOT NULL,
	`token_count` integer NOT NULL,
	CONSTRAINT `fk_sentence_source_id_content_source_id_fk` FOREIGN KEY (`source_id`) REFERENCES `content_source`(`id`)
);
--> statement-breakpoint
CREATE TABLE `sentence_word` (
	`position` integer NOT NULL,
	`sense_id` integer,
	`sentence_id` integer NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `sentence_word_pk` PRIMARY KEY(`sentence_id`, `word_id`),
	CONSTRAINT `fk_sentence_word_sense_id_sense_id_fk` FOREIGN KEY (`sense_id`) REFERENCES `sense`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_sentence_word_sentence_id_sentence_id_fk` FOREIGN KEY (`sentence_id`) REFERENCES `sentence`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_sentence_word_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `tag` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`label` text NOT NULL,
	`slug` text NOT NULL UNIQUE
);
--> statement-breakpoint
CREATE TABLE `word` (
	`animate` integer,
	`aspect` text,
	`bare` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`edited_at` integer,
	`forms_source_id` text NOT NULL,
	`frequency_rank` integer NOT NULL,
	`gender` text,
	`held_reason` text,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`ipa` text,
	`lemma` text NOT NULL,
	`pos` text NOT NULL,
	`review` text DEFAULT 'pending' NOT NULL,
	`seed_run` text,
	`slug` text NOT NULL,
	`source_id` text NOT NULL,
	`source_ref` text,
	`translit` text NOT NULL,
	`zipf` real,
	CONSTRAINT `fk_word_forms_source_id_content_source_id_fk` FOREIGN KEY (`forms_source_id`) REFERENCES `content_source`(`id`),
	CONSTRAINT `fk_word_source_id_content_source_id_fk` FOREIGN KEY (`source_id`) REFERENCES `content_source`(`id`)
);
--> statement-breakpoint
CREATE TABLE `word_form` (
	`bare` text NOT NULL,
	`form` text NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`position` integer NOT NULL,
	`tags` text NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `fk_word_form_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `word_relation` (
	`kind` text NOT NULL,
	`related_word_id` integer NOT NULL,
	`source_id` text NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `word_relation_pk` PRIMARY KEY(`word_id`, `related_word_id`, `kind`),
	CONSTRAINT `fk_word_relation_related_word_id_word_id_fk` FOREIGN KEY (`related_word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_word_relation_source_id_content_source_id_fk` FOREIGN KEY (`source_id`) REFERENCES `content_source`(`id`),
	CONSTRAINT `fk_word_relation_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `word_root` (
	`position` integer DEFAULT 0 NOT NULL,
	`review` text DEFAULT 'pending' NOT NULL,
	`root_id` integer NOT NULL,
	`source_id` text NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `word_root_pk` PRIMARY KEY(`word_id`, `root_id`),
	CONSTRAINT `fk_word_root_root_id_root_id_fk` FOREIGN KEY (`root_id`) REFERENCES `root`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_word_root_source_id_content_source_id_fk` FOREIGN KEY (`source_id`) REFERENCES `content_source`(`id`),
	CONSTRAINT `fk_word_root_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `word_tag` (
	`tag_id` integer NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `word_tag_pk` PRIMARY KEY(`word_id`, `tag_id`),
	CONSTRAINT `fk_word_tag_tag_id_tag_id_fk` FOREIGN KEY (`tag_id`) REFERENCES `tag`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_word_tag_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX `audio_key_idx` ON `audio` (`key`);--> statement-breakpoint
CREATE INDEX `audio_word_idx` ON `audio` (`word_id`);--> statement-breakpoint
CREATE INDEX `audio_sentence_idx` ON `audio` (`sentence_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `collection_slug_idx` ON `collection` (`slug`);--> statement-breakpoint
CREATE INDEX `collection_word_word_idx` ON `collection_word` (`word_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `root_source_ref_idx` ON `root` (`source_ref`);--> statement-breakpoint
CREATE INDEX `search_term_word_idx` ON `search_term` (`word_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `sense_word_position_idx` ON `sense` (`word_id`,`position`);--> statement-breakpoint
CREATE UNIQUE INDEX `sentence_source_ref_idx` ON `sentence` (`source_ref`);--> statement-breakpoint
CREATE INDEX `sentence_word_word_idx` ON `sentence_word` (`word_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `word_slug_idx` ON `word` (`slug`);--> statement-breakpoint
CREATE INDEX `word_review_rank_idx` ON `word` (`review`,`frequency_rank`);--> statement-breakpoint
CREATE INDEX `word_bare_idx` ON `word` (`bare`);--> statement-breakpoint
CREATE UNIQUE INDEX `word_form_word_position_idx` ON `word_form` (`word_id`,`position`);--> statement-breakpoint
CREATE INDEX `word_relation_related_idx` ON `word_relation` (`related_word_id`);--> statement-breakpoint
CREATE INDEX `word_root_root_idx` ON `word_root` (`root_id`);--> statement-breakpoint
CREATE INDEX `word_tag_tag_idx` ON `word_tag` (`tag_id`);