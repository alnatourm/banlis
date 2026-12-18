-- =============================================================================
-- Banlis (بانليس) — Stage 4 Media Storage Bucket & RLS Policies
-- Migration: 0003_banlis_media_storage.sql
-- Purpose / الغرض:
--   Idempotent provisioning of the public-read `banlis-media` Supabase Storage
--   bucket (logos, cover banners, menu item images) and row-level security
--   policies on `storage.objects`.
--   إنشاء حاوية التخزين العامة للقراءة `banlis-media` وسياسات أمان الصفوف
--   للشعارات وصور الغلاف وصور أصناف القائمة.
-- =============================================================================

-- 1. Create / update public-read storage bucket (5 MiB limit, JPEG/PNG/WebP)
--    إنشاء أو تحديث حاوية التخزين العامة (حد 5 ميجابايت، صور JPEG/PNG/WebP)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'banlis-media',
    'banlis-media',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Storage Object RLS Policies (سياسات أمان كائنات التخزين)
--    Public SELECT for all users (anonymous + authenticated) on `banlis-media`
DROP POLICY IF EXISTS banlis_media_public_select ON storage.objects;
CREATE POLICY banlis_media_public_select
    ON storage.objects
    FOR SELECT
    USING (bucket_id = 'banlis-media');

--    INSERT / UPDATE / DELETE allowed for active admins (`public.is_admin()`)
--    and active merchant owners/staff (`profiles.role IN ('merchant_owner', 'merchant_staff')`).
DROP POLICY IF EXISTS banlis_media_staff_insert ON storage.objects;
CREATE POLICY banlis_media_staff_insert
    ON storage.objects
    FOR INSERT
    TO authenticated
    WITH CHECK (
        bucket_id = 'banlis-media'
        AND (
            public.is_admin()
            OR EXISTS (
                SELECT 1
                FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.is_active = true
                  AND p.role IN ('merchant_owner', 'merchant_staff')
            )
        )
    );

DROP POLICY IF EXISTS banlis_media_staff_update ON storage.objects;
CREATE POLICY banlis_media_staff_update
    ON storage.objects
    FOR UPDATE
    TO authenticated
    USING (
        bucket_id = 'banlis-media'
        AND (
            public.is_admin()
            OR EXISTS (
                SELECT 1
                FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.is_active = true
                  AND p.role IN ('merchant_owner', 'merchant_staff')
            )
        )
    )
    WITH CHECK (
        bucket_id = 'banlis-media'
        AND (
            public.is_admin()
            OR EXISTS (
                SELECT 1
                FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.is_active = true
                  AND p.role IN ('merchant_owner', 'merchant_staff')
            )
        )
    );

DROP POLICY IF EXISTS banlis_media_staff_delete ON storage.objects;
CREATE POLICY banlis_media_staff_delete
    ON storage.objects
    FOR DELETE
    TO authenticated
    USING (
        bucket_id = 'banlis-media'
        AND (
            public.is_admin()
            OR EXISTS (
                SELECT 1
                FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.is_active = true
                  AND p.role IN ('merchant_owner', 'merchant_staff')
            )
        )
    );
