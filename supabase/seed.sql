-- =============================================================================
-- Banlis (بانليس) — Idempotent KSA Demo Seed Dataset
-- File: banlis/supabase/seed.sql
-- Cities: Riyadh (الرياض), Jeddah (جدة), Dammam (الدمام)
-- Verticals: Restaurants, Baqala/Grocery, Pharmacy, Coffee & Bakery
-- Note: Synthetic demo accounts only — NO real credentials or secrets.
-- =============================================================================

BEGIN;

SET search_path = public, extensions;

-- -----------------------------------------------------------------------------
-- 1. Ensure Core KSA Cities & Additional Delivery Zones
-- -----------------------------------------------------------------------------
INSERT INTO public.cities (slug, name_ar, name_en, region_ar, region_en, center_location)
VALUES
    ('riyadh', 'الرياض', 'Riyadh', 'منطقة الرياض', 'Riyadh Province',
     extensions.ST_SetSRID(extensions.ST_MakePoint(46.6753, 24.7136), 4326)::extensions.geography),
    ('jeddah', 'جدة', 'Jeddah', 'منطقة مكة المكرمة', 'Makkah Province',
     extensions.ST_SetSRID(extensions.ST_MakePoint(39.1925, 21.4858), 4326)::extensions.geography),
    ('dammam', 'الدمام', 'Dammam', 'المنطقة الشرقية', 'Eastern Province',
     extensions.ST_SetSRID(extensions.ST_MakePoint(50.0888, 26.4207), 4326)::extensions.geography)
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.delivery_zones (city_id, code, name_ar, name_en, boundary, base_delivery_fee_sar, per_km_fee_sar)
SELECT c.id, z.code, z.name_ar, z.name_en,
       extensions.ST_GeogFromText(z.wkt), z.base_fee, z.per_km
FROM (
    VALUES
        ('riyadh', 'RUH-CENTRAL', 'وسط وشمال الرياض', 'Central & North Riyadh',
         'POLYGON((46.55 24.60, 46.85 24.60, 46.85 24.88, 46.55 24.88, 46.55 24.60))', 12.00, 1.50),
        ('riyadh', 'RUH-MALQA', 'الملقا والياسمين - الرياض', 'Al Malqa & Al Yasmin Riyadh',
         'POLYGON((46.56 24.77, 46.72 24.77, 46.72 24.87, 46.56 24.87, 46.56 24.77))', 14.00, 1.50),
        ('jeddah', 'JED-CENTRAL', 'وسط وشمال جدة', 'Central & North Jeddah',
         'POLYGON((39.08 21.40, 39.32 21.40, 39.32 21.72, 39.08 21.72, 39.08 21.40))', 12.00, 1.50),
        ('jeddah', 'JED-SHATI', 'الشاطئ والروضة - جدة', 'Al Shati & Al Rawdah Jeddah',
         'POLYGON((39.10 21.52, 39.20 21.52, 39.20 21.66, 39.10 21.66, 39.10 21.52))', 13.00, 1.50),
        ('dammam', 'DMM-CENTRAL', 'الدمام والخبر المركزي', 'Central Dammam & Khobar',
         'POLYGON((49.95 26.24, 50.25 26.24, 50.25 26.52, 49.95 26.52, 49.95 26.24))', 10.00, 1.25),
        ('dammam', 'DMM-KHOBAR', 'كورنيش الخبر والشاطئ', 'Khobar Corniche & Al Shati',
         'POLYGON((50.14 26.25, 50.24 26.25, 50.24 26.36, 50.14 26.36, 50.14 26.25))', 11.00, 1.25)
) AS z(city_slug, code, name_ar, name_en, wkt, base_fee, per_km)
JOIN public.cities c ON c.slug = z.city_slug
ON CONFLICT (code) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Demo Auth Users, Profiles, Wallets, Rider Profiles & Customer Addresses
--    (Placeholder empty encrypted_password — no real credentials/tokens)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF to_regclass('auth.users') IS NOT NULL THEN
        INSERT INTO auth.users (
            id, instance_id, aud, role, email, encrypted_password,
            email_confirmed_at, phone, phone_confirmed_at,
            confirmation_token, recovery_token, email_change_token_new, email_change,
            raw_app_meta_data, raw_user_meta_data, created_at, updated_at
        )
        VALUES
            ('10000000-0000-4000-8000-000000000101', '00000000-0000-0000-0000-000000000000',
             'authenticated', 'authenticated', 'noura.customer@banlis.demo.sa', '',
             now(), '966500000101', now(), '', '', '', '',
             '{"provider":"email","providers":["email"]}'::jsonb,
             '{"role":"customer","preferred_language":"ar","full_name_ar":"نورة القحطاني","full_name_en":"Noura Al-Qahtani"}'::jsonb,
             now(), now()),
            ('10000000-0000-4000-8000-000000000201', '00000000-0000-0000-0000-000000000000',
             'authenticated', 'authenticated', 'fahad.merchant@banlis.demo.sa', '',
             now(), '966500000201', now(), '', '', '', '',
             '{"provider":"email","providers":["email"]}'::jsonb,
             '{"role":"merchant_owner","preferred_language":"ar","full_name_ar":"فهد الدوسري","full_name_en":"Fahad Al-Dosari"}'::jsonb,
             now(), now()),
            ('10000000-0000-4000-8000-000000000202', '00000000-0000-0000-0000-000000000000',
             'authenticated', 'authenticated', 'tariq.merchant@banlis.demo.sa', '',
             now(), '966500000202', now(), '', '', '', '',
             '{"provider":"email","providers":["email"]}'::jsonb,
             '{"role":"merchant_owner","preferred_language":"ar","full_name_ar":"طارق الحربي","full_name_en":"Tariq Al-Harbi"}'::jsonb,
             now(), now()),
            ('10000000-0000-4000-8000-000000000203', '00000000-0000-0000-0000-000000000000',
             'authenticated', 'authenticated', 'khalid.merchant@banlis.demo.sa', '',
             now(), '966500000203', now(), '', '', '', '',
             '{"provider":"email","providers":["email"]}'::jsonb,
             '{"role":"merchant_owner","preferred_language":"ar","full_name_ar":"خالد السبيعي","full_name_en":"Khalid Al-Subaie"}'::jsonb,
             now(), now()),
            ('10000000-0000-4000-8000-000000000301', '00000000-0000-0000-0000-000000000000',
             'authenticated', 'authenticated', 'sultan.rider@banlis.demo.sa', '',
             now(), '966500000301', now(), '', '', '', '',
             '{"provider":"email","providers":["email"]}'::jsonb,
             '{"role":"rider","preferred_language":"ar","full_name_ar":"سلطان العتيبي","full_name_en":"Sultan Al-Otaibi"}'::jsonb,
             now(), now()),
            ('10000000-0000-4000-8000-000000000302', '00000000-0000-0000-0000-000000000000',
             'authenticated', 'authenticated', 'omar.rider@banlis.demo.sa', '',
             now(), '966500000302', now(), '', '', '', '',
             '{"provider":"email","providers":["email"]}'::jsonb,
             '{"role":"rider","preferred_language":"ar","full_name_ar":"عمر الزهراني","full_name_en":"Omar Al-Zahrani"}'::jsonb,
             now(), now()),
            ('10000000-0000-4000-8000-000000000303', '00000000-0000-0000-0000-000000000000',
             'authenticated', 'authenticated', 'yasser.rider@banlis.demo.sa', '',
             now(), '966500000303', now(), '', '', '', '',
             '{"provider":"email","providers":["email"]}'::jsonb,
             '{"role":"rider","preferred_language":"ar","full_name_ar":"ياسر الغامدي","full_name_en":"Yasser Al-Ghamdi"}'::jsonb,
             now(), now())
        ON CONFLICT (id) DO NOTHING;

        -- Normalize any existing seeded auth.users.phone values that still have a leading '+'
        -- (Supabase GoTrue stores and queries auth.users.phone without '+', e.g. '966500000101')
        UPDATE auth.users
        SET phone = regexp_replace(phone, '^\+', ''),
            updated_at = now()
        WHERE id IN (
            '10000000-0000-4000-8000-000000000101'::uuid,
            '10000000-0000-4000-8000-000000000201'::uuid,
            '10000000-0000-4000-8000-000000000202'::uuid,
            '10000000-0000-4000-8000-000000000203'::uuid,
            '10000000-0000-4000-8000-000000000301'::uuid,
            '10000000-0000-4000-8000-000000000302'::uuid,
            '10000000-0000-4000-8000-000000000303'::uuid
        )
          AND phone ~ '^\+';
    END IF;
