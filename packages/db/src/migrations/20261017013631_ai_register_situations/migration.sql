ALTER TABLE `word_enrichment` ADD `register` text;--> statement-breakpoint
ALTER TABLE `word_enrichment` ADD `situations` text DEFAULT '[]' NOT NULL;