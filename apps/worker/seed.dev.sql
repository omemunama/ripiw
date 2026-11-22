-- Data contoh untuk pengembangan lokal saja.
INSERT OR IGNORE INTO users (id, email, name) VALUES ('u1', 'dev@example.test', 'Dev Merchant');
INSERT OR IGNORE INTO units (id, user_id, slug, name, google_review_url, wa_number)
VALUES ('unit1', 'u1', 'kopi-senja', 'Kopi Senja', 'https://g.page/r/CabcDEF123/review', '6281234567890');
INSERT OR IGNORE INTO units (id, user_id, slug, name)
VALUES ('unit2', 'u1', 'tanpa-link', 'Toko Tanpa Link');
