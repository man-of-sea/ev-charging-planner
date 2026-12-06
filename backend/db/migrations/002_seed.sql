INSERT INTO chargers (code, name, location, power_kw) VALUES
    ('CHG001', 'Charger 1', 'Location 1', 150),
    ('CHG002', 'Charger 2', 'Location 2',  50),
    ('CHG003', 'Charger 3', 'Location 3',  22)
ON CONFLICT (code) DO NOTHING;