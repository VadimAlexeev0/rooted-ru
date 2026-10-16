CREATE TABLE `entitlement` (
	`expires_at` integer,
	`product_id` text,
	`source` text NOT NULL,
	`status` text NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`user_id` text NOT NULL,
	CONSTRAINT `entitlement_pk` PRIMARY KEY(`user_id`, `source`),
	CONSTRAINT `fk_entitlement_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
