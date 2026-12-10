-- ============================================================================
-- PublicStore - Categorías oficiales de producción
-- ============================================================================

INSERT INTO categories (slug, name, icon, listing_type, sort_order) VALUES
('servicios', 'Servicios', 'construction', 'service', 0),
('empleos', 'Empleos', 'badge', 'job', 1),
('vehiculos', 'Vehículos', 'directions_car', 'vehicle', 2),
('propiedades-alquiler', 'Alquiler de propiedades', 'home_work', 'property', 2),
('ropa', 'Ropa y calzado', 'checkroom', 'item', 3),
('electronica', 'Electrónica', 'devices', 'item', 4),
('entretenimiento', 'Entretenimiento', 'sports_esports', 'item', 5),
('familia', 'Familia', 'family_restroom', 'item', 6),
('jardin-exteriores', 'Jardín y exteriores', 'yard', 'item', 8),
('pasatiempos', 'Pasatiempos', 'palette', 'item', 9),
('hogar', 'Artículos para el hogar', 'chair', 'item', 10),
('mejoras-hogar', 'Suministros para el hogar', 'handyman', 'item', 11),
('instrumentos', 'Instrumentos musicales', 'music_note', 'item', 12),
('oficina', 'Artículos de oficina', 'work', 'item', 13),
('mascotas', 'Artículos para mascotas', 'pets', 'item', 14),
('deportes', 'Artículos deportivos', 'sports_soccer', 'item', 15),
('juguetes', 'Juguetes y juegos', 'toys', 'item', 16),
('propiedades-venta', 'Propiedades en venta', 'apartment', 'property', 17),
('clasificados', 'Clasificados', 'sell', 'item', 18)
ON CONFLICT (slug) DO NOTHING;

DELETE FROM categories WHERE slug = 'gratuitos';
