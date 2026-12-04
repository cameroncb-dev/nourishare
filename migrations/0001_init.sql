-- Nourishare records. Later steps (feed, claim, labels, impact) use these tables.

CREATE TABLE organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('donor', 'recipient')),
  type TEXT NOT NULL,
  address TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  pickup_spot TEXT,
  hours TEXT,
  accepts TEXT
);

CREATE TABLE donations (
  id TEXT PRIMARY KEY,
  donor_id TEXT NOT NULL REFERENCES organizations (id),
  dish TEXT NOT NULL,
  servings INTEGER NOT NULL CHECK (servings > 0),
  allergens TEXT NOT NULL DEFAULT '[]',
  allergens_confirmed INTEGER NOT NULL DEFAULT 0 CHECK (allergens_confirmed IN (0, 1)),
  hot INTEGER NOT NULL DEFAULT 0 CHECK (hot IN (0, 1)),
  pick_up_by TEXT NOT NULL,
  photo_key TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'claimed', 'picked_up')),
  claimed_by TEXT REFERENCES organizations (id),
  pickup_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE label_translations (
  donation_id TEXT NOT NULL REFERENCES donations (id),
  lang TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (donation_id, lang)
);

CREATE TABLE points_events (
  id TEXT PRIMARY KEY,
  donor_id TEXT NOT NULL REFERENCES organizations (id),
  reason TEXT NOT NULL,
  points INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE badges (
  donor_id TEXT NOT NULL REFERENCES organizations (id),
  badge TEXT NOT NULL,
  earned_at TEXT NOT NULL,
  PRIMARY KEY (donor_id, badge)
);

CREATE TABLE missions (
  donor_id TEXT NOT NULL REFERENCES organizations (id),
  week TEXT NOT NULL,
  mission TEXT NOT NULL,
  progress INTEGER NOT NULL,
  goal INTEGER NOT NULL,
  PRIMARY KEY (donor_id, week, mission)
);

CREATE TABLE impact_summaries (
  donor_id TEXT NOT NULL REFERENCES organizations (id),
  month TEXT NOT NULL,
  "text" TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (donor_id, month)
);

CREATE INDEX idx_donations_donor_created ON donations (donor_id, created_at);
CREATE INDEX idx_donations_status_created ON donations (status, created_at);
CREATE INDEX idx_points_donor_created ON points_events (donor_id, created_at);
