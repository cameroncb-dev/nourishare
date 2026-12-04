-- Tonight's open listings from the other kitchens, timed relative to now. Safe to run again.
INSERT OR REPLACE INTO donations (id, donor_id, dish, servings, allergens, allergens_confirmed, hot, pick_up_by, photo_key, status, claimed_by, pickup_at, created_at) VALUES
  ('tonight-saffron-house', 'saffron-house', 'Chicken biryani and dal', 15, '["milk"]', 1, 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '+35 minutes'), NULL, 'open', NULL, NULL, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-40 minutes')),
  ('tonight-little-loaf', 'little-loaf', 'Sourdough and seeded rye', 12, '["wheat","sesame"]', 1, 0, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '+150 minutes'), NULL, 'open', NULL, NULL, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-25 minutes')),
  ('tonight-greenway-market', 'greenway-market', 'Bagged salad and ripe bananas', 24, '[]', 1, 0, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '+180 minutes'), NULL, 'open', NULL, NULL, strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-15 minutes'));
