-- Onboarding details. Kitchens give a closing time; shelters, pantries, and fridges give fridge space.
ALTER TABLE organizations ADD COLUMN closing_time TEXT;
ALTER TABLE organizations ADD COLUMN fridge_space TEXT;