END $$;

-- Ensure profiles & wallets exist even if trigger was absent during manual import
INSERT INTO public.profiles (id, role, full_name_ar, full_name_en, phone_e164, email, preferred_language)
VALUES
    ('10000000-0000-4000-8000-000000000101', 'customer',       'نورة القحطاني',  'Noura Al-Qahtani', '+966500000101', 'noura.customer@banlis.demo.sa',  'ar'),
    ('10000000-0000-4000-8000-000000000201', 'merchant_owner', 'فهد الدوسري',    'Fahad Al-Dosari',  '+966500000201', 'fahad.merchant@banlis.demo.sa',  'ar'),
    ('10000000-0000-4000-8000-000000000202', 'merchant_owner', 'طارق الحربي',    'Tariq Al-Harbi',   '+966500000202', 'tariq.merchant@banlis.demo.sa',  'ar'),
    ('10000000-0000-4000-8000-000000000203', 'merchant_owner', 'خالد السبيعي',   'Khalid Al-Subaie', '+966500000203', 'khalid.merchant@banlis.demo.sa', 'ar'),
    ('10000000-0000-4000-8000-000000000301', 'rider',          'سلطان العتيبي',  'Sultan Al-Otaibi', '+966500000301', 'sultan.rider@banlis.demo.sa',    'ar'),
    ('10000000-0000-4000-8000-000000000302', 'rider',          'عمر الزهراني',   'Omar Al-Zahrani',  '+966500000302', 'omar.rider@banlis.demo.sa',      'ar'),
    ('10000000-0000-4000-8000-000000000303', 'rider',          'ياسر الغامدي',   'Yasser Al-Ghamdi', '+966500000303', 'yasser.rider@banlis.demo.sa',    'ar')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.wallets (id, user_id, balance_sar)
VALUES
    ('11000000-0000-4000-8000-000000000101', '10000000-0000-4000-8000-000000000101', 350.00),
    ('11000000-0000-4000-8000-000000000301', '10000000-0000-4000-8000-000000000301', 0.00),
    ('11000000-0000-4000-8000-000000000302', '10000000-0000-4000-8000-000000000302', 0.00),
    ('11000000-0000-4000-8000-000000000303', '10000000-0000-4000-8000-000000000303', 0.00)
ON CONFLICT (user_id) DO NOTHING;

-- Seed initial wallet topup ledger record once for demo customer
UPDATE public.wallets
SET balance_sar = GREATEST(balance_sar, 350.00)
WHERE user_id = '10000000-0000-4000-8000-000000000101';

