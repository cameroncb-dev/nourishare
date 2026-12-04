-- Vision drafts, cached by the SHA-256 of the photo bytes so a photo is only read once per model.
CREATE TABLE ai_drafts (
  photo_hash TEXT NOT NULL,
  model TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (photo_hash, model)
);

-- Where to pick up this listing. Falls back to the kitchen's usual spot when empty.
ALTER TABLE donations ADD COLUMN pickup_spot TEXT;
