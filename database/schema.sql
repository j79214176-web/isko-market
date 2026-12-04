CREATE DATABASE IF NOT EXISTS isko_market
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE isko_market;

-- 1. users
CREATE TABLE users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(120) NOT NULL UNIQUE,
  student_id    VARCHAR(30)  NOT NULL UNIQUE,
  program       VARCHAR(50)  NOT NULL,
  bio           VARCHAR(160) NOT NULL DEFAULT '',
  password_hash VARCHAR(100) NOT NULL,          -- bcrypt hash only
  cor_path      VARCHAR(255) NULL,              -- file path, not the file
  avatar_path   VARCHAR(255) NULL,
  role          ENUM('user','admin') NOT NULL DEFAULT 'user',
  status        ENUM('pending','verified','rejected','suspended') NOT NULL DEFAULT 'pending',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. categories
CREATE TABLE categories (
  id   INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(40) NOT NULL UNIQUE
) ENGINE=InnoDB;

INSERT INTO categories (name) VALUES ('Food'),('Crafts'),('Books'),('Merch'),('Other');

-- 3. posts
CREATE TABLE posts (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  owner_id    INT NOT NULL,
  category_id INT NOT NULL,
  title       VARCHAR(120) NOT NULL,
  description TEXT,
  type        ENUM('barter','sell','project') NOT NULL,
  ask         VARCHAR(120) NOT NULL,            -- price in PHP or item wanted
  photo_path  VARCHAR(255) NULL,
  qty         INT NOT NULL DEFAULT 1,
  status      ENUM('active','sold','traded','hidden') NOT NULL DEFAULT 'active',
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (owner_id)    REFERENCES users(id)      ON DELETE CASCADE,
  FOREIGN KEY (category_id) REFERENCES categories(id),
  INDEX idx_posts_status_created (status, created_at)
) ENGINE=InnoDB;

-- 4. post_likes (a student can like a post once)
CREATE TABLE post_likes (
  post_id INT NOT NULL,
  user_id INT NOT NULL,
  PRIMARY KEY (post_id, user_id),
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 5. post_comments
CREATE TABLE post_comments (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  post_id    INT NOT NULL,
  user_id    INT NOT NULL,
  text       VARCHAR(500) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 6. offers (one row per deal: pending -> accepted -> completed, with the meet-up)
CREATE TABLE offers (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  post_id      INT NOT NULL,
  from_user_id INT NOT NULL,
  to_user_id   INT NOT NULL,
  text         VARCHAR(300) NOT NULL,
  meetup       VARCHAR(200) NULL,
  status       ENUM('pending','accepted','completed','rejected','cancelled') NOT NULL DEFAULT 'pending',
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (post_id)      REFERENCES posts(id) ON DELETE CASCADE,
  FOREIGN KEY (from_user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (to_user_id)   REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. reviews (one review per trader per offer)
CREATE TABLE reviews (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  offer_id         INT NOT NULL,
  reviewer_id      INT NOT NULL,
  reviewed_user_id INT NOT NULL,
  rating           TINYINT NOT NULL,
  comment          VARCHAR(300) NOT NULL DEFAULT '',
  hidden           BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_rating CHECK (rating BETWEEN 1 AND 5),
  UNIQUE KEY uq_review (offer_id, reviewer_id),
  FOREIGN KEY (offer_id)         REFERENCES offers(id)       ON DELETE CASCADE,
  FOREIGN KEY (reviewer_id)      REFERENCES users(id)        ON DELETE CASCADE,
  FOREIGN KEY (reviewed_user_id) REFERENCES users(id)        ON DELETE CASCADE
) ENGINE=InnoDB;

-- 8. reports (against a user, optionally also a post)
CREATE TABLE reports (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  reporter_id      INT NOT NULL,
  reported_user_id INT NULL,
  reported_post_id INT NULL,
  reason           VARCHAR(300) NOT NULL,
  status           ENUM('open','resolved','dismissed') NOT NULL DEFAULT 'open',
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (reporter_id)      REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (reported_post_id) REFERENCES posts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 9. messages (private messages)
CREATE TABLE messages (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  sender_id   INT NOT NULL,
  receiver_id INT NOT NULL,
  text        VARCHAR(1000) NOT NULL,
  is_read     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (sender_id)   REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_msg_pair (sender_id, receiver_id, created_at)
) ENGINE=InnoDB;

-- 10. saved_posts (bookmarks)
CREATE TABLE saved_posts (
  post_id INT NOT NULL,
  user_id INT NOT NULL,
  PRIMARY KEY (post_id, user_id),
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 11. notifications (alerts for a student: likes, comments, offers, trades, reviews)
CREATE TABLE notifications (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT NOT NULL,                      -- who receives it
  text       VARCHAR(255) NOT NULL,
  link       VARCHAR(120) NULL,                 -- page to open when clicked
  is_read    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_notif_user (user_id, is_read, created_at)
) ENGINE=InnoDB;

-- 12. post_images (multiple photos per post, ordered)
CREATE TABLE post_images (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  post_id    INT NOT NULL,
  image_path VARCHAR(255) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE,
  INDEX idx_post_images_post (post_id, sort_order)
) ENGINE=InnoDB;

-- 13. stored_files (uploaded photos and CORs, kept in the database so a redeploy cannot erase them)
CREATE TABLE stored_files (
  name       VARCHAR(80)  NOT NULL PRIMARY KEY,   -- random name, e.g. 3f2a....jpg (what the other tables store)
  kind       ENUM('avatar','post','cor') NOT NULL,
  mime       VARCHAR(50)  NOT NULL,
  data       MEDIUMBLOB   NOT NULL,                -- the file itself (max 1.5 MB each)
  created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