INSERT INTO public.wallet_transactions (id, wallet_id, tx_type, amount_sar, balance_after_sar, reference_id, description_ar, description_en)
SELECT
    '12000000-0000-4000-8000-000000000101'::uuid,
    w.id,
    'topup',
    350.00,
    350.00,
    'SEED-TOPUP-001',
    'رصيد ترحيبي تجريبي للمحفظة',
    'Demo welcome wallet balance'
FROM public.wallets w
WHERE w.user_id = '10000000-0000-4000-8000-000000000101'
  AND NOT EXISTS (
      SELECT 1 FROM public.wallet_transactions wt
      WHERE wt.id = '12000000-0000-4000-8000-000000000101'::uuid
  );

-- KYC-approved active riders in Riyadh, Jeddah & Dammam
INSERT INTO public.rider_profiles (
    id, city_id, vehicle_type, vehicle_plate_number, iqama_or_nid_last4,
    kyc_status, availability, max_concurrent_deliveries, is_active
)
SELECT
    r.id, c.id, r.vehicle_type, r.plate, r.last4,
    'approved'::public.rider_kyc_status, 'online'::public.rider_availability, 2, true
FROM (
    VALUES
        ('10000000-0000-4000-8000-000000000301'::uuid, 'riyadh', 'motorcycle'::public.rider_vehicle_type, 'أ ب ج 4120', '4412'),
        ('10000000-0000-4000-8000-000000000302'::uuid, 'jeddah', 'car'::public.rider_vehicle_type,        'د هـ و 7815', '7891'),
        ('10000000-0000-4000-8000-000000000303'::uuid, 'dammam', 'motorcycle'::public.rider_vehicle_type, 'س ص ع 3094', '3309')
) AS r(id, city_slug, vehicle_type, plate, last4)
JOIN public.cities c ON c.slug = r.city_slug
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.rider_locations (rider_id, location, heading_degrees, speed_kmh, accuracy_meters, battery_level)
VALUES
    ('10000000-0000-4000-8000-000000000301', extensions.ST_SetSRID(extensions.ST_MakePoint(46.6780, 24.7110), 4326)::extensions.geography, 90.0, 24.5, 5.0, 88),
    ('10000000-0000-4000-8000-000000000302', extensions.ST_SetSRID(extensions.ST_MakePoint(39.1640, 21.5490), 4326)::extensions.geography, 180.0, 32.0, 4.0, 92),
    ('10000000-0000-4000-8000-000000000303', extensions.ST_SetSRID(extensions.ST_MakePoint(50.0980, 26.4340), 4326)::extensions.geography, 45.0, 18.0, 6.0, 81)
ON CONFLICT (rider_id) DO NOTHING;

-- Demo customer Saudi National Addresses across Riyadh, Jeddah & Dammam
INSERT INTO public.user_addresses (
    id, user_id, city_id, label, recipient_name, recipient_phone_e164, location,
    short_address, building_number, street_name_ar, street_name_en,
    district_ar, district_en, city_name_ar, city_name_en,
    postal_code, additional_number, delivery_instructions, is_default
)
SELECT
    a.id, '10000000-0000-4000-8000-000000000101'::uuid, c.id,
    a.label, 'نورة القحطاني', '+966500000101',
    extensions.ST_SetSRID(extensions.ST_MakePoint(a.lng, a.lat), 4326)::extensions.geography,
    a.short_addr, a.bldg, a.street_ar, a.street_en,
    a.dist_ar, a.dist_en, c.name_ar, c.name_en,
    a.postal, a.add_no, a.notes, a.is_def
