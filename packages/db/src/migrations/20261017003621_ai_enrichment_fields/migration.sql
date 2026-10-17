ALTER TABLE `word_enrichment` ADD `sense_ranks` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `word_enrichment` ADD `cefr` text;--> statement-breakpoint
ALTER TABLE `word_enrichment` ADD `government` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `word_enrichment` ADD `collocations` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `word_enrichment` ADD `draft_sentence` text;--> statement-breakpoint
ALTER TABLE `word_enrichment` ADD `confusables` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `word_enrichment` ADD `themes` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `word_enrichment` ADD `emoji` text;--> statement-breakpoint
ALTER TABLE `word_enrichment` ADD `cognate` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `word_enrichment` ADD `false_friend` text;