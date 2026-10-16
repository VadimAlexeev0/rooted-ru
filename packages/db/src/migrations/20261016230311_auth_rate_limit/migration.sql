CREATE TABLE `auth_rate_limit` (
	`count` integer NOT NULL,
	`key` text PRIMARY KEY,
	`window_start` integer NOT NULL
);