FROM (
    VALUES
        ('20000000-0000-4000-8000-000000000101'::uuid, 'riyadh', 'home', 46.6753, 24.7136,
         'RRRD2929', '4218', 'شارع العليا العام', 'Olaya Street',
         'العليا', 'Al Olaya', '12214', '7103', 'الاتصال عند الوصول للبوابة الرئيسية', true),
        ('20000000-0000-4000-8000-000000000102'::uuid, 'jeddah', 'work', 39.1650, 21.5520,
         'JEDA4112', '1904', 'طريق الأمير سلطان', 'Prince Sultan Road',
         'الروضة', 'Al Rawdah', '23435', '6421', 'الاستقبال في الدور الأرضي', false),
        ('20000000-0000-4000-8000-000000000103'::uuid, 'dammam', 'family', 50.0950, 26.4320,
         'DMMB1804', '3312', 'طريق الخليج', 'Al Khaleej Road',
         'الشاطئ الغربي', 'Al Shati Al Gharbi', '32241', '8290', 'ترك الطلب عند الباب مع رمز التحقق', false)
) AS a(id, city_slug, label, lng, lat, short_addr, bldg, street_ar, street_en, dist_ar, dist_en, postal, add_no, notes, is_def)
JOIN public.cities c ON c.slug = a.city_slug
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Merchants, Branches & Merchant Members (Riyadh, Jeddah, Dammam)
-- -----------------------------------------------------------------------------
INSERT INTO public.merchants (
    id, owner_id, slug, name_ar, name_en, description_ar, description_en,
    merchant_type, cr_number, vat_registration_number, default_commission_pct, is_verified, is_active
)
VALUES
    ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000201', 'al-bait-al-najdi',
     'البيت النجدي', 'Al Bait Al Najdi',
     'مأكولات سعودية أصيلة وكبسة ومشويات طازجة', 'Authentic Saudi Najdi cuisine, Kabsa & fresh grills',
     'restaurant', '1010550101', '310123456700003', 18.00, true, true),

    ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000202', 'marsa-jeddah-seafood',
     'مرسى جدة للمأكولات البحرية', 'Marsa Jeddah Seafood',
     'أسماك البحر الأحمر الطازجة والمشويات البحرية', 'Fresh Red Sea fish and coastal grills',
     'restaurant', '4030550202', '310234567800003', 18.00, true, true),

    ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000203', 'sharqiyah-grill',
     'مشويات الشرقية', 'Sharqiyah Grill',
     'مشويات عربية وشاورما على الفحم', 'Charcoal Arabic grills and shawarma',
     'restaurant', '2050550303', '310345678900003', 17.50, true, true),

    ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000201', 'al-deerah-baqala',
     'بقالة الديرة', 'Al Deerah Baqala',
     'بقالة سريعة لاحتياجات المنزل اليومية خلال دقائق', 'Quick neighborhood baqala & daily essentials',
     'grocery', '1010660104', '310456789000003', 12.00, true, true),

    ('30000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000203', 'al-khaleej-mart',
     'تموينات الخليج', 'Al Khaleej Mart',
     'مواد غذائية ومشروبات ومنتجات ألبان طازجة', 'Groceries, beverages, and fresh dairy products',
     'grocery', '2050660205', '310567890100003', 12.00, true, true),

    ('30000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000201', 'al-shifa-pharmacy',
     'صيدلية الشفاء', 'Al Shifa Pharmacy',
     'مستلزمات صحية وعناية يومية وفيتامينات معتمدة', 'Health essentials, skincare & certified vitamins',
     'pharmacy', '1010770106', '310678901200003', 14.00, true, true),

    ('30000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000202', 'qaf-specialty-roastery',
     'محمصة قاف المختصة', 'Qaf Specialty Roastery',
     'قهوة مختصة محمصة محلياً ومشروبات باردة وساخنة', 'Locally roasted specialty coffee & cold brews',
     'coffee', '1010880107', '310789012300003', 16.00, true, true),

    ('30000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000203', 'sanabel-bakery',
     'مخبز سنابل الحرفي', 'Sanabel Artisanal Bakery',
     'مخبوزات طازجة يومياً، كرواسون وحلويات التمر', 'Fresh daily pastries, croissants & date cakes',
     'bakery', '2050990108', '310890123400003', 16.00, true, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.merchant_branches (
    id, merchant_id, city_id, name_ar, name_en, phone_e164, location,
    address_line_ar, address_line_en, national_short_address,
    delivery_radius_meters, avg_prep_time_minutes, min_order_sar,
    base_delivery_fee_sar, free_delivery_threshold_sar, commission_pct,
    is_accepting_orders, is_active, rating_avg, rating_count
)
SELECT
    b.id, b.merchant_id, c.id, b.name_ar, b.name_en, b.phone,
    extensions.ST_SetSRID(extensions.ST_MakePoint(b.lng, b.lat), 4326)::extensions.geography,
    b.addr_ar, b.addr_en, b.short_addr,
    12000, b.prep_mins, b.min_order, b.base_fee, b.free_thresh, b.comm_pct,
    true, true, b.rating, b.r_count
FROM (
    VALUES
        ('31000000-0000-4000-8000-000000000001'::uuid, '30000000-0000-4000-8000-000000000001'::uuid, 'riyadh',
         'فرع العليا - الرياض', 'Al Olaya Branch - Riyadh', '+966114001001', 46.6790, 24.7080,
         'طريق الملك فهد، العليا، الرياض', 'King Fahd Rd, Al Olaya, Riyadh', 'RRRO1001',
         25, 30.00, 12.00, 120.00, 18.00, 4.80, 142),

        ('31000000-0000-4000-8000-000000000002'::uuid, '30000000-0000-4000-8000-000000000002'::uuid, 'jeddah',
         'فرع الروضة - جدة', 'Al Rawdah Branch - Jeddah', '+966126002001', 39.1620, 21.5450,
         'شارع صاري، الروضة، جدة', 'Sari St, Al Rawdah, Jeddah', 'JEDR2001',
         30, 40.00, 13.00, 150.00, 18.00, 4.70, 98),

        ('31000000-0000-4000-8000-000000000003'::uuid, '30000000-0000-4000-8000-000000000003'::uuid, 'dammam',
         'فرع الكورنيش - الدمام', 'Corniche Branch - Dammam', '+966138003001', 50.1020, 26.4380,
         'طريق الخليج، الشاطئ، الدمام', 'Al Khaleej Rd, Al Shati, Dammam', 'DMMC3001',
         22, 25.00, 10.00, 100.00, 17.50, 4.65, 115),

        ('31000000-0000-4000-8000-000000000004'::uuid, '30000000-0000-4000-8000-000000000004'::uuid, 'riyadh',
         'بقالة الديرة - السليمانية', 'Al Deerah Baqala - Sulaimaniyah', '+966114004001', 46.6710, 24.7210,
         'شارع التحلية، السليمانية، الرياض', 'Al Tahlia St, Al Sulaimaniyah, Riyadh', 'RRRS4001',
         10, 15.00, 7.00, 70.00, 12.00, 4.75, 210),

        ('31000000-0000-4000-8000-000000000005'::uuid, '30000000-0000-4000-8000-000000000005'::uuid, 'dammam',
         'تموينات الخليج - الدمام', 'Al Khaleej Mart - Dammam', '+966138005001', 50.0880, 26.4210,
         'شارع الملك سعود، الدمام', 'King Saud St, Dammam', 'DMMK5001',
         12, 20.00, 7.00, 75.00, 12.00, 4.60, 84),

        ('31000000-0000-4000-8000-000000000006'::uuid, '30000000-0000-4000-8000-000000000006'::uuid, 'riyadh',
         'صيدلية الشفاء - العليا', 'Al Shifa Pharmacy - Olaya', '+966114006001', 46.6820, 24.7150,
         'شارع العليا العام، الرياض', 'Olaya Main St, Riyadh', 'RRRP6001',
         12, 20.00, 9.00, 100.00, 14.00, 4.90, 176),

        ('31000000-0000-4000-8000-000000000007'::uuid, '30000000-0000-4000-8000-000000000006'::uuid, 'jeddah',
         'صيدلية الشفاء - جدة', 'Al Shifa Pharmacy - Jeddah', '+966126006002', 39.1700, 21.5580,
         'طريق الأمير سلطان، جدة', 'Prince Sultan Rd, Jeddah', 'JEDP6002',
         12, 20.00, 9.00, 100.00, 14.00, 4.85, 92),

        ('31000000-0000-4000-8000-000000000008'::uuid, '30000000-0000-4000-8000-000000000007'::uuid, 'riyadh',
         'قاف للقهوة - العليا', 'Qaf Roastery - Olaya', '+966114007001', 46.6730, 24.7190,
         'طريق الأمير محمد بن عبدالعزيز، الرياض', 'Prince Mohammed Bin Abdulaziz Rd, Riyadh', 'RRRQ7001',
         12, 15.00, 9.00, 80.00, 16.00, 4.92, 310),

        ('31000000-0000-4000-8000-000000000009'::uuid, '30000000-0000-4000-8000-000000000007'::uuid, 'jeddah',
         'قاف للقهوة - الشاطئ جدة', 'Qaf Roastery - Jeddah Shati', '+966126007002', 39.1580, 21.5610,
         'حي الشاطئ، جدة', 'Al Shati District, Jeddah', 'JEDQ7002',
         12, 15.00, 9.00, 80.00, 16.00, 4.88, 155),

        ('31000000-0000-4000-8000-000000000010'::uuid, '30000000-0000-4000-8000-000000000008'::uuid, 'dammam',
         'مخبز سنابل - الدمام', 'Sanabel Bakery - Dammam', '+966138008001', 50.1120, 26.4290,
         'شارع الأمير محمد بن فهد، الدمام', 'Prince Mohammed Bin Fahd St, Dammam', 'DMMS8001',
         15, 20.00, 8.00, 75.00, 16.00, 4.82, 128),

        ('31000000-0000-4000-8000-000000000011'::uuid, '30000000-0000-4000-8000-000000000008'::uuid, 'riyadh',
         'مخبز سنابل - الرياض', 'Sanabel Bakery - Riyadh', '+966114008002', 46.6850, 24.7110,
         'حي الورود، الرياض', 'Al Wurud District, Riyadh', 'RRRS8002',
         15, 20.00, 9.00, 80.00, 16.00, 4.79, 104)
) AS b(id, merchant_id, city_slug, name_ar, name_en, phone, lng, lat, addr_ar, addr_en, short_addr, prep_mins, min_order, base_fee, free_thresh, comm_pct, rating, r_count)
JOIN public.cities c ON c.slug = b.city_slug
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.merchant_members (merchant_id, user_id, member_role, is_active)
SELECT id, owner_id, 'owner'::public.merchant_member_role, true
FROM public.merchants
WHERE id BETWEEN '30000000-0000-4000-8000-000000000001'::uuid AND '30000000-0000-4000-8000-000000000008'::uuid
ON CONFLICT (merchant_id, user_id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. Bilingual Menu Categories & Menu Items with SFDA Calorie Disclosures
-- -----------------------------------------------------------------------------
INSERT INTO public.menu_categories (id, branch_id, name_ar, name_en, sort_order, is_active)
VALUES
    -- Riyadh: Al Bait Al Najdi
    ('32000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', 'الأطباق الرئيسية', 'Main Dishes', 1, true),
    ('32000000-0000-4000-8000-000000000002', '31000000-0000-4000-8000-000000000001', 'المشروبات', 'Beverages', 2, true),
    -- Jeddah: Marsa Jeddah Seafood
    ('32000000-0000-4000-8000-000000000003', '31000000-0000-4000-8000-000000000002', 'الأسماك والمشويات', 'Fresh Fish & Grills', 1, true),
    ('32000000-0000-4000-8000-000000000004', '31000000-0000-4000-8000-000000000002', 'المقبلات', 'Appetizers', 2, true),
    -- Dammam: Sharqiyah Grill
    ('32000000-0000-4000-8000-000000000005', '31000000-0000-4000-8000-000000000003', 'مشويات الفحم', 'Charcoal Grills', 1, true),
    -- Baqala / Grocery (Riyadh & Dammam)
    ('32000000-0000-4000-8000-000000000006', '31000000-0000-4000-8000-000000000004', 'المياه والألبان', 'Water & Dairy', 1, true),
    ('32000000-0000-4000-8000-000000000007', '31000000-0000-4000-8000-000000000004', 'التمور والتموينات', 'Dates & Pantry', 2, true),
    ('32000000-0000-4000-8000-000000000008', '31000000-0000-4000-8000-000000000005', 'المشروبات والوجبات الخفيفة', 'Drinks & Snacks', 1, true),
    -- Pharmacy (Riyadh & Jeddah)
    ('32000000-0000-4000-8000-000000000009', '31000000-0000-4000-8000-000000000006', 'الأدوية والفيتامينات', 'OTC & Vitamins', 1, true),
    ('32000000-0000-4000-8000-000000000010', '31000000-0000-4000-8000-000000000007', 'العناية بالبشرة', 'Skincare & Sun Protection', 1, true),
    -- Coffee (Riyadh & Jeddah)
    ('32000000-0000-4000-8000-000000000011', '31000000-0000-4000-8000-000000000008', 'القهوة المختصة', 'Specialty Coffee', 1, true),
    ('32000000-0000-4000-8000-000000000012', '31000000-0000-4000-8000-000000000009', 'القهوة الباردة', 'Iced Coffee', 1, true),
    -- Bakery (Dammam & Riyadh)
    ('32000000-0000-4000-8000-000000000013', '31000000-0000-4000-8000-000000000010', 'المخبوزات والحلويات', 'Pastries & Cakes', 1, true),
    ('32000000-0000-4000-8000-000000000014', '31000000-0000-4000-8000-000000000011', 'الكرواسون والخبز الطازج', 'Croissants & Fresh Bread', 1, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.menu_items (
    id, branch_id, category_id, sku, name_ar, name_en, description_ar, description_en,
    price_sar, calories, allergens, is_taxable, prep_time_minutes, sort_order, is_available, is_active
)
VALUES
    -- Al Bait Al Najdi (Riyadh)
    ('33000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001',
     'BNJ-KABSA-01', 'كبسة لحم نعيمي', 'Naimi Lamb Kabsa',
     'أرز بسمتي مبهر مع لحم نعيمي محمر ومكسرات وزبيب', 'Spiced basmati rice with roasted Naimi lamb, nuts & raisins',
     78.00, 1180, ARRAY['nuts'], true, 25, 1, true, true),

    ('33000000-0000-4000-8000-000000000002', '31000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000001',
     'BNJ-SHAW-02', 'شاورما عربي دجاج', 'Chicken Arabi Shawarma',
     'وجبة شاورما دجاج مقطعة مع بطاطس وثوم ومخلل', 'Sliced chicken shawarma meal with fries, garlic sauce & pickles',
     34.00, 690, ARRAY['gluten','sesame','dairy'], true, 15, 2, true, true),

    ('33000000-0000-4000-8000-000000000003', '31000000-0000-4000-8000-000000000001', '32000000-0000-4000-8000-000000000002',
     'BNJ-LABN-03', 'لبن طازج بالنعناع', 'Fresh Mint Laban',
     'لبن سعودي بارد بالنعناع الطازج 350 مل', 'Chilled Saudi laban with fresh mint 350ml',
     9.00, 140, ARRAY['dairy'], true, 5, 1, true, true),

    -- Marsa Jeddah Seafood (Jeddah)
    ('33000000-0000-4000-8000-000000000004', '31000000-0000-4000-8000-000000000002', '32000000-0000-4000-8000-000000000003',
     'MRJ-NAJL-01', 'سمك ناجل مشوي مع أرز صيادية', 'Grilled Najil Fish with Sayadiyah Rice',
     'سمك ناجل البحر الأحمر مشوي بالأعشاب وأرز الصيادية', 'Herb-grilled Red Sea Najil fish served with Sayadiyah rice',
     96.00, 840, ARRAY['fish'], true, 30, 1, true, true),

    ('33000000-0000-4000-8000-000000000005', '31000000-0000-4000-8000-000000000002', '32000000-0000-4000-8000-000000000004',
     'MRJ-TAH-02', 'سلطة طحينة وحمر', 'Tahini & Tamarind Dip',
     'طحينة سمسم مع صوص الحمر الجداوي', 'Sesame tahini with Jeddah tamarind sauce',
     16.00, 260, ARRAY['sesame'], true, 8, 1, true, true),

    -- Sharqiyah Grill (Dammam)
    ('33000000-0000-4000-8000-000000000006', '31000000-0000-4000-8000-000000000003', '32000000-0000-4000-8000-000000000005',
     'SHQ-MIX-01', 'مشاوي مشكلة على الفحم', 'Mixed Charcoal Grill Platter',
     'أوصال لحم، شيش طاووق، وكباب مشوي مع خبز محمص', 'Lamb tikka, shish tawook & kebab with toasted flatbread',
     68.00, 920, ARRAY['gluten','sesame'], true, 22, 1, true, true),

    -- Al Deerah Baqala (Riyadh Grocery)
    ('33000000-0000-4000-8000-000000000007', '31000000-0000-4000-8000-000000000004', '32000000-0000-4000-8000-000000000006',
     'BAQ-WTR-01', 'مياه نوفا 330 مل (كرتون 12)', 'Nova Water 330ml (12 Pack)',
     'مياه شرب معبأة قليلة الصوديوم', 'Low-sodium bottled drinking water 12x330ml',
     14.00, 0, '{}', true, 5, 1, true, true),

    ('33000000-0000-4000-8000-000000000008', '31000000-0000-4000-8000-000000000004', '32000000-0000-4000-8000-000000000006',
     'BAQ-MLK-02', 'حليب المراعي طازج كامل الدسم 2 لتر', 'Almarai Fresh Full Fat Milk 2L',
     'حليب طازج مبستر 2 لتر', 'Pasteurized fresh cow milk 2 liters',
     13.50, 1240, ARRAY['dairy'], true, 5, 2, true, true),

    ('33000000-0000-4000-8000-000000000009', '31000000-0000-4000-8000-000000000004', '32000000-0000-4000-8000-000000000007',
     'BAQ-DAT-03', 'تمر خلاص القصيم الفاخر 1 كجم', 'Premium Qassim Khalas Dates 1kg',
     'تمور خلاص مختارة مكنوزة 1 كجم', 'Selected packed Qassim Khalas dates 1kg',
     42.00, 2820, '{}', true, 5, 1, true, true),

    -- Al Khaleej Mart (Dammam Grocery)
    ('33000000-0000-4000-8000-000000000010', '31000000-0000-4000-8000-000000000005', '32000000-0000-4000-8000-000000000008',
     'KHM-JCE-01', 'عصير ربيع برتقال 1 لتر', 'Rabea Orange Juice 1L',
     'عصير برتقال معبأ 1 لتر', 'Packaged orange juice 1 liter',
     11.00, 450, '{}', true, 5, 1, true, true),

    -- Al Shifa Pharmacy (Riyadh & Jeddah)
    ('33000000-0000-4000-8000-000000000011', '31000000-0000-4000-8000-000000000006', '32000000-0000-4000-8000-000000000009',
     'PHR-FEV-01', 'فيفادول إكسترا 24 قرص', 'Fevadol Extra 24 Tablets',
     'مسكن للألم وخافض للحرارة بدون وصفة', 'OTC pain reliever and fever reducer 24 tablets',
     12.50, NULL, '{}', false, 10, 1, true, true),

    ('33000000-0000-4000-8000-000000000012', '31000000-0000-4000-8000-000000000006', '32000000-0000-4000-8000-000000000009',
     'PHR-VIT-02', 'فيتامين د3 5000 وحدة - 60 كبسولة', 'Vitamin D3 5000 IU (60 Softgels)',
     'مكمل غذائي لدعم صحة العظام والمناعة', 'Dietary supplement for bone and immune health',
     68.00, NULL, '{}', true, 10, 2, true, true),

    ('33000000-0000-4000-8000-000000000013', '31000000-0000-4000-8000-000000000007', '32000000-0000-4000-8000-000000000010',
     'PHR-SUN-03', 'واقي شمس ألترا لايت +50', 'Ultra-Light Sunscreen Fluid SPF 50+',
     'حماية عالية من أشعة الشمس للبشرة الحساسة', 'High UV protection fluid for sensitive skin 50ml',
     115.00, NULL, '{}', true, 10, 1, true, true),

    -- Qaf Specialty Roastery (Riyadh & Jeddah)
    ('33000000-0000-4000-8000-000000000014', '31000000-0000-4000-8000-000000000008', '32000000-0000-4000-8000-000000000011',
     'QAF-FW-01', 'فلات وايت مختص', 'Specialty Flat White',
     'إسبريسو مزدوج بحمصة إثيوبية مع حليب مبخر ناعم', 'Double Ethiopian espresso with velvety micro-foam milk',
     19.00, 130, ARRAY['dairy'], true, 8, 1, true, true),

    ('33000000-0000-4000-8000-000000000015', '31000000-0000-4000-8000-000000000009', '32000000-0000-4000-8000-000000000012',
     'QAF-SPN-02', 'آيس سبانش لاتيه', 'Iced Spanish Latte',
     'إسبريسو مختص بارد مع حليب مكثف محلى', 'Chilled specialty espresso with sweetened condensed milk',
     24.00, 240, ARRAY['dairy'], true, 8, 1, true, true),

    -- Sanabel Artisanal Bakery (Dammam & Riyadh)
    ('33000000-0000-4000-8000-000000000016', '31000000-0000-4000-8000-000000000010', '32000000-0000-4000-8000-000000000013',
     'SNB-DAT-01', 'كيكة التمر بالكراميل المملح', 'Salted Caramel Date Cake',
     'كيكة تمر دافئة بصوص الكراميل المملح', 'Warm Saudi date cake drizzled with salted caramel sauce',
     28.00, 460, ARRAY['gluten','dairy','eggs'], true, 10, 1, true, true),

    ('33000000-0000-4000-8000-000000000017', '31000000-0000-4000-8000-000000000011', '32000000-0000-4000-8000-000000000014',
     'SNB-CRS-02', 'كرواسون زعتر وجبنة عكاوي', 'Zaatar & Akkawi Croissant',
     'كرواسون زبدة مقرمش محشو بالجبنة والزعتر البري', 'Flaky butter croissant stuffed with Akkawi cheese & wild zaatar',
     17.00, 380, ARRAY['gluten','dairy','sesame'], true, 8, 1, true, true)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. Modifier Groups, Item Links & Options
-- -----------------------------------------------------------------------------
INSERT INTO public.modifier_groups (
    id, branch_id, name_ar, name_en, selection_type, min_selections, max_selections, sort_order, is_active
)
VALUES
    ('34000000-0000-4000-8000-000000000001', '31000000-0000-4000-8000-000000000001',
     'نوع الأرز', 'Rice Selection', 'single', 1, 1, 1, true),
    ('34000000-0000-4000-8000-000000000002', '31000000-0000-4000-8000-000000000001',
     'الإضافات الجانبية', 'Extra Sides & Sauces', 'multiple', 0, 3, 2, true),
    ('34000000-0000-4000-8000-000000000003', '31000000-0000-4000-8000-000000000008',
     'نوع الحليب', 'Milk Choice', 'single', 1, 1, 1, true),
    ('34000000-0000-4000-8000-000000000004', '31000000-0000-4000-8000-000000000008',
     'إضافات القهوة', 'Coffee Add-ons', 'multiple', 0, 2, 2, true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.menu_item_modifier_groups (menu_item_id, modifier_group_id, sort_order)
VALUES
    ('33000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000001', 1),
    ('33000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000002', 2),
    ('33000000-0000-4000-8000-000000000002', '34000000-0000-4000-8000-000000000002', 1),
    ('33000000-0000-4000-8000-000000000014', '34000000-0000-4000-8000-000000000003', 1),
    ('33000000-0000-4000-8000-000000000014', '34000000-0000-4000-8000-000000000004', 2)
ON CONFLICT (menu_item_id, modifier_group_id) DO NOTHING;

INSERT INTO public.modifier_options (
    id, modifier_group_id, name_ar, name_en, price_delta_sar, calories, is_default, is_available, sort_order
)
VALUES
    -- Rice Selection (for Naimi Lamb Kabsa)
    ('35000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000001', 'أرز بشاور', 'Peshawari Basmati Rice', 0.00, 0, true, true, 1),
    ('35000000-0000-4000-8000-000000000002', '34000000-0000-4000-8000-000000000001', 'أرز مزة شعبي', 'Sella Mazza Rice', 0.00, 40, false, true, 2),
    -- Extra Sides & Sauces
    ('35000000-0000-4000-8000-000000000003', '34000000-0000-4000-8000-000000000002', 'سلطة دقوس حارة', 'Spicy Daqoos Salsa', 4.00, 45, false, true, 1),
    ('35000000-0000-4000-8000-000000000004', '34000000-0000-4000-8000-000000000002', 'صوص ثوم إضافي', 'Extra Garlic Sauce', 3.00, 110, false, true, 2),
    ('35000000-0000-4000-8000-000000000005', '34000000-0000-4000-8000-000000000002', 'قرصان نجدية إضافي', 'Extra Najdi Qursan', 9.00, 210, false, true, 3),
    -- Milk Choice (for Specialty Flat White)
    ('35000000-0000-4000-8000-000000000006', '34000000-0000-4000-8000-000000000003', 'حليب طازج كامل الدسم', 'Whole Fresh Milk', 0.00, 0, true, true, 1),
    ('35000000-0000-4000-8000-000000000007', '34000000-0000-4000-8000-000000000003', 'حليب شوفان', 'Oat Milk', 5.00, 20, false, true, 2),
    -- Coffee Add-ons
    ('35000000-0000-4000-8000-000000000008', '34000000-0000-4000-8000-000000000004', 'شوت إسبريسو إضافي', 'Extra Espresso Shot', 6.00, 5, false, true, 1),
    ('35000000-0000-4000-8000-000000000009', '34000000-0000-4000-8000-000000000004', 'سيروب فانيلا مدغشقر', 'Madagascar Vanilla Syrup', 4.00, 60, false, true, 2)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6. Promotional Codes (أكواد الخصم التجريبية)
-- -----------------------------------------------------------------------------
INSERT INTO public.promo_codes (
    id, code, title_ar, title_en, discount_type, discount_value, max_discount_sar,
    min_order_sar, city_id, merchant_id, max_total_uses, max_uses_per_user,
    valid_from, valid_until, is_active
)
VALUES
    ('40000000-0000-4000-8000-000000000001', 'BANLIS15',
     'خصم 15% على طلبك من بانليس', '15% Off Your Banlis Order',
     'percentage', 15.00, 25.00, 40.00, NULL, NULL, 5000, 3,
     now() - interval '1 day', now() + interval '365 days', true),

    ('40000000-0000-4000-8000-000000000002', 'FREEDEL',
     'توصيل مجاني لجميع الطلبات فوق 35 ريال', 'Free Delivery on Orders Over 35 SAR',
     'free_delivery', 0.00, 20.00, 35.00, NULL, NULL, 10000, 5,
     now() - interval '1 day', now() + interval '365 days', true),

    ('40000000-0000-4000-8000-000000000003', 'AHLAN10',
     'خصم ترحيبي 10% لأول طلب', '10% Welcome Discount',
     'percentage', 10.00, 20.00, 25.00, NULL, NULL, NULL, 1,
     now() - interval '1 day', now() + interval '365 days', true)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.promo_codes (
    id, code, title_ar, title_en, discount_type, discount_value, max_discount_sar,
    min_order_sar, city_id, merchant_id, max_total_uses, max_uses_per_user,
    valid_from, valid_until, is_active
)
SELECT
    '40000000-0000-4000-8000-000000000004'::uuid,
    'RIYADH20',
    'خصم 20 ريال في الرياض',
    '20 SAR Off in Riyadh',
    'fixed_sar',
    20.00,
    NULL,
    75.00,
    c.id,
    NULL,
    2000,
    2,
    now() - interval '1 day',
    now() + interval '180 days',
    true
FROM public.cities c
WHERE c.slug = 'riyadh'
ON CONFLICT (code) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 7. Sample Ready-to-Checkout Demo Cart for End-to-End RPC Testing
-- -----------------------------------------------------------------------------
INSERT INTO public.carts (id, customer_id, branch_id, delivery_address_id, notes)
VALUES (
    '50000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000101',
    '31000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000101',
    'بدون بصل إضافي مع الشاورما'
)
ON CONFLICT (customer_id, branch_id) DO NOTHING;

INSERT INTO public.cart_items (id, cart_id, menu_item_id, quantity, special_instructions)
SELECT
    '51000000-0000-4000-8000-000000000001'::uuid,
    c.id,
    '33000000-0000-4000-8000-000000000001'::uuid,
    1,
    'تحمير إضافي للحم'
FROM public.carts c
WHERE c.id = '50000000-0000-4000-8000-000000000001'::uuid
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.cart_items (id, cart_id, menu_item_id, quantity)
SELECT
    '51000000-0000-4000-8000-000000000002'::uuid,
    c.id,
    '33000000-0000-4000-8000-000000000003'::uuid,
    2
FROM public.carts c
WHERE c.id = '50000000-0000-4000-8000-000000000001'::uuid
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.cart_item_modifiers (cart_item_id, modifier_option_id, quantity)
SELECT
    ci.id,
    v.opt_id,
    1
FROM public.cart_items ci
JOIN (
    VALUES
        ('51000000-0000-4000-8000-000000000001'::uuid, '35000000-0000-4000-8000-000000000001'::uuid),
        ('51000000-0000-4000-8000-000000000001'::uuid, '35000000-0000-4000-8000-000000000003'::uuid)
) AS v(item_id, opt_id) ON v.item_id = ci.id
ON CONFLICT (cart_item_id, modifier_option_id) DO NOTHING;

COMMIT;
