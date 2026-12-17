-- =============================================================================
-- Banlis (بانليس) — Core Platform Database Schema (Migration 0001)
-- Target: Supabase (PostgreSQL 15+ with PostGIS, pgcrypto, Auth, Realtime)
-- Market: Kingdom of Saudi Arabia (KSA) | Currency: SAR | VAT: 15% | TZ: Asia/Riyadh
-- OTECH Development SOP v1.0 — Stage 1: Database Architecture & Core Schema
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0. Schemas & Extensions (الملحقات الأساسية)
-- -----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS extensions;
SET search_path = public, extensions;

CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

-- -----------------------------------------------------------------------------
-- 0.1 Enumerated Types (الأنواع المُعرّفة)
-- -----------------------------------------------------------------------------
DO $$ BEGIN
    CREATE TYPE public.user_role AS ENUM (
        'customer',
        'merchant_owner',
        'merchant_staff',
        'rider',
        'admin'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.preferred_lang AS ENUM ('ar', 'en');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.merchant_type AS ENUM (
        'restaurant',
        'grocery',
        'pharmacy',
        'bakery',
        'coffee',
        'sweets',
        'essentials'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.merchant_member_role AS ENUM ('owner', 'manager', 'staff');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.modifier_selection_type AS ENUM ('single', 'multiple');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.order_status AS ENUM (
        'pending_payment',
        'placed',
        'accepted',
        'preparing',
        'ready_for_pickup',
        'picked_up',
        'arriving',
        'delivered',
        'cancelled',
        'refunded'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.payment_method_type AS ENUM (
        'mada',
        'apple_pay',
        'stc_pay',
        'card',
        'cod',
        'wallet'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.payment_status_type AS ENUM (
        'pending',
        'authorized',
        'captured',
        'failed',
        'cancelled',
        'refunded',
        'partially_refunded'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.rider_vehicle_type AS ENUM (
        'motorcycle',
        'car',
        'bicycle',
        'van'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.rider_kyc_status AS ENUM (
        'pending',
        'under_review',
        'approved',
        'rejected',
        'suspended'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.rider_availability AS ENUM ('offline', 'online', 'busy');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.delivery_status AS ENUM (
        'pending_assignment',
        'offered',
        'accepted',
        'arrived_at_merchant',
        'picked_up',
        'en_route',
        'arrived_at_customer',
        'delivered',
        'rejected',
        'cancelled',
        'expired',
        'failed'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.wallet_tx_type AS ENUM (
        'topup',
        'payment',
        'refund',
        'cashback',
        'adjustment',
        'rider_payout',
        'withdrawal'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.promo_discount_type AS ENUM (
        'percentage',
        'fixed_sar',
        'free_delivery'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE public.zatca_clearance_status AS ENUM (
        'pending',
        'reported',
        'cleared',
        'failed',
        'not_required'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- -----------------------------------------------------------------------------
-- 0.2 Utility Trigger Function: updated_at (تحديث الطابع الزمني تلقائياً)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

-- =============================================================================
-- 1. Users & Roles (المستخدمون والأدوار)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
    id                  uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role                public.user_role NOT NULL DEFAULT 'customer',
    full_name_ar        text,
    full_name_en        text,
    phone_e164          text UNIQUE,
    email               text,
    avatar_url          text,
    preferred_language  public.preferred_lang NOT NULL DEFAULT 'ar',
    is_active           boolean NOT NULL DEFAULT true,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_profiles_ksa_phone_e164 CHECK (
        phone_e164 IS NULL OR phone_e164 ~ '^\+966[15][0-9]{8}$'
    ),
    CONSTRAINT chk_profiles_name_present CHECK (
        COALESCE(
            NULLIF(trim(full_name_ar), ''),
            NULLIF(trim(full_name_en), ''),
            NULLIF(trim(email), ''),
            phone_e164
        ) IS NOT NULL
    )
);

COMMENT ON TABLE public.profiles IS 'User profiles linked to auth.users | ملفات المستخدمين المرتبطة بالمصادقة';
COMMENT ON COLUMN public.profiles.role IS 'Application role (customer, merchant_owner, merchant_staff, rider, admin) | دور المستخدم في المنصة';
COMMENT ON COLUMN public.profiles.phone_e164 IS 'Saudi E.164 phone (+9665xxxxxxxx) | رقم الجوال السعودي بصيغة E.164';
COMMENT ON COLUMN public.profiles.preferred_language IS 'Preferred UI language (ar/en) | اللغة المفضلة للواجهة';

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON public.profiles(phone_e164) WHERE phone_e164 IS NOT NULL;

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent non-admin users from self-escalating role or reactivating suspended accounts
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_jwt_role text := current_setting('request.jwt.claim.role', true);
    v_is_admin boolean;
BEGIN
    IF v_jwt_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
        RETURN NEW;
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true
    ) INTO v_is_admin;

    IF NOT COALESCE(v_is_admin, false) THEN
        IF NEW.role IS DISTINCT FROM OLD.role THEN
            RAISE EXCEPTION 'Only administrators can change user roles';
        END IF;
        IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
            RAISE EXCEPTION 'Only administrators can change account active status';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_guard_escalation ON public.profiles;
CREATE TRIGGER trg_profiles_guard_escalation
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

-- =============================================================================
-- 2. Saudi Addresses & Delivery Zones (العناوين الوطنية ونطاقات التوصيل)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.cities (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug              text NOT NULL UNIQUE,
    name_ar           text NOT NULL,
    name_en           text NOT NULL,
    region_ar         text NOT NULL,
    region_en         text NOT NULL,
    center_location   extensions.geography(Point, 4326) NOT NULL,
    default_vat_rate  numeric(5,4) NOT NULL DEFAULT 0.1500 CHECK (default_vat_rate >= 0 AND default_vat_rate <= 1),
    currency_code     char(3) NOT NULL DEFAULT 'SAR',
    timezone          text NOT NULL DEFAULT 'Asia/Riyadh',
    is_active         boolean NOT NULL DEFAULT true,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.cities IS 'Supported KSA cities | المدن المدعومة في المملكة العربية السعودية';
COMMENT ON COLUMN public.cities.default_vat_rate IS 'Default KSA VAT rate (0.1500 = 15%) | نسبة ضريبة القيمة المضافة الافتراضية';

CREATE INDEX IF NOT EXISTS idx_cities_center_gist ON public.cities USING GIST (center_location);
CREATE INDEX IF NOT EXISTS idx_cities_active ON public.cities(is_active) WHERE is_active = true;

DROP TRIGGER IF EXISTS trg_cities_updated_at ON public.cities;
CREATE TRIGGER trg_cities_updated_at
    BEFORE UPDATE ON public.cities
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.delivery_zones (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    city_id               uuid NOT NULL REFERENCES public.cities(id) ON DELETE CASCADE,
    code                  text NOT NULL UNIQUE,
    name_ar               text NOT NULL,
    name_en               text NOT NULL,
    boundary              extensions.geography(Polygon, 4326) NOT NULL,
    base_delivery_fee_sar numeric(10,2) NOT NULL DEFAULT 12.00 CHECK (base_delivery_fee_sar >= 0),
    per_km_fee_sar        numeric(10,2) NOT NULL DEFAULT 1.50 CHECK (per_km_fee_sar >= 0),
    surge_multiplier      numeric(4,2) NOT NULL DEFAULT 1.00 CHECK (surge_multiplier >= 1.00),
    is_active             boolean NOT NULL DEFAULT true,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.delivery_zones IS 'Geo-fenced delivery polygons per city | نطاقات التوصيل الجغرافية لكل مدينة';

CREATE INDEX IF NOT EXISTS idx_delivery_zones_city ON public.delivery_zones(city_id);
CREATE INDEX IF NOT EXISTS idx_delivery_zones_boundary_gist ON public.delivery_zones USING GIST (boundary);

DROP TRIGGER IF EXISTS trg_delivery_zones_updated_at ON public.delivery_zones;
CREATE TRIGGER trg_delivery_zones_updated_at
    BEFORE UPDATE ON public.delivery_zones
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.user_addresses (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id               uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    city_id               uuid REFERENCES public.cities(id) ON DELETE SET NULL,
    label                 text NOT NULL DEFAULT 'home',
    recipient_name        text,
    recipient_phone_e164  text,
    location              extensions.geography(Point, 4326) NOT NULL,
    -- Saudi National Address (العنوان الوطني السعودي)
    short_address         text,
    building_number       varchar(10),
    street_name_ar        text,
    street_name_en        text,
    district_ar           text,
    district_en           text,
    city_name_ar          text,
    city_name_en          text,
    postal_code           char(5),
    additional_number     varchar(10),
    unit_number           text,
    floor_number          text,
    delivery_instructions text,
    is_default            boolean NOT NULL DEFAULT false,
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_user_addr_phone_e164 CHECK (
        recipient_phone_e164 IS NULL OR recipient_phone_e164 ~ '^\+966[15][0-9]{8}$'
    ),
    CONSTRAINT chk_user_addr_short_address CHECK (
        short_address IS NULL OR short_address ~ '^[A-Z]{4}[0-9]{4}$'
    ),
    CONSTRAINT chk_user_addr_postal_code CHECK (
        postal_code IS NULL OR postal_code ~ '^[0-9]{5}$'
    ),
    CONSTRAINT chk_user_addr_building_no CHECK (
        building_number IS NULL OR building_number ~ '^[0-9]{1,10}$'
    ),
    CONSTRAINT chk_user_addr_additional_no CHECK (
        additional_number IS NULL OR additional_number ~ '^[0-9]{1,10}$'
    )
);

COMMENT ON TABLE public.user_addresses IS 'Customer delivery addresses with Saudi National Address fields | عناوين العملاء شاملة حقول العنوان الوطني السعودي';
COMMENT ON COLUMN public.user_addresses.short_address IS 'SPL Saudi National Short Address (4 letters + 4 digits, e.g. RRRD2929) | العنوان المختصر السعودي';

CREATE INDEX IF NOT EXISTS idx_user_addresses_user ON public.user_addresses(user_id);
CREATE INDEX IF NOT EXISTS idx_user_addresses_location_gist ON public.user_addresses USING GIST (location);
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_addresses_single_default
    ON public.user_addresses(user_id) WHERE is_default = true;

DROP TRIGGER IF EXISTS trg_user_addresses_updated_at ON public.user_addresses;
CREATE TRIGGER trg_user_addresses_updated_at
    BEFORE UPDATE ON public.user_addresses
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Seed primary KSA cities (Riyadh, Jeddah, Dammam)
INSERT INTO public.cities (slug, name_ar, name_en, region_ar, region_en, center_location)
VALUES
    ('riyadh', 'الرياض', 'Riyadh', 'منطقة الرياض', 'Riyadh Province',
     extensions.ST_SetSRID(extensions.ST_MakePoint(46.6753, 24.7136), 4326)::extensions.geography),
    ('jeddah', 'جدة', 'Jeddah', 'منطقة مكة المكرمة', 'Makkah Province',
     extensions.ST_SetSRID(extensions.ST_MakePoint(39.1925, 21.4858), 4326)::extensions.geography),
    ('dammam', 'الدمام', 'Dammam', 'المنطقة الشرقية', 'Eastern Province',
     extensions.ST_SetSRID(extensions.ST_MakePoint(50.0888, 26.4207), 4326)::extensions.geography)
ON CONFLICT (slug) DO NOTHING;

-- Seed initial core delivery zones for Riyadh, Jeddah, Dammam
INSERT INTO public.delivery_zones (city_id, code, name_ar, name_en, boundary, base_delivery_fee_sar, per_km_fee_sar)
SELECT c.id, z.code, z.name_ar, z.name_en,
       extensions.ST_GeogFromText(z.wkt), z.base_fee, z.per_km
FROM (
    VALUES
        ('riyadh', 'RUH-CENTRAL', 'وسط وشمال الرياض', 'Central & North Riyadh',
         'POLYGON((46.55 24.60, 46.85 24.60, 46.85 24.88, 46.55 24.88, 46.55 24.60))', 12.00, 1.50),
        ('jeddah', 'JED-CENTRAL', 'وسط وشمال جدة', 'Central & North Jeddah',
         'POLYGON((39.08 21.40, 39.32 21.40, 39.32 21.72, 39.08 21.72, 39.08 21.40))', 12.00, 1.50),
        ('dammam', 'DMM-CENTRAL', 'الدمام والخبر المركزي', 'Central Dammam & Khobar',
         'POLYGON((49.95 26.24, 50.25 26.24, 50.25 26.52, 49.95 26.52, 49.95 26.24))', 10.00, 1.25)
) AS z(city_slug, code, name_ar, name_en, wkt, base_fee, per_km)
JOIN public.cities c ON c.slug = z.city_slug
ON CONFLICT (code) DO NOTHING;

-- =============================================================================
-- 3. Merchants, Branches & Menus (المتاجر والفروع وقوائم الطعام)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.merchants (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id                uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    slug                    text NOT NULL UNIQUE,
    name_ar                 text NOT NULL,
    name_en                 text NOT NULL,
    description_ar          text,
    description_en          text,
    merchant_type           public.merchant_type NOT NULL DEFAULT 'restaurant',
    logo_url                text,
    cover_url               text,
    cr_number               text,
    vat_registration_number text,
    default_commission_pct  numeric(5,2) NOT NULL DEFAULT 18.00 CHECK (default_commission_pct >= 0 AND default_commission_pct <= 100),
    is_verified             boolean NOT NULL DEFAULT false,
    is_active               boolean NOT NULL DEFAULT true,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_merchants_cr_number CHECK (
        cr_number IS NULL OR cr_number ~ '^[0-9]{10}$'
    ),
    CONSTRAINT chk_merchants_vat_number CHECK (
        vat_registration_number IS NULL OR vat_registration_number ~ '^3[0-9]{13}3$'
    )
);

COMMENT ON TABLE public.merchants IS 'Partner brands & stores (restaurants, groceries, pharmacies) | العلامات التجارية والمتاجر الشريكة';
COMMENT ON COLUMN public.merchants.cr_number IS 'Saudi Commercial Registration (10 digits) | رقم السجل التجاري';
COMMENT ON COLUMN public.merchants.vat_registration_number IS 'ZATCA 15-digit VAT registration number (3xxxxxxxxxxxxx3) | الرقم الضريبي لدى زاتكا';

CREATE INDEX IF NOT EXISTS idx_merchants_owner ON public.merchants(owner_id);
CREATE INDEX IF NOT EXISTS idx_merchants_type_active ON public.merchants(merchant_type, is_active);

DROP TRIGGER IF EXISTS trg_merchants_updated_at ON public.merchants;
CREATE TRIGGER trg_merchants_updated_at
    BEFORE UPDATE ON public.merchants
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.merchant_branches (
    id                          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id                 uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
    city_id                     uuid NOT NULL REFERENCES public.cities(id) ON DELETE RESTRICT,
    delivery_zone_id            uuid REFERENCES public.delivery_zones(id) ON DELETE SET NULL,
    name_ar                     text NOT NULL,
    name_en                     text NOT NULL,
    phone_e164                  text,
    location                    extensions.geography(Point, 4326) NOT NULL,
    address_line_ar             text NOT NULL,
    address_line_en             text NOT NULL,
    national_short_address      text,
    delivery_radius_meters      integer NOT NULL DEFAULT 8000 CHECK (delivery_radius_meters > 0 AND delivery_radius_meters <= 50000),
    opening_hours               jsonb NOT NULL DEFAULT '{
        "sun": [{"open": "09:00", "close": "23:59"}],
        "mon": [{"open": "09:00", "close": "23:59"}],
        "tue": [{"open": "09:00", "close": "23:59"}],
        "wed": [{"open": "09:00", "close": "23:59"}],
        "thu": [{"open": "09:00", "close": "01:00"}],
        "fri": [{"open": "13:00", "close": "01:00"}],
        "sat": [{"open": "09:00", "close": "23:59"}]
    }'::jsonb,
    avg_prep_time_minutes       integer NOT NULL DEFAULT 20 CHECK (avg_prep_time_minutes > 0),
    min_order_sar               numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (min_order_sar >= 0),
    base_delivery_fee_sar       numeric(10,2) NOT NULL DEFAULT 12.00 CHECK (base_delivery_fee_sar >= 0),
    free_delivery_threshold_sar numeric(10,2) CHECK (free_delivery_threshold_sar IS NULL OR free_delivery_threshold_sar >= 0),
    delivery_fee_rules          jsonb NOT NULL DEFAULT '{"tiers": [{"max_km": 3, "fee_sar": 9.00}, {"max_km": 7, "fee_sar": 14.00}, {"max_km": 12, "fee_sar": 19.00}]}'::jsonb,
    commission_pct              numeric(5,2) NOT NULL DEFAULT 18.00 CHECK (commission_pct >= 0 AND commission_pct <= 100),
    is_accepting_orders         boolean NOT NULL DEFAULT true,
    is_busy                     boolean NOT NULL DEFAULT false,
    is_active                   boolean NOT NULL DEFAULT true,
    rating_avg                  numeric(3,2) NOT NULL DEFAULT 0.00 CHECK (rating_avg >= 0 AND rating_avg <= 5),
    rating_count                integer NOT NULL DEFAULT 0 CHECK (rating_count >= 0),
    created_at                  timestamptz NOT NULL DEFAULT now(),
    updated_at                  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_branch_phone_e164 CHECK (
        phone_e164 IS NULL OR phone_e164 ~ '^\+966[15][0-9]{8}$'
    ),
    CONSTRAINT chk_branch_short_addr CHECK (
        national_short_address IS NULL OR national_short_address ~ '^[A-Z]{4}[0-9]{4}$'
    )
);

COMMENT ON TABLE public.merchant_branches IS 'Physical store/kitchen branches with geo coordinates & fee rules | فروع المتاجر والمطاعم مع الإحداثيات وقواعد التوصيل';

CREATE INDEX IF NOT EXISTS idx_branches_merchant ON public.merchant_branches(merchant_id);
CREATE INDEX IF NOT EXISTS idx_branches_city_active ON public.merchant_branches(city_id, is_active, is_accepting_orders);
CREATE INDEX IF NOT EXISTS idx_branches_location_gist ON public.merchant_branches USING GIST (location);

DROP TRIGGER IF EXISTS trg_merchant_branches_updated_at ON public.merchant_branches;
CREATE TRIGGER trg_merchant_branches_updated_at
    BEFORE UPDATE ON public.merchant_branches
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.merchant_members (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
    branch_id   uuid REFERENCES public.merchant_branches(id) ON DELETE CASCADE,
    user_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    member_role public.merchant_member_role NOT NULL DEFAULT 'staff',
    is_active   boolean NOT NULL DEFAULT true,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_merchant_members_user UNIQUE (merchant_id, user_id)
);

COMMENT ON TABLE public.merchant_members IS 'Authorized merchant owners and branch staff | ملاك وموظفو المتاجر المصرح لهم';

CREATE INDEX IF NOT EXISTS idx_merchant_members_user ON public.merchant_members(user_id) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_merchant_members_branch ON public.merchant_members(branch_id) WHERE branch_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_merchant_members_updated_at ON public.merchant_members;
CREATE TRIGGER trg_merchant_members_updated_at
    BEFORE UPDATE ON public.merchant_members
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.menu_categories (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id      uuid NOT NULL REFERENCES public.merchant_branches(id) ON DELETE CASCADE,
    name_ar        text NOT NULL,
    name_en        text NOT NULL,
    description_ar text,
    description_en text,
    sort_order     integer NOT NULL DEFAULT 0,
    is_active      boolean NOT NULL DEFAULT true,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.menu_categories IS 'Bilingual menu categories per branch | أقسام القائمة ثنائية اللغة لكل فرع';

CREATE INDEX IF NOT EXISTS idx_menu_categories_branch_order ON public.menu_categories(branch_id, sort_order) WHERE is_active = true;

DROP TRIGGER IF EXISTS trg_menu_categories_updated_at ON public.menu_categories;
CREATE TRIGGER trg_menu_categories_updated_at
    BEFORE UPDATE ON public.menu_categories
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.menu_items (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id            uuid NOT NULL REFERENCES public.merchant_branches(id) ON DELETE CASCADE,
    category_id          uuid NOT NULL REFERENCES public.menu_categories(id) ON DELETE CASCADE,
    sku                  text,
    name_ar              text NOT NULL,
    name_en              text NOT NULL,
    description_ar       text,
    description_en       text,
    image_url            text,
    price_sar            numeric(10,2) NOT NULL CHECK (price_sar >= 0),
    compare_at_price_sar numeric(10,2) CHECK (compare_at_price_sar IS NULL OR compare_at_price_sar >= 0),
    calories             integer CHECK (calories IS NULL OR calories >= 0),
    allergens            text[] NOT NULL DEFAULT '{}',
    is_taxable           boolean NOT NULL DEFAULT true,
    prep_time_minutes    integer CHECK (prep_time_minutes IS NULL OR prep_time_minutes > 0),
    sort_order           integer NOT NULL DEFAULT 0,
    is_available         boolean NOT NULL DEFAULT true,
    is_active            boolean NOT NULL DEFAULT true,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.menu_items IS 'Bilingual menu items with SAR pricing & SFDA calorie disclosure | أصناف القائمة بالريال السعودي والسعرات الحرارية';

CREATE INDEX IF NOT EXISTS idx_menu_items_branch_cat ON public.menu_items(branch_id, category_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_menu_items_name_ar_trgm ON public.menu_items USING GIN (name_ar extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_menu_items_name_en_trgm ON public.menu_items USING GIN (name_en extensions.gin_trgm_ops);

DROP TRIGGER IF EXISTS trg_menu_items_updated_at ON public.menu_items;
CREATE TRIGGER trg_menu_items_updated_at
    BEFORE UPDATE ON public.menu_items
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.modifier_groups (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    branch_id      uuid NOT NULL REFERENCES public.merchant_branches(id) ON DELETE CASCADE,
    name_ar        text NOT NULL,
    name_en        text NOT NULL,
    selection_type public.modifier_selection_type NOT NULL DEFAULT 'single',
    min_selections integer NOT NULL DEFAULT 0 CHECK (min_selections >= 0),
    max_selections integer NOT NULL DEFAULT 1 CHECK (max_selections >= 1),
    sort_order     integer NOT NULL DEFAULT 0,
    is_active      boolean NOT NULL DEFAULT true,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_modifier_group_bounds CHECK (max_selections >= min_selections),
    CONSTRAINT chk_modifier_single_max CHECK (selection_type <> 'single' OR max_selections = 1)
);

COMMENT ON TABLE public.modifier_groups IS 'Item customization groups with min/max bounds | مجموعات الإضافات والخيارات بحد أدنى وأقصى';

CREATE INDEX IF NOT EXISTS idx_modifier_groups_branch ON public.modifier_groups(branch_id);

DROP TRIGGER IF EXISTS trg_modifier_groups_updated_at ON public.modifier_groups;
CREATE TRIGGER trg_modifier_groups_updated_at
    BEFORE UPDATE ON public.modifier_groups
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.menu_item_modifier_groups (
    menu_item_id      uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
    modifier_group_id uuid NOT NULL REFERENCES public.modifier_groups(id) ON DELETE CASCADE,
    sort_order        integer NOT NULL DEFAULT 0,
    PRIMARY KEY (menu_item_id, modifier_group_id)
);

CREATE TABLE IF NOT EXISTS public.modifier_options (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    modifier_group_id uuid NOT NULL REFERENCES public.modifier_groups(id) ON DELETE CASCADE,
    name_ar           text NOT NULL,
    name_en           text NOT NULL,
    price_delta_sar   numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (price_delta_sar >= 0),
    calories          integer CHECK (calories IS NULL OR calories >= 0),
    is_default        boolean NOT NULL DEFAULT false,
    is_available      boolean NOT NULL DEFAULT true,
    sort_order        integer NOT NULL DEFAULT 0,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.modifier_options IS 'Individual add-on/variant choices inside a modifier group | الخيارات الفردية داخل مجموعة الإضافات';

CREATE INDEX IF NOT EXISTS idx_modifier_options_group ON public.modifier_options(modifier_group_id, sort_order);

DROP TRIGGER IF EXISTS trg_modifier_options_updated_at ON public.modifier_options;
CREATE TRIGGER trg_modifier_options_updated_at
    BEFORE UPDATE ON public.modifier_options
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 4. Promotional Codes (أكواد الخصم والعروض)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.promo_codes (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code              text NOT NULL UNIQUE,
    title_ar          text NOT NULL,
    title_en          text NOT NULL,
    discount_type     public.promo_discount_type NOT NULL,
    discount_value    numeric(10,2) NOT NULL CHECK (discount_value >= 0),
    max_discount_sar  numeric(10,2) CHECK (max_discount_sar IS NULL OR max_discount_sar >= 0),
    min_order_sar     numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (min_order_sar >= 0),
    city_id           uuid REFERENCES public.cities(id) ON DELETE SET NULL,
    merchant_id       uuid REFERENCES public.merchants(id) ON DELETE CASCADE,
    max_total_uses    integer CHECK (max_total_uses IS NULL OR max_total_uses > 0),
    max_uses_per_user integer NOT NULL DEFAULT 1 CHECK (max_uses_per_user > 0),
    current_uses      integer NOT NULL DEFAULT 0 CHECK (current_uses >= 0),
    valid_from        timestamptz NOT NULL,
    valid_until       timestamptz NOT NULL,
    is_active         boolean NOT NULL DEFAULT true,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_promo_dates CHECK (valid_until > valid_from),
    CONSTRAINT chk_promo_code_upper CHECK (code = upper(trim(code)) AND length(code) >= 3),
    CONSTRAINT chk_promo_pct_cap CHECK (discount_type <> 'percentage' OR (discount_value > 0 AND discount_value <= 100))
);

COMMENT ON TABLE public.promo_codes IS 'Platform and merchant promotional discount codes | أكواد الخصم للمنصة والمتاجر';

CREATE INDEX IF NOT EXISTS idx_promo_codes_active_window ON public.promo_codes(is_active, valid_from, valid_until);

DROP TRIGGER IF EXISTS trg_promo_codes_updated_at ON public.promo_codes;
CREATE TRIGGER trg_promo_codes_updated_at
    BEFORE UPDATE ON public.promo_codes
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 5. Carts & Orders (سلات التسوق والطلبات)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.carts (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id         uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    branch_id           uuid NOT NULL REFERENCES public.merchant_branches(id) ON DELETE CASCADE,
    delivery_address_id uuid REFERENCES public.user_addresses(id) ON DELETE SET NULL,
    promo_code_id       uuid REFERENCES public.promo_codes(id) ON DELETE SET NULL,
    notes               text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_carts_customer_branch UNIQUE (customer_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_carts_customer ON public.carts(customer_id);

DROP TRIGGER IF EXISTS trg_carts_updated_at ON public.carts;
CREATE TRIGGER trg_carts_updated_at
    BEFORE UPDATE ON public.carts
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.cart_items (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cart_id              uuid NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
    menu_item_id         uuid NOT NULL REFERENCES public.menu_items(id) ON DELETE CASCADE,
    quantity             integer NOT NULL DEFAULT 1 CHECK (quantity > 0 AND quantity <= 99),
    special_instructions text,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON public.cart_items(cart_id);

DROP TRIGGER IF EXISTS trg_cart_items_updated_at ON public.cart_items;
CREATE TRIGGER trg_cart_items_updated_at
    BEFORE UPDATE ON public.cart_items
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.cart_item_modifiers (
    cart_item_id       uuid NOT NULL REFERENCES public.cart_items(id) ON DELETE CASCADE,
    modifier_option_id uuid NOT NULL REFERENCES public.modifier_options(id) ON DELETE CASCADE,
    quantity           integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
    PRIMARY KEY (cart_item_id, modifier_option_id)
);

CREATE SEQUENCE IF NOT EXISTS public.order_number_seq START WITH 100001 INCREMENT BY 1;
CREATE SEQUENCE IF NOT EXISTS public.zatca_icv_seq START WITH 1 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS public.orders (
    id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_number              text NOT NULL UNIQUE,
    customer_id               uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    merchant_id               uuid NOT NULL REFERENCES public.merchants(id) ON DELETE RESTRICT,
    branch_id                 uuid NOT NULL REFERENCES public.merchant_branches(id) ON DELETE RESTRICT,
    city_id                   uuid NOT NULL REFERENCES public.cities(id) ON DELETE RESTRICT,
    delivery_address_id       uuid REFERENCES public.user_addresses(id) ON DELETE SET NULL,
    delivery_address_snapshot jsonb NOT NULL,
    delivery_location         extensions.geography(Point, 4326) NOT NULL,
    status                    public.order_status NOT NULL DEFAULT 'pending_payment',
    payment_method            public.payment_method_type NOT NULL,
    payment_status            public.payment_status_type NOT NULL DEFAULT 'pending',
    currency_code             char(3) NOT NULL DEFAULT 'SAR',
    -- Monetary Breakdown (SAR) & 15% KSA VAT
    subtotal_sar              numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (subtotal_sar >= 0),
    promo_code_id             uuid REFERENCES public.promo_codes(id) ON DELETE SET NULL,
    promo_discount_sar        numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (promo_discount_sar >= 0),
    delivery_fee_sar          numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (delivery_fee_sar >= 0),
    service_fee_sar           numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (service_fee_sar >= 0),
    vat_rate                  numeric(5,4) NOT NULL DEFAULT 0.1500 CHECK (vat_rate >= 0 AND vat_rate <= 1),
    vat_amount_sar            numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (vat_amount_sar >= 0),
    tip_sar                   numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (tip_sar >= 0),
    total_sar                 numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (total_sar >= 0),
    commission_pct            numeric(5,2) NOT NULL DEFAULT 18.00 CHECK (commission_pct >= 0 AND commission_pct <= 100),
    commission_amount_sar     numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (commission_amount_sar >= 0),
    -- ZATCA Simplified Tax Invoice Metadata (بيانات الفاتورة الضريبية المبسطة - زاتكا)
    zatca_invoice_uuid        uuid NOT NULL DEFAULT gen_random_uuid(),
    zatca_invoice_number      text,
    zatca_icv                 bigint NOT NULL DEFAULT nextval('public.zatca_icv_seq'),
    zatca_invoice_type        text NOT NULL DEFAULT '0200000',
    zatca_qr_tlv_base64       text,
    zatca_invoice_hash        text,
    zatca_clearance_status    public.zatca_clearance_status NOT NULL DEFAULT 'pending',
    zatca_issued_at           timestamptz,
    -- Lifecycle & Notes
    customer_notes            text,
    cancellation_reason       text,
    cancelled_by              uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    estimated_prep_minutes    integer,
    estimated_delivery_at     timestamptz,
    placed_at                 timestamptz,
    accepted_at               timestamptz,
    prepared_at               timestamptz,
    picked_up_at              timestamptz,
    delivered_at              timestamptz,
    cancelled_at              timestamptz,
    created_at                timestamptz NOT NULL DEFAULT now(),
    updated_at                timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_orders_currency_sar CHECK (currency_code = 'SAR')
);

COMMENT ON TABLE public.orders IS 'Customer orders with SAR amounts, 15% Saudi VAT, and ZATCA metadata | الطلبات شاملة ضريبة القيمة المضافة 15% وبيانات زاتكا';
COMMENT ON COLUMN public.orders.vat_rate IS 'Saudi VAT rate (default 0.1500 = 15%) | نسبة ضريبة القيمة المضافة السعودية';
COMMENT ON COLUMN public.orders.zatca_qr_tlv_base64 IS 'Base64 TLV QR payload for ZATCA Phase 1/2 e-invoicing | رمز الاستجابة السريعة للفوترة الإلكترونية';

CREATE INDEX IF NOT EXISTS idx_orders_customer_created ON public.orders(customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_branch_status ON public.orders(branch_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON public.orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_delivery_loc_gist ON public.orders USING GIST (delivery_location);

DROP TRIGGER IF EXISTS trg_orders_updated_at ON public.orders;
CREATE TRIGGER trg_orders_updated_at
    BEFORE UPDATE ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.compute_order_totals_and_vat()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_taxable_base    numeric(12,4);
    v_net_merchandise numeric(12,4);
BEGIN
    IF NEW.order_number IS NULL OR trim(NEW.order_number) = '' THEN
        NEW.order_number := 'BNL-'
            || to_char(now() AT TIME ZONE 'Asia/Riyadh', 'YYYYMMDD')
            || '-'
            || lpad(nextval('public.order_number_seq')::text, 6, '0');
    END IF;

    IF NEW.zatca_invoice_number IS NULL OR trim(NEW.zatca_invoice_number) = '' THEN
        NEW.zatca_invoice_number := 'INV-' || NEW.order_number;
    END IF;

    IF NEW.vat_rate IS NULL THEN
        NEW.vat_rate := 0.1500;
    END IF;

    v_net_merchandise := GREATEST(COALESCE(NEW.subtotal_sar, 0.00) - COALESCE(NEW.promo_discount_sar, 0.00), 0.00);
    v_taxable_base    := v_net_merchandise + COALESCE(NEW.delivery_fee_sar, 0.00) + COALESCE(NEW.service_fee_sar, 0.00);

    NEW.vat_amount_sar        := ROUND(v_taxable_base * NEW.vat_rate, 2);
    NEW.total_sar             := ROUND(v_taxable_base + NEW.vat_amount_sar + COALESCE(NEW.tip_sar, 0.00), 2);
    NEW.commission_amount_sar := ROUND(v_net_merchandise * (COALESCE(NEW.commission_pct, 0.00) / 100.0), 2);

    IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'placed' AND NEW.placed_at IS NULL THEN
            NEW.placed_at := now();
        END IF;
    ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
        IF NEW.status = 'placed' AND NEW.placed_at IS NULL THEN NEW.placed_at := now(); END IF;
        IF NEW.status = 'accepted' AND NEW.accepted_at IS NULL THEN NEW.accepted_at := now(); END IF;
        IF NEW.status = 'ready_for_pickup' AND NEW.prepared_at IS NULL THEN NEW.prepared_at := now(); END IF;
        IF NEW.status = 'picked_up' AND NEW.picked_up_at IS NULL THEN NEW.picked_up_at := now(); END IF;
        IF NEW.status = 'delivered' AND NEW.delivered_at IS NULL THEN
            NEW.delivered_at := now();
            IF NEW.zatca_issued_at IS NULL THEN
                NEW.zatca_issued_at := now();
            END IF;
        END IF;
        IF NEW.status = 'cancelled' AND NEW.cancelled_at IS NULL THEN NEW.cancelled_at := now(); END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_compute_vat ON public.orders;
CREATE TRIGGER trg_orders_compute_vat
    BEFORE INSERT OR UPDATE ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.compute_order_totals_and_vat();

CREATE TABLE IF NOT EXISTS public.order_items (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id             uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    menu_item_id         uuid REFERENCES public.menu_items(id) ON DELETE SET NULL,
    item_name_ar         text NOT NULL,
    item_name_en         text NOT NULL,
    unit_price_sar       numeric(10,2) NOT NULL CHECK (unit_price_sar >= 0),
    modifiers_unit_sar   numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (modifiers_unit_sar >= 0),
    quantity             integer NOT NULL CHECK (quantity > 0),
    line_total_sar       numeric(10,2) NOT NULL CHECK (line_total_sar >= 0),
    special_instructions text,
    created_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON public.order_items(order_id);

CREATE TABLE IF NOT EXISTS public.order_item_modifiers (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_item_id      uuid NOT NULL REFERENCES public.order_items(id) ON DELETE CASCADE,
    modifier_group_id  uuid REFERENCES public.modifier_groups(id) ON DELETE SET NULL,
    modifier_option_id uuid REFERENCES public.modifier_options(id) ON DELETE SET NULL,
    group_name_ar      text NOT NULL,
    group_name_en      text NOT NULL,
    option_name_ar     text NOT NULL,
    option_name_en     text NOT NULL,
    price_delta_sar    numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (price_delta_sar >= 0),
    quantity           integer NOT NULL DEFAULT 1 CHECK (quantity > 0),
    created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_item_modifiers_item ON public.order_item_modifiers(order_item_id);

CREATE OR REPLACE FUNCTION public.compute_order_item_line_total()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.line_total_sar := ROUND((NEW.unit_price_sar + COALESCE(NEW.modifiers_unit_sar, 0.00)) * NEW.quantity, 2);
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_items_line_total ON public.order_items;
CREATE TRIGGER trg_order_items_line_total
    BEFORE INSERT OR UPDATE ON public.order_items
    FOR EACH ROW EXECUTE FUNCTION public.compute_order_item_line_total();

CREATE OR REPLACE FUNCTION public.sync_order_item_modifiers_total()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_item_id uuid := COALESCE(NEW.order_item_id, OLD.order_item_id);
BEGIN
    UPDATE public.order_items
    SET modifiers_unit_sar = COALESCE((
        SELECT SUM(price_delta_sar * quantity)
        FROM public.order_item_modifiers
        WHERE order_item_id = v_item_id
    ), 0.00)
    WHERE id = v_item_id;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_item_modifiers_sync ON public.order_item_modifiers;
CREATE TRIGGER trg_order_item_modifiers_sync
    AFTER INSERT OR UPDATE OR DELETE ON public.order_item_modifiers
    FOR EACH ROW EXECUTE FUNCTION public.sync_order_item_modifiers_total();

CREATE OR REPLACE FUNCTION public.sync_order_subtotal_from_items()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_order_id uuid := COALESCE(NEW.order_id, OLD.order_id);
BEGIN
    UPDATE public.orders
    SET subtotal_sar = COALESCE((
        SELECT SUM(line_total_sar)
        FROM public.order_items
        WHERE order_id = v_order_id
    ), 0.00)
    WHERE id = v_order_id;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_order_items_sync_subtotal ON public.order_items;
CREATE TRIGGER trg_order_items_sync_subtotal
    AFTER INSERT OR UPDATE OR DELETE ON public.order_items
    FOR EACH ROW EXECUTE FUNCTION public.sync_order_subtotal_from_items();

CREATE TABLE IF NOT EXISTS public.order_status_events (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id    uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    from_status public.order_status,
    to_status   public.order_status NOT NULL,
    actor_id    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    actor_role  public.user_role,
    notes       text,
    metadata    jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.order_status_events IS 'Immutable audit trail of order status transitions | سجل التدقيق لحالات الطلب';

CREATE INDEX IF NOT EXISTS idx_order_status_events_order ON public.order_status_events(order_id, created_at ASC);

CREATE OR REPLACE FUNCTION public.log_order_status_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_actor_id   uuid := auth.uid();
    v_actor_role public.user_role;
BEGIN
    IF v_actor_id IS NOT NULL THEN
        SELECT role INTO v_actor_role FROM public.profiles WHERE id = v_actor_id;
    END IF;

    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.order_status_events (order_id, from_status, to_status, actor_id, actor_role)
        VALUES (NEW.id, NULL, NEW.status, v_actor_id, v_actor_role);
    ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO public.order_status_events (order_id, from_status, to_status, actor_id, actor_role, notes)
        VALUES (NEW.id, OLD.status, NEW.status, v_actor_id, v_actor_role, NEW.cancellation_reason);
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_audit_status ON public.orders;
CREATE TRIGGER trg_orders_audit_status
    AFTER INSERT OR UPDATE OF status ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.log_order_status_change();

-- =============================================================================
-- 6. Rider Dispatch & Live Tracking (مناديب التوصيل والتتبع اللحظي)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.rider_profiles (
    id                        uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    city_id                   uuid REFERENCES public.cities(id) ON DELETE SET NULL,
    vehicle_type              public.rider_vehicle_type NOT NULL DEFAULT 'motorcycle',
    vehicle_plate_number      text,
    iqama_or_nid_last4        char(4),
    iqama_or_nid_hash         text,
    iqama_expiry_date         date,
    license_number            text,
    license_expiry_date       date,
    kyc_status                public.rider_kyc_status NOT NULL DEFAULT 'pending',
    availability              public.rider_availability NOT NULL DEFAULT 'offline',
    max_concurrent_deliveries integer NOT NULL DEFAULT 1 CHECK (max_concurrent_deliveries BETWEEN 1 AND 5),
    rating_avg                numeric(3,2) NOT NULL DEFAULT 5.00 CHECK (rating_avg >= 0 AND rating_avg <= 5),
    total_deliveries          integer NOT NULL DEFAULT 0 CHECK (total_deliveries >= 0),
    is_active                 boolean NOT NULL DEFAULT true,
    created_at                timestamptz NOT NULL DEFAULT now(),
    updated_at                timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.rider_profiles IS 'Delivery rider onboarding, KYC/Iqama status, vehicle & availability | ملفات مناديب التوصيل والتحقق والمركبة';

CREATE INDEX IF NOT EXISTS idx_rider_profiles_dispatch ON public.rider_profiles(city_id, availability, kyc_status)
    WHERE is_active = true;

DROP TRIGGER IF EXISTS trg_rider_profiles_updated_at ON public.rider_profiles;
CREATE TRIGGER trg_rider_profiles_updated_at
    BEFORE UPDATE ON public.rider_profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.prevent_rider_kyc_self_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_jwt_role text := current_setting('request.jwt.claim.role', true);
    v_is_admin boolean;
BEGIN
    IF v_jwt_role = 'service_role' OR current_user IN ('postgres', 'supabase_admin') THEN
        RETURN NEW;
    END IF;

    SELECT EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND p.role = 'admin' AND p.is_active = true
    ) INTO v_is_admin;

    IF NOT COALESCE(v_is_admin, false) THEN
        IF NEW.kyc_status IS DISTINCT FROM OLD.kyc_status THEN
            RAISE EXCEPTION 'Only administrators can modify rider KYC status';
        END IF;
        IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
            RAISE EXCEPTION 'Only administrators can modify rider active status';
        END IF;
        IF NEW.rating_avg IS DISTINCT FROM OLD.rating_avg OR NEW.total_deliveries IS DISTINCT FROM OLD.total_deliveries THEN
            RAISE EXCEPTION 'Rider performance metrics are system-managed';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_rider_profiles_guard_kyc ON public.rider_profiles;
CREATE TRIGGER trg_rider_profiles_guard_kyc
    BEFORE UPDATE ON public.rider_profiles
    FOR EACH ROW EXECUTE FUNCTION public.prevent_rider_kyc_self_approval();

CREATE TABLE IF NOT EXISTS public.rider_locations (
    rider_id        uuid PRIMARY KEY REFERENCES public.rider_profiles(id) ON DELETE CASCADE,
    location        extensions.geography(Point, 4326) NOT NULL,
    heading_degrees numeric(5,2) CHECK (heading_degrees IS NULL OR (heading_degrees >= 0 AND heading_degrees <= 360)),
    speed_kmh       numeric(5,2) CHECK (speed_kmh IS NULL OR speed_kmh >= 0),
    accuracy_meters numeric(6,2) CHECK (accuracy_meters IS NULL OR accuracy_meters >= 0),
    battery_level   smallint CHECK (battery_level IS NULL OR (battery_level BETWEEN 0 AND 100)),
    recorded_at     timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.rider_locations IS 'Latest GPS coordinate per rider streamed via Supabase Realtime | أحدث موقع جغرافي للمندوب للتتبع المباشر';

CREATE INDEX IF NOT EXISTS idx_rider_locations_gist ON public.rider_locations USING GIST (location);

DROP TRIGGER IF EXISTS trg_rider_locations_updated_at ON public.rider_locations;
CREATE TRIGGER trg_rider_locations_updated_at
    BEFORE UPDATE ON public.rider_locations
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.deliveries (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id            uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    rider_id            uuid REFERENCES public.rider_profiles(id) ON DELETE SET NULL,
    status              public.delivery_status NOT NULL DEFAULT 'pending_assignment',
    pickup_location     extensions.geography(Point, 4326) NOT NULL,
    dropoff_location    extensions.geography(Point, 4326) NOT NULL,
    distance_meters     integer CHECK (distance_meters IS NULL OR distance_meters >= 0),
    delivery_otp_code   char(4) NOT NULL DEFAULT lpad((floor(random() * 10000))::int::text, 4, '0'),
    otp_verified_at     timestamptz,
    pod_photo_url       text,
    pod_notes           text,
    rider_payout_sar    numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (rider_payout_sar >= 0),
    offered_at          timestamptz,
    offer_expires_at    timestamptz,
    accepted_at         timestamptz,
    arrived_merchant_at timestamptz,
    picked_up_at        timestamptz,
    arrived_customer_at timestamptz,
    delivered_at        timestamptz,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_delivery_otp_digits CHECK (delivery_otp_code ~ '^[0-9]{4}$')
);

COMMENT ON TABLE public.deliveries IS 'Rider dispatch assignments, OTP verification & Proof of Delivery | مهام التوصيل ورمز التسليم وإثبات التسليم';

CREATE INDEX IF NOT EXISTS idx_deliveries_order ON public.deliveries(order_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_rider_status ON public.deliveries(rider_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_deliveries_one_active_per_order
    ON public.deliveries(order_id)
    WHERE status NOT IN ('rejected', 'cancelled', 'expired', 'failed');

DROP TRIGGER IF EXISTS trg_deliveries_updated_at ON public.deliveries;
CREATE TRIGGER trg_deliveries_updated_at
    BEFORE UPDATE ON public.deliveries
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =============================================================================
-- 7. Payments, Wallets, Promo Redemptions & Reviews (المدفوعات والمحفظة والتقييمات)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.payments (
    id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id                uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    customer_id             uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    method                  public.payment_method_type NOT NULL,
    status                  public.payment_status_type NOT NULL DEFAULT 'pending',
    amount_sar              numeric(10,2) NOT NULL CHECK (amount_sar >= 0),
    refunded_amount_sar     numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (refunded_amount_sar >= 0),
    currency_code           char(3) NOT NULL DEFAULT 'SAR',
    gateway_name            text,
    gateway_transaction_ref text,
    gateway_response        jsonb NOT NULL DEFAULT '{}'::jsonb,
    paid_at                 timestamptz,
    refunded_at             timestamptz,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_payments_refund_cap CHECK (refunded_amount_sar <= amount_sar),
    CONSTRAINT chk_payments_currency CHECK (currency_code = 'SAR')
);

COMMENT ON TABLE public.payments IS 'Payment attempts across mada, Apple Pay, STC Pay, Card, COD & Wallet | عمليات الدفع (مدى، Apple Pay، STC Pay، بطاقة، دفع عند الاستلام، محفظة)';

CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_customer ON public.payments(customer_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_gateway_ref
    ON public.payments(gateway_name, gateway_transaction_ref)
    WHERE gateway_transaction_ref IS NOT NULL;

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at
    BEFORE UPDATE ON public.payments
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.wallets (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id       uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    balance_sar   numeric(10,2) NOT NULL DEFAULT 0.00 CHECK (balance_sar >= 0),
    currency_code char(3) NOT NULL DEFAULT 'SAR',
    is_frozen     boolean NOT NULL DEFAULT false,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_wallets_currency CHECK (currency_code = 'SAR')
);

COMMENT ON TABLE public.wallets IS 'SAR in-app wallet per user | المحفظة الإلكترونية بالريال السعودي';

DROP TRIGGER IF EXISTS trg_wallets_updated_at ON public.wallets;
CREATE TRIGGER trg_wallets_updated_at
    BEFORE UPDATE ON public.wallets
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.wallet_transactions (
    id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    wallet_id         uuid NOT NULL REFERENCES public.wallets(id) ON DELETE CASCADE,
    order_id          uuid REFERENCES public.orders(id) ON DELETE SET NULL,
    tx_type           public.wallet_tx_type NOT NULL,
    amount_sar        numeric(10,2) NOT NULL CHECK (amount_sar <> 0),
    balance_after_sar numeric(10,2) NOT NULL CHECK (balance_after_sar >= 0),
    reference_id      text,
    description_ar    text,
    description_en    text,
    created_at        timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.wallet_transactions IS 'Immutable wallet ledger entries | دفتر حركات المحفظة';

CREATE INDEX IF NOT EXISTS idx_wallet_tx_wallet_created ON public.wallet_transactions(wallet_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.promo_redemptions (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    promo_code_id        uuid NOT NULL REFERENCES public.promo_codes(id) ON DELETE CASCADE,
    user_id              uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    order_id             uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
    discount_applied_sar numeric(10,2) NOT NULL CHECK (discount_applied_sar >= 0),
    redeemed_at          timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_promo_redemptions_code_user ON public.promo_redemptions(promo_code_id, user_id);

CREATE OR REPLACE FUNCTION public.increment_promo_usage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    UPDATE public.promo_codes
    SET current_uses = current_uses + 1
    WHERE id = NEW.promo_code_id;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_promo_redemptions_inc ON public.promo_redemptions;
CREATE TRIGGER trg_promo_redemptions_inc
    AFTER INSERT ON public.promo_redemptions
    FOR EACH ROW EXECUTE FUNCTION public.increment_promo_usage();

CREATE TABLE IF NOT EXISTS public.reviews (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id        uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE CASCADE,
    customer_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    merchant_id     uuid NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
    branch_id       uuid NOT NULL REFERENCES public.merchant_branches(id) ON DELETE CASCADE,
    rider_id        uuid REFERENCES public.rider_profiles(id) ON DELETE SET NULL,
    merchant_rating smallint NOT NULL CHECK (merchant_rating BETWEEN 1 AND 5),
    rider_rating    smallint CHECK (rider_rating IS NULL OR (rider_rating BETWEEN 1 AND 5)),
    comment         text,
    is_visible      boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.reviews IS 'Customer ratings & reviews for branch and rider | تقييمات العملاء للفروع والمناديب';

CREATE INDEX IF NOT EXISTS idx_reviews_branch_visible ON public.reviews(branch_id, created_at DESC) WHERE is_visible = true;

DROP TRIGGER IF EXISTS trg_reviews_updated_at ON public.reviews;
CREATE TRIGGER trg_reviews_updated_at
    BEFORE UPDATE ON public.reviews
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.update_branch_rating_on_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_branch_id uuid := COALESCE(NEW.branch_id, OLD.branch_id);
BEGIN
    UPDATE public.merchant_branches mb
    SET
        rating_avg = COALESCE((
            SELECT ROUND(AVG(r.merchant_rating)::numeric, 2)
            FROM public.reviews r
            WHERE r.branch_id = v_branch_id AND r.is_visible = true
        ), 0.00),
        rating_count = (
            SELECT COUNT(*)::integer
            FROM public.reviews r
            WHERE r.branch_id = v_branch_id AND r.is_visible = true
        )
    WHERE mb.id = v_branch_id;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_reviews_sync_branch_rating ON public.reviews;
CREATE TRIGGER trg_reviews_sync_branch_rating
    AFTER INSERT OR UPDATE OR DELETE ON public.reviews
    FOR EACH ROW EXECUTE FUNCTION public.update_branch_rating_on_review();

-- =============================================================================
-- 8. Helper Functions & Auth Onboarding (الدوال المساعدة وتهيئة المستخدمين)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin' AND is_active = true
    );
$$;

CREATE OR REPLACE FUNCTION public.is_merchant_member(
    p_merchant_id uuid,
    p_branch_id   uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.merchants m
        WHERE m.id = p_merchant_id AND m.owner_id = auth.uid()
    )
    OR EXISTS (
        SELECT 1 FROM public.merchant_members mm
        WHERE mm.merchant_id = p_merchant_id
          AND mm.user_id = auth.uid()
          AND mm.is_active = true
          AND (p_branch_id IS NULL OR mm.branch_id IS NULL OR mm.branch_id = p_branch_id)
    );
$$;

-- Non-recursive RLS access helpers (SECURITY DEFINER breaks orders <-> deliveries cycle)
CREATE OR REPLACE FUNCTION public.is_assigned_rider_for_order(p_order_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.deliveries d
        WHERE d.order_id = p_order_id
          AND d.rider_id = auth.uid()
          AND d.status NOT IN ('rejected', 'cancelled', 'expired', 'failed')
    );
$$;

CREATE OR REPLACE FUNCTION public.can_access_order(p_order_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.id = p_order_id
          AND (
              o.customer_id = auth.uid()
              OR public.is_merchant_member(o.merchant_id, o.branch_id)
              OR public.is_assigned_rider_for_order(o.id)
              OR public.is_admin()
          )
    );
$$;

CREATE OR REPLACE FUNCTION public.can_view_active_rider(p_rider_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.deliveries d
        JOIN public.orders o ON o.id = d.order_id
        WHERE d.rider_id = p_rider_id
          AND d.status IN ('accepted', 'arrived_at_merchant', 'picked_up', 'en_route', 'arrived_at_customer')
          AND (o.customer_id = auth.uid() OR public.is_merchant_member(o.merchant_id, o.branch_id))
    );
$$;

-- Spatial search: nearby active branches within delivery radius
CREATE OR REPLACE FUNCTION public.nearby_branches(
    p_lat           double precision,
    p_lng           double precision,
    p_radius_meters integer DEFAULT 10000,
    p_merchant_type public.merchant_type DEFAULT NULL,
    p_limit         integer DEFAULT 30,
    p_offset        integer DEFAULT 0
)
RETURNS TABLE (
    branch_id                   uuid,
    merchant_id                 uuid,
    merchant_name_ar            text,
    merchant_name_en            text,
    branch_name_ar              text,
    branch_name_en              text,
    merchant_type               public.merchant_type,
    logo_url                    text,
    cover_url                   text,
    avg_prep_time_minutes       integer,
    min_order_sar               numeric,
    base_delivery_fee_sar       numeric,
    free_delivery_threshold_sar numeric,
    rating_avg                  numeric,
    rating_count                integer,
    is_accepting_orders         boolean,
    is_busy                     boolean,
    distance_meters             double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
    WITH user_pt AS (
        SELECT extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography AS pt
    )
    SELECT
        b.id AS branch_id,
        m.id AS merchant_id,
        m.name_ar AS merchant_name_ar,
        m.name_en AS merchant_name_en,
        b.name_ar AS branch_name_ar,
        b.name_en AS branch_name_en,
        m.merchant_type,
        m.logo_url,
        m.cover_url,
        b.avg_prep_time_minutes,
        b.min_order_sar,
        b.base_delivery_fee_sar,
        b.free_delivery_threshold_sar,
        b.rating_avg,
        b.rating_count,
        b.is_accepting_orders,
        b.is_busy,
        extensions.ST_Distance(b.location, up.pt) AS distance_meters
    FROM public.merchant_branches b
    JOIN public.merchants m ON m.id = b.merchant_id
    CROSS JOIN user_pt up
    WHERE m.is_active = true
      AND b.is_active = true
      AND (p_merchant_type IS NULL OR m.merchant_type = p_merchant_type)
      AND extensions.ST_DWithin(b.location, up.pt, LEAST(p_radius_meters, b.delivery_radius_meters))
    ORDER BY b.is_accepting_orders DESC, distance_meters ASC, b.rating_avg DESC
    LIMIT GREATEST(COALESCE(p_limit, 30), 1)
    OFFSET GREATEST(COALESCE(p_offset, 0), 0);
$$;

-- Spatial lookup: match a delivery point against active city delivery_zones
CREATE OR REPLACE FUNCTION public.check_delivery_zone(
    p_lat double precision,
    p_lng double precision
)
RETURNS TABLE (
    zone_id               uuid,
    city_id               uuid,
    zone_code             text,
    zone_name_ar          text,
    zone_name_en          text,
    base_delivery_fee_sar numeric,
    per_km_fee_sar        numeric,
    surge_multiplier      numeric
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
    SELECT
        dz.id AS zone_id,
        dz.city_id,
        dz.code AS zone_code,
        dz.name_ar AS zone_name_ar,
        dz.name_en AS zone_name_en,
        dz.base_delivery_fee_sar,
        dz.per_km_fee_sar,
        dz.surge_multiplier
    FROM public.delivery_zones dz
    JOIN public.cities c ON c.id = dz.city_id
    WHERE dz.is_active = true
      AND c.is_active = true
      AND extensions.ST_Covers(
          dz.boundary,
          extensions.ST_SetSRID(extensions.ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography
      )
    LIMIT 1;
$$;

-- Auto-create profile & SAR wallet when a Supabase Auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_role    public.user_role := 'customer';
    v_lang    public.preferred_lang := 'ar';
    v_name_ar text;
    v_name_en text;
    v_phone   text;
BEGIN
    IF (NEW.raw_user_meta_data ->> 'preferred_language') IN ('ar', 'en') THEN
        v_lang := (NEW.raw_user_meta_data ->> 'preferred_language')::public.preferred_lang;
    END IF;

    IF (NEW.raw_user_meta_data ->> 'role') IN ('customer', 'merchant_owner', 'rider') THEN
        v_role := (NEW.raw_user_meta_data ->> 'role')::public.user_role;
    END IF;

    v_name_ar := NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name_ar'), '');
    v_name_en := COALESCE(
        NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name_en'), ''),
        NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), '')
    );
    v_phone := NULLIF(trim(NEW.phone), '');
    IF v_phone IS NOT NULL AND v_phone !~ '^\+' THEN
        v_phone := '+' || v_phone;
    END IF;
    IF v_phone IS NOT NULL AND v_phone !~ '^\+966[15][0-9]{8}$' THEN
        v_phone := NULL;
    END IF;

    INSERT INTO public.profiles (id, role, full_name_ar, full_name_en, phone_e164, email, preferred_language)
    VALUES (
        NEW.id,
        v_role,
        v_name_ar,
        v_name_en,
        v_phone,
        NEW.email,
        v_lang
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.wallets (user_id)
    VALUES (NEW.id)
    ON CONFLICT (user_id) DO NOTHING;

    RETURN NEW;
END;
$$;

DO $$
BEGIN
    IF to_regclass('auth.users') IS NOT NULL THEN
        DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
        CREATE TRIGGER on_auth_user_created
            AFTER INSERT ON auth.users
            FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
    END IF;
END $$;

-- =============================================================================
-- 9. Row-Level Security (RLS) Policies (سياسات أمان الصفوف)
-- =============================================================================
ALTER TABLE public.profiles                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cities                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_zones            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_addresses            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchants                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_branches         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_members          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_categories           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modifier_groups           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_item_modifier_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modifier_options          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_codes               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carts                     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_item_modifiers       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders                    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_item_modifiers      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_events       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rider_profiles            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rider_locations           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_transactions       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promo_redemptions         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews                   ENABLE ROW LEVEL SECURITY;

-- 9.1 profiles
CREATE POLICY profiles_select_own_or_admin ON public.profiles
    FOR SELECT USING (id = auth.uid() OR public.is_admin());

CREATE POLICY profiles_insert_own_or_admin ON public.profiles
    FOR INSERT WITH CHECK (
        (id = auth.uid() AND role IN ('customer', 'merchant_owner', 'rider'))
        OR public.is_admin()
    );

CREATE POLICY profiles_update_own_or_admin ON public.profiles
    FOR UPDATE USING (id = auth.uid() OR public.is_admin())
    WITH CHECK (id = auth.uid() OR public.is_admin());

-- 9.2 cities & delivery_zones
CREATE POLICY cities_public_read ON public.cities
    FOR SELECT USING (is_active = true OR public.is_admin());

CREATE POLICY cities_admin_all ON public.cities
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY delivery_zones_public_read ON public.delivery_zones
    FOR SELECT USING (is_active = true OR public.is_admin());

CREATE POLICY delivery_zones_admin_all ON public.delivery_zones
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 9.3 user_addresses
CREATE POLICY user_addresses_own_all ON public.user_addresses
    FOR ALL USING (user_id = auth.uid() OR public.is_admin())
    WITH CHECK (user_id = auth.uid() OR public.is_admin());

-- 9.4 merchants, merchant_branches, merchant_members
CREATE POLICY merchants_read ON public.merchants
    FOR SELECT USING (is_active = true OR public.is_merchant_member(id) OR public.is_admin());

CREATE POLICY merchants_insert ON public.merchants
    FOR INSERT WITH CHECK (
        (owner_id = auth.uid() AND public.current_user_role() IN ('merchant_owner', 'admin'))
        OR public.is_admin()
    );

CREATE POLICY merchants_update ON public.merchants
    FOR UPDATE USING (owner_id = auth.uid() OR public.is_admin())
    WITH CHECK (owner_id = auth.uid() OR public.is_admin());

CREATE POLICY merchants_delete ON public.merchants
    FOR DELETE USING (public.is_admin());

CREATE POLICY branches_read ON public.merchant_branches
    FOR SELECT USING (is_active = true OR public.is_merchant_member(merchant_id, id) OR public.is_admin());

CREATE POLICY branches_manage ON public.merchant_branches
    FOR ALL USING (public.is_merchant_member(merchant_id, id) OR public.is_admin())
    WITH CHECK (public.is_merchant_member(merchant_id, id) OR public.is_admin());

CREATE POLICY merchant_members_read ON public.merchant_members
    FOR SELECT USING (
        user_id = auth.uid()
        OR EXISTS (SELECT 1 FROM public.merchants m WHERE m.id = merchant_id AND m.owner_id = auth.uid())
        OR public.is_admin()
    );

CREATE POLICY merchant_members_manage ON public.merchant_members
    FOR ALL USING (
        EXISTS (SELECT 1 FROM public.merchants m WHERE m.id = merchant_id AND m.owner_id = auth.uid())
        OR public.is_admin()
    )
    WITH CHECK (
        EXISTS (SELECT 1 FROM public.merchants m WHERE m.id = merchant_id AND m.owner_id = auth.uid())
        OR public.is_admin()
    );

-- 9.5 menus (categories, items, modifier groups & options)
CREATE POLICY menu_categories_read ON public.menu_categories
    FOR SELECT USING (
        is_active = true
        OR EXISTS (SELECT 1 FROM public.merchant_branches b WHERE b.id = branch_id AND public.is_merchant_member(b.merchant_id, b.id))
        OR public.is_admin()
    );

CREATE POLICY menu_categories_manage ON public.menu_categories
    FOR ALL USING (
        EXISTS (SELECT 1 FROM public.merchant_branches b WHERE b.id = branch_id AND public.is_merchant_member(b.merchant_id, b.id))
        OR public.is_admin()
    )
    WITH CHECK (
        EXISTS (SELECT 1 FROM public.merchant_branches b WHERE b.id = branch_id AND public.is_merchant_member(b.merchant_id, b.id))
        OR public.is_admin()
    );

CREATE POLICY menu_items_read ON public.menu_items
    FOR SELECT USING (
        is_active = true
        OR EXISTS (SELECT 1 FROM public.merchant_branches b WHERE b.id = branch_id AND public.is_merchant_member(b.merchant_id, b.id))
        OR public.is_admin()
    );

CREATE POLICY menu_items_manage ON public.menu_items
    FOR ALL USING (
        EXISTS (SELECT 1 FROM public.merchant_branches b WHERE b.id = branch_id AND public.is_merchant_member(b.merchant_id, b.id))
        OR public.is_admin()
    )
    WITH CHECK (
        EXISTS (SELECT 1 FROM public.merchant_branches b WHERE b.id = branch_id AND public.is_merchant_member(b.merchant_id, b.id))
        OR public.is_admin()
    );

CREATE POLICY modifier_groups_read ON public.modifier_groups
    FOR SELECT USING (
        is_active = true
        OR EXISTS (SELECT 1 FROM public.merchant_branches b WHERE b.id = branch_id AND public.is_merchant_member(b.merchant_id, b.id))
        OR public.is_admin()
    );

CREATE POLICY modifier_groups_manage ON public.modifier_groups
    FOR ALL USING (
        EXISTS (SELECT 1 FROM public.merchant_branches b WHERE b.id = branch_id AND public.is_merchant_member(b.merchant_id, b.id))
        OR public.is_admin()
    )
    WITH CHECK (
        EXISTS (SELECT 1 FROM public.merchant_branches b WHERE b.id = branch_id AND public.is_merchant_member(b.merchant_id, b.id))
        OR public.is_admin()
    );

CREATE POLICY item_mod_groups_read ON public.menu_item_modifier_groups
    FOR SELECT USING (true);

CREATE POLICY item_mod_groups_manage ON public.menu_item_modifier_groups
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.menu_items mi
            JOIN public.merchant_branches b ON b.id = mi.branch_id
            WHERE mi.id = menu_item_id AND public.is_merchant_member(b.merchant_id, b.id)
        )
        OR public.is_admin()
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.menu_items mi
            JOIN public.merchant_branches b ON b.id = mi.branch_id
            WHERE mi.id = menu_item_id AND public.is_merchant_member(b.merchant_id, b.id)
        )
        OR public.is_admin()
    );

CREATE POLICY modifier_options_read ON public.modifier_options
    FOR SELECT USING (
        is_available = true
        OR EXISTS (
            SELECT 1 FROM public.modifier_groups mg
            JOIN public.merchant_branches b ON b.id = mg.branch_id
            WHERE mg.id = modifier_group_id AND public.is_merchant_member(b.merchant_id, b.id)
        )
        OR public.is_admin()
    );

CREATE POLICY modifier_options_manage ON public.modifier_options
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.modifier_groups mg
            JOIN public.merchant_branches b ON b.id = mg.branch_id
            WHERE mg.id = modifier_group_id AND public.is_merchant_member(b.merchant_id, b.id)
        )
        OR public.is_admin()
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.modifier_groups mg
            JOIN public.merchant_branches b ON b.id = mg.branch_id
            WHERE mg.id = modifier_group_id AND public.is_merchant_member(b.merchant_id, b.id)
        )
        OR public.is_admin()
    );

-- 9.6 promo_codes
CREATE POLICY promo_codes_read ON public.promo_codes
    FOR SELECT USING (
        (is_active = true AND now() BETWEEN valid_from AND valid_until)
        OR public.is_admin()
    );

CREATE POLICY promo_codes_admin_all ON public.promo_codes
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- 9.7 carts
CREATE POLICY carts_own_all ON public.carts
    FOR ALL USING (customer_id = auth.uid() OR public.is_admin())
    WITH CHECK (customer_id = auth.uid() OR public.is_admin());

CREATE POLICY cart_items_own_all ON public.cart_items
    FOR ALL USING (
        EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.customer_id = auth.uid())
        OR public.is_admin()
    )
    WITH CHECK (
        EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.customer_id = auth.uid())
        OR public.is_admin()
    );

CREATE POLICY cart_item_mods_own_all ON public.cart_item_modifiers
    FOR ALL USING (
        EXISTS (
            SELECT 1 FROM public.cart_items ci
            JOIN public.carts c ON c.id = ci.cart_id
            WHERE ci.id = cart_item_id AND c.customer_id = auth.uid()
        )
        OR public.is_admin()
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.cart_items ci
            JOIN public.carts c ON c.id = ci.cart_id
            WHERE ci.id = cart_item_id AND c.customer_id = auth.uid()
        )
        OR public.is_admin()
    );

-- 9.8 orders, order_items, order_item_modifiers, order_status_events
CREATE POLICY orders_select ON public.orders
    FOR SELECT USING (
        customer_id = auth.uid()
        OR public.is_merchant_member(merchant_id, branch_id)
        OR public.is_assigned_rider_for_order(id)
        OR public.is_admin()
    );

CREATE POLICY orders_customer_insert ON public.orders
    FOR INSERT WITH CHECK (
        (customer_id = auth.uid() AND status IN ('pending_payment', 'placed'))
        OR public.is_admin()
    );

CREATE POLICY orders_update ON public.orders
    FOR UPDATE USING (
        (customer_id = auth.uid() AND status IN ('pending_payment', 'placed'))
        OR public.is_merchant_member(merchant_id, branch_id)
        OR public.is_admin()
    )
    WITH CHECK (
        (customer_id = auth.uid() AND status IN ('pending_payment', 'placed', 'cancelled'))
        OR (public.is_merchant_member(merchant_id, branch_id) AND status IN ('accepted', 'preparing', 'ready_for_pickup', 'cancelled'))
        OR public.is_admin()
    );

CREATE POLICY order_items_select ON public.order_items
    FOR SELECT USING (public.can_access_order(order_id));

CREATE POLICY order_items_customer_insert ON public.order_items
    FOR INSERT WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.orders o
            WHERE o.id = order_id AND o.customer_id = auth.uid() AND o.status IN ('pending_payment', 'placed')
        )
        OR public.is_admin()
    );

CREATE POLICY order_item_mods_select ON public.order_item_modifiers
    FOR SELECT USING (
        EXISTS (
            SELECT 1 FROM public.order_items oi
            WHERE oi.id = order_item_id AND public.can_access_order(oi.order_id)
        )
        OR public.is_admin()
    );

CREATE POLICY order_item_mods_customer_insert ON public.order_item_modifiers
    FOR INSERT WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.order_items oi
            JOIN public.orders o ON o.id = oi.order_id
            WHERE oi.id = order_item_id AND o.customer_id = auth.uid() AND o.status IN ('pending_payment', 'placed')
        )
        OR public.is_admin()
    );

CREATE POLICY order_status_events_select ON public.order_status_events
    FOR SELECT USING (public.can_access_order(order_id));

-- 9.9 rider_profiles, rider_locations, deliveries
CREATE POLICY rider_profiles_select ON public.rider_profiles
    FOR SELECT USING (
        id = auth.uid()
        OR public.can_view_active_rider(id)
        OR public.is_admin()
    );

CREATE POLICY rider_profiles_insert_own ON public.rider_profiles
    FOR INSERT WITH CHECK (
        (id = auth.uid() AND kyc_status = 'pending')
        OR public.is_admin()
    );

CREATE POLICY rider_profiles_update_own ON public.rider_profiles
    FOR UPDATE USING (id = auth.uid() OR public.is_admin())
    WITH CHECK (id = auth.uid() OR public.is_admin());

CREATE POLICY rider_locations_select ON public.rider_locations
    FOR SELECT USING (
        rider_id = auth.uid()
        OR public.can_view_active_rider(rider_id)
        OR public.is_admin()
    );

CREATE POLICY rider_locations_upsert_own ON public.rider_locations
    FOR ALL USING (rider_id = auth.uid() OR public.is_admin())
    WITH CHECK (rider_id = auth.uid() OR public.is_admin());

CREATE POLICY deliveries_select ON public.deliveries
    FOR SELECT USING (
        rider_id = auth.uid()
        OR (
            status = 'pending_assignment'
            AND EXISTS (
                SELECT 1 FROM public.rider_profiles rp
                WHERE rp.id = auth.uid() AND rp.kyc_status = 'approved' AND rp.is_active = true
            )
        )
        OR public.can_access_order(order_id)
        OR public.is_admin()
    );

CREATE POLICY deliveries_rider_update ON public.deliveries
    FOR UPDATE USING (rider_id = auth.uid() OR public.is_admin())
    WITH CHECK (rider_id = auth.uid() OR public.is_admin());

CREATE POLICY deliveries_admin_insert ON public.deliveries
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY deliveries_admin_delete ON public.deliveries
    FOR DELETE USING (public.is_admin());

-- 9.10 payments, wallets, wallet_transactions, promo_redemptions, reviews
CREATE POLICY payments_select ON public.payments
    FOR SELECT USING (
        customer_id = auth.uid()
        OR EXISTS (
            SELECT 1 FROM public.orders o
            WHERE o.id = order_id AND public.is_merchant_member(o.merchant_id, o.branch_id)
        )
        OR public.is_admin()
    );

CREATE POLICY payments_customer_insert ON public.payments
    FOR INSERT WITH CHECK (
        (customer_id = auth.uid() AND status = 'pending')
        OR public.is_admin()
    );

CREATE POLICY payments_admin_update ON public.payments
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY wallets_select_own ON public.wallets
    FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

CREATE POLICY wallets_admin_manage ON public.wallets
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY wallet_tx_select_own ON public.wallet_transactions
    FOR SELECT USING (
        EXISTS (SELECT 1 FROM public.wallets w WHERE w.id = wallet_id AND w.user_id = auth.uid())
        OR public.is_admin()
    );

CREATE POLICY wallet_tx_admin_manage ON public.wallet_transactions
    FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY promo_redemptions_select_own ON public.promo_redemptions
    FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

CREATE POLICY promo_redemptions_insert_own ON public.promo_redemptions
    FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_admin());

CREATE POLICY reviews_read ON public.reviews
    FOR SELECT USING (is_visible = true OR customer_id = auth.uid() OR public.is_admin());

CREATE POLICY reviews_customer_insert ON public.reviews
    FOR INSERT WITH CHECK (
        (
            customer_id = auth.uid()
            AND EXISTS (
                SELECT 1 FROM public.orders o
                WHERE o.id = order_id AND o.customer_id = auth.uid() AND o.status = 'delivered'
            )
        )
        OR public.is_admin()
    );

CREATE POLICY reviews_customer_update ON public.reviews
    FOR UPDATE USING (customer_id = auth.uid() OR public.is_admin())
    WITH CHECK (customer_id = auth.uid() OR public.is_admin());

-- =============================================================================
-- 10. Supabase Realtime Publication (البث اللحظي لتتبع الطلبات والمناديب)
-- =============================================================================
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'orders'
        ) THEN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'order_status_events'
        ) THEN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.order_status_events;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'deliveries'
        ) THEN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.deliveries;
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'rider_locations'
        ) THEN
            ALTER PUBLICATION supabase_realtime ADD TABLE public.rider_locations;
        END IF;
    END IF;
END $$;

COMMIT;
