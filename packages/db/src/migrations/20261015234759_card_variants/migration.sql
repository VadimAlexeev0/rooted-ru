ALTER TABLE `learner_profile` ADD `autoplay` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `learner_profile` ADD `listen_cards` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `learner_profile` ADD `type_answers` integer DEFAULT false NOT NULL;