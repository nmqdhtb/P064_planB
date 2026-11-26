CREATE TABLE `workspace_records` (
  `scope` text NOT NULL,
  `id` text NOT NULL,
  `data` text NOT NULL,
  `revision` integer NOT NULL DEFAULT 1,
  PRIMARY KEY (`scope`, `id`)
);
