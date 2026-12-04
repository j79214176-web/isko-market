-- Run ONCE on your existing database (TiDB Cloud -> SQL Editor, with your database selected).
-- Nothing else is changed or deleted. A brand-new database does not need this: schema.sql already has it.
CREATE TABLE IF NOT EXISTS stored_files (
  name       VARCHAR(80)  NOT NULL PRIMARY KEY,
  kind       ENUM('avatar','post','cor') NOT NULL,
  mime       VARCHAR(50)  NOT NULL,
  data       MEDIUMBLOB   NOT NULL,
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
