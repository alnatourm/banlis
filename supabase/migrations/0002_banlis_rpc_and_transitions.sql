-- =============================================================================
-- Banlis (بانليس) — Stage 2: Order State Machine, Atomic Checkout, Dispatch & ZATCA
-- Migration: 0002_banlis_rpc_and_transitions.sql
-- Target: Supabase (PostgreSQL 15+ with PostGIS, pgcrypto, Auth, Realtime)
-- Market: Kingdom of Saudi Arabia (KSA) | Currency: SAR | VAT: 15% | TZ: Asia/Riyadh
-- =============================================================================

BEGIN;

SET search_path = public, extensions;

-- =============================================================================
-- 1. ZATCA Phase 1 Simplified Tax Invoice TLV QR Helpers (زاتكا - المرحلة الأولى)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.zatca_tlv_tag(
    p_tag   integer,
    p_value text
)
RETURNS bytea
LANGUAGE plpgsql
IMMUTABLE
STRICT
AS $$
DECLARE
    v_bytes bytea;
    v_len   integer;
BEGIN
    IF p_tag < 1 OR p_tag > 255 THEN
        RAISE EXCEPTION 'ZATCA TLV tag must be between 1 and 255, got %', p_tag;
    END IF;

    v_bytes := convert_to(p_value, 'UTF8');
    v_len   := octet_length(v_bytes);

    IF v_len > 255 THEN
        RAISE EXCEPTION 'ZATCA Phase 1 TLV value exceeds 255 bytes for tag % (got % bytes)', p_tag, v_len;
    END IF;

    RETURN decode(lpad(to_hex(p_tag), 2, '0') || lpad(to_hex(v_len), 2, '0'), 'hex') || v_bytes;
END;
$$;

COMMENT ON FUNCTION public.zatca_tlv_tag(integer, text) IS
    'Encodes a single ZATCA Phase 1 TLV (Tag-Length-Value) field as bytea | ترميز حقل TLV واحد لفاتورة زاتكا';

CREATE OR REPLACE FUNCTION public.build_zatca_phase1_tlv_base64(
    p_seller_name       text,
    p_vat_number        text,
    p_invoice_timestamp timestamptz,
    p_total_with_vat    numeric,
    p_vat_amount        numeric
)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_seller     text;
    v_vat_no     text;
    v_iso_ts     text;
    v_total_txt  text;
    v_vat_txt    text;
    v_tlv        bytea;
BEGIN
    v_seller := NULLIF(trim(COALESCE(p_seller_name, '')), '');
    IF v_seller IS NULL THEN
        RAISE EXCEPTION 'Seller name is required for ZATCA Phase 1 TLV payload';
    END IF;

    v_vat_no := NULLIF(trim(COALESCE(p_vat_number, '')), '');
    IF v_vat_no IS NULL THEN
        RAISE EXCEPTION 'VAT registration number is required for ZATCA Phase 1 TLV payload';
    END IF;

    WHILE octet_length(convert_to(v_seller, 'UTF8')) > 255 LOOP
        v_seller := left(v_seller, length(v_seller) - 1);
    END LOOP;

    v_iso_ts    := to_char(COALESCE(p_invoice_timestamp, now()) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
    v_total_txt := trim(to_char(ROUND(GREATEST(COALESCE(p_total_with_vat, 0.00), 0.00), 2), 'FM999999990.00'));
    v_vat_txt   := trim(to_char(ROUND(GREATEST(COALESCE(p_vat_amount, 0.00), 0.00), 2), 'FM999999990.00'));

    v_tlv :=
        public.zatca_tlv_tag(1, v_seller)
        || public.zatca_tlv_tag(2, v_vat_no)
        || public.zatca_tlv_tag(3, v_iso_ts)
        || public.zatca_tlv_tag(4, v_total_txt)
        || public.zatca_tlv_tag(5, v_vat_txt);

    RETURN replace(encode(v_tlv, 'base64'), E'\n', '');
END;
$$;

COMMENT ON FUNCTION public.build_zatca_phase1_tlv_base64(text, text, timestamptz, numeric, numeric) IS
    'Generates ZATCA Phase 1 Base64 TLV QR payload (Tags 1-5) for simplified tax invoices | توليد رمز QR بصيغة TLV Base64 لفوترة زاتكا المرحلة الأولى';

CREATE OR REPLACE FUNCTION public.refresh_order_zatca_qr(p_order_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_order    public.orders%ROWTYPE;
    v_merchant public.merchants%ROWTYPE;
    v_seller   text;
    v_vat_no   text;
    v_qr_b64   text;
BEGIN
    SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found: %', p_order_id;
    END IF;

    SELECT * INTO v_merchant FROM public.merchants WHERE id = v_order.merchant_id;

    v_seller := COALESCE(NULLIF(trim(v_merchant.name_ar), ''), NULLIF(trim(v_merchant.name_en), ''), 'Banlis Merchant');
    v_vat_no := COALESCE(NULLIF(trim(v_merchant.vat_registration_number), ''), '300000000000003');

    v_qr_b64 := public.build_zatca_phase1_tlv_base64(
        v_seller,
        v_vat_no,
        COALESCE(v_order.zatca_issued_at, v_order.delivered_at, v_order.placed_at, v_order.created_at, now()),
        v_order.total_sar,
        v_order.vat_amount_sar
    );

    UPDATE public.orders
    SET zatca_qr_tlv_base64 = v_qr_b64
    WHERE id = p_order_id;

    RETURN v_qr_b64;
END;
$$;

COMMENT ON FUNCTION public.refresh_order_zatca_qr(uuid) IS
    'Computes and stores ZATCA Phase 1 TLV QR code on an order row | حساب وحفظ رمز QR لزاتكا على الطلب';

-- =============================================================================
-- 2. Order State-Transition Guards & Audit Coordination (حماية حالات الطلب)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.is_valid_order_transition(
    p_from public.order_status,
    p_to   public.order_status
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE p_from
        WHEN 'pending_payment'  THEN p_to IN ('placed', 'cancelled')
        WHEN 'placed'           THEN p_to IN ('accepted', 'cancelled')
        WHEN 'accepted'         THEN p_to IN ('preparing', 'cancelled')
        WHEN 'preparing'        THEN p_to IN ('ready_for_pickup', 'cancelled')
        WHEN 'ready_for_pickup' THEN p_to IN ('picked_up', 'cancelled')
        WHEN 'picked_up'        THEN p_to IN ('arriving', 'delivered', 'cancelled')
        WHEN 'arriving'         THEN p_to IN ('delivered', 'cancelled')
        WHEN 'delivered'        THEN p_to = 'refunded'
        WHEN 'cancelled'        THEN p_to = 'refunded'
        WHEN 'refunded'         THEN false
        ELSE false
    END;
$$;

COMMENT ON FUNCTION public.is_valid_order_transition(public.order_status, public.order_status) IS
    'Returns true if the order state transition is valid under Banlis lifecycle rules | التحقق من صحة انتقال حالة الطلب';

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
    IF TG_OP = 'UPDATE' AND current_setting('banlis.skip_status_audit_trigger', true) = '1' THEN
        RETURN NULL;
    END IF;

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

CREATE OR REPLACE FUNCTION public.guard_order_status_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_jwt_role text := current_setting('request.jwt.claim.role', true);
BEGIN
    IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
        RETURN NEW;
    END IF;

    IF current_setting('banlis.via_transition_rpc', true) = '1' THEN
        RETURN NEW;
    END IF;

    IF v_jwt_role = 'authenticated' THEN
        RAISE EXCEPTION 'Direct status updates are forbidden; use transition_order_status() RPC'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NOT public.is_valid_order_transition(OLD.status, NEW.status) THEN
        RAISE EXCEPTION 'Invalid order status transition from % to %', OLD.status, NEW.status
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_orders_guard_status_transition ON public.orders;
CREATE TRIGGER trg_orders_guard_status_transition
    BEFORE UPDATE OF status ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public.guard_order_status_transition();

-- =============================================================================
-- 3. Server-Side Order Status Transition RPC (دالة انتقال حالة الطلب)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.transition_order_status(
    p_order_id    uuid,
    p_next_status public.order_status,
    p_reason      text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_jwt_role          text := current_setting('request.jwt.claim.role', true);
    v_actor_id          uuid := auth.uid();
    v_actor_role        public.user_role;
    v_actor_active      boolean;
    v_is_service        boolean := false;
    v_is_admin          boolean := false;
    v_is_customer       boolean := false;
    v_is_merchant       boolean := false;
    v_is_assigned_rider boolean := false;
    v_allowed           boolean := false;
    v_order             public.orders%ROWTYPE;
    v_updated_order     public.orders%ROWTYPE;
    v_branch_loc        extensions.geography;
    v_distance_m        integer;
    v_rider_payout      numeric(10,2);
    v_reason            text := NULLIF(trim(COALESCE(p_reason, '')), '');
    v_active_rider_id   uuid;
    v_wallet            public.wallets%ROWTYPE;
    v_new_balance       numeric(10,2);
    v_refund_amt        numeric(10,2);
BEGIN
    IF p_order_id IS NULL OR p_next_status IS NULL THEN
        RAISE EXCEPTION 'p_order_id and p_next_status are required';
    END IF;

    SELECT * INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found: %', p_order_id;
    END IF;

    IF v_order.status = p_next_status THEN
        RAISE EXCEPTION 'Order % is already in status %', p_order_id, p_next_status
            USING ERRCODE = 'check_violation';
    END IF;

    IF NOT public.is_valid_order_transition(v_order.status, p_next_status) THEN
        RAISE EXCEPTION 'Invalid order status transition from % to %', v_order.status, p_next_status
            USING ERRCODE = 'check_violation';
    END IF;

    IF v_jwt_role = 'service_role' OR (v_actor_id IS NULL AND current_user IN ('postgres', 'supabase_admin')) THEN
        v_is_service := true;
    ELSE
        IF v_actor_id IS NULL THEN
            RAISE EXCEPTION 'Authentication required to transition order status'
                USING ERRCODE = 'insufficient_privilege';
        END IF;

        SELECT role, is_active
        INTO v_actor_role, v_actor_active
        FROM public.profiles
        WHERE id = v_actor_id;

        IF NOT FOUND OR NOT COALESCE(v_actor_active, false) THEN
            RAISE EXCEPTION 'Active user profile not found'
                USING ERRCODE = 'insufficient_privilege';
        END IF;

        v_is_admin    := (v_actor_role = 'admin');
        v_is_customer := (v_order.customer_id = v_actor_id);

        v_is_merchant := EXISTS (
            SELECT 1 FROM public.merchants m
            WHERE m.id = v_order.merchant_id AND m.owner_id = v_actor_id
        ) OR EXISTS (
            SELECT 1 FROM public.merchant_members mm
            WHERE mm.merchant_id = v_order.merchant_id
              AND mm.user_id = v_actor_id
              AND mm.is_active = true
              AND (mm.branch_id IS NULL OR mm.branch_id = v_order.branch_id)
        );

        v_is_assigned_rider := EXISTS (
            SELECT 1 FROM public.deliveries d
            WHERE d.order_id = v_order.id
              AND d.rider_id = v_actor_id
              AND d.status NOT IN ('rejected', 'cancelled', 'expired', 'failed')
        );
    END IF;

    IF v_is_service OR v_is_admin THEN
        v_allowed := true;
    ELSE
        v_allowed := CASE
            WHEN v_order.status = 'pending_payment' AND p_next_status = 'cancelled'
                THEN (v_is_customer OR v_is_merchant)
            WHEN v_order.status = 'placed' AND p_next_status = 'accepted'
                THEN v_is_merchant
            WHEN v_order.status = 'placed' AND p_next_status = 'cancelled'
                THEN (v_is_customer OR v_is_merchant)
            WHEN v_order.status = 'accepted' AND p_next_status IN ('preparing', 'cancelled')
                THEN v_is_merchant
            WHEN v_order.status = 'preparing' AND p_next_status IN ('ready_for_pickup', 'cancelled')
                THEN v_is_merchant
            WHEN v_order.status = 'ready_for_pickup' AND p_next_status = 'picked_up'
                THEN (v_is_merchant OR v_is_assigned_rider)
            WHEN v_order.status = 'ready_for_pickup' AND p_next_status = 'cancelled'
                THEN v_is_merchant
            WHEN v_order.status = 'picked_up' AND p_next_status IN ('arriving', 'delivered')
                THEN v_is_assigned_rider
            WHEN v_order.status = 'arriving' AND p_next_status = 'delivered'
                THEN v_is_assigned_rider
            ELSE false
        END;
    END IF;

    IF NOT v_allowed THEN
        RAISE EXCEPTION 'Caller is not authorized to transition order % from % to %',
            p_order_id, v_order.status, p_next_status
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    PERFORM set_config('banlis.via_transition_rpc', '1', true);
    PERFORM set_config('banlis.skip_status_audit_trigger', '1', true);

    UPDATE public.orders
    SET
        status              = p_next_status,
        cancellation_reason = CASE
            WHEN p_next_status = 'cancelled' THEN COALESCE(v_reason, cancellation_reason)
            ELSE cancellation_reason
        END,
        cancelled_by        = CASE
            WHEN p_next_status = 'cancelled' THEN COALESCE(cancelled_by, v_actor_id)
            ELSE cancelled_by
        END,
        payment_status      = CASE
            WHEN p_next_status = 'refunded' AND payment_status IN ('captured', 'partially_refunded') THEN 'refunded'
            WHEN p_next_status = 'cancelled' AND payment_status = 'pending' THEN 'cancelled'
            ELSE payment_status
        END
    WHERE id = p_order_id
    RETURNING * INTO v_updated_order;

    IF p_next_status IN ('accepted', 'ready_for_pickup') THEN
        SELECT b.location INTO v_branch_loc
        FROM public.merchant_branches b
        WHERE b.id = v_updated_order.branch_id;

        v_distance_m := COALESCE(
            ROUND(extensions.ST_Distance(v_branch_loc, v_updated_order.delivery_location))::integer,
            0
        );
        v_rider_payout := GREATEST(
            ROUND(COALESCE(v_updated_order.delivery_fee_sar, 0.00) * 0.80, 2),
            ROUND(5.00 + (v_distance_m / 1000.0) * 1.50, 2),
            8.00
        );

        INSERT INTO public.deliveries (
            order_id,
            status,
            pickup_location,
            dropoff_location,
            distance_meters,
            rider_payout_sar,
            offered_at
        )
        VALUES (
            v_updated_order.id,
            'pending_assignment',
            v_branch_loc,
            v_updated_order.delivery_location,
            v_distance_m,
            v_rider_payout,
            now()
        )
        ON CONFLICT DO NOTHING;

    ELSIF p_next_status = 'picked_up' THEN
        UPDATE public.deliveries
        SET
            status       = 'picked_up',
            picked_up_at = COALESCE(picked_up_at, now())
        WHERE order_id = v_updated_order.id
          AND status IN ('accepted', 'arrived_at_merchant');

    ELSIF p_next_status = 'arriving' THEN
        UPDATE public.deliveries
        SET
            status              = 'arrived_at_customer',
            arrived_customer_at = COALESCE(arrived_customer_at, now())
        WHERE order_id = v_updated_order.id
          AND status IN ('picked_up', 'en_route');

    ELSIF p_next_status = 'delivered' THEN
        UPDATE public.deliveries
        SET
            status              = 'delivered',
            arrived_customer_at = COALESCE(arrived_customer_at, now()),
            delivered_at        = COALESCE(delivered_at, now())
        WHERE order_id = v_updated_order.id
          AND status IN ('picked_up', 'en_route', 'arrived_at_customer');

        PERFORM public.refresh_order_zatca_qr(v_updated_order.id);
        SELECT * INTO v_updated_order FROM public.orders WHERE id = v_updated_order.id;

    ELSIF p_next_status = 'cancelled' THEN
        UPDATE public.deliveries
        SET status = 'cancelled'
        WHERE order_id = v_updated_order.id
          AND status NOT IN ('delivered', 'rejected', 'cancelled', 'expired', 'failed')
        RETURNING rider_id INTO v_active_rider_id;

        IF v_active_rider_id IS NOT NULL THEN
            UPDATE public.rider_profiles rp
            SET availability = 'online'
            WHERE rp.id = v_active_rider_id
              AND rp.availability = 'busy'
              AND NOT EXISTS (
                  SELECT 1 FROM public.deliveries d2
                  WHERE d2.rider_id = v_active_rider_id
                    AND d2.status IN ('offered', 'accepted', 'arrived_at_merchant', 'picked_up', 'en_route', 'arrived_at_customer')
              );
        END IF;

        UPDATE public.payments
        SET status = 'cancelled'
        WHERE order_id = v_updated_order.id
          AND status = 'pending';

    ELSIF p_next_status = 'refunded' THEN
        v_refund_amt := v_updated_order.total_sar;

        UPDATE public.payments
        SET
            status              = 'refunded',
            refunded_amount_sar = amount_sar,
            refunded_at         = COALESCE(refunded_at, now())
        WHERE order_id = v_updated_order.id
          AND status IN ('captured', 'partially_refunded');

        IF v_updated_order.payment_method = 'wallet' AND v_order.payment_status IN ('captured', 'partially_refunded') THEN
            SELECT * INTO v_wallet
            FROM public.wallets
            WHERE user_id = v_updated_order.customer_id
            FOR UPDATE;

            IF FOUND THEN
                v_new_balance := ROUND(v_wallet.balance_sar + v_refund_amt, 2);
                UPDATE public.wallets
                SET balance_sar = v_new_balance
                WHERE id = v_wallet.id;

                INSERT INTO public.wallet_transactions (
                    wallet_id, order_id, tx_type, amount_sar, balance_after_sar,
                    reference_id, description_ar, description_en
                )
                VALUES (
                    v_wallet.id,
                    v_updated_order.id,
                    'refund',
                    v_refund_amt,
                    v_new_balance,
                    v_updated_order.order_number,
                    'استرداد مبلغ الطلب رقم ' || v_updated_order.order_number,
                    'Refund for order ' || v_updated_order.order_number
                );
            END IF;
        END IF;
    END IF;

    INSERT INTO public.order_status_events (
        order_id,
        from_status,
        to_status,
        actor_id,
        actor_role,
        notes,
        metadata
    )
    VALUES (
        v_updated_order.id,
        v_order.status,
        p_next_status,
        v_actor_id,
        v_actor_role,
        v_reason,
        jsonb_build_object(
            'source', 'transition_order_status',
            'via_service_role', v_is_service
        )
    );

    PERFORM set_config('banlis.via_transition_rpc', '0', true);
    PERFORM set_config('banlis.skip_status_audit_trigger', '0', true);

    RETURN v_updated_order;
END;
$$;

COMMENT ON FUNCTION public.transition_order_status(uuid, public.order_status, text) IS
    'Enforces role-based order lifecycle transitions and writes immutable order_status_events audit records | تنفيذ انتقالات حالة الطلب مع التحقق من الصلاحيات والتدقيق';

-- =============================================================================
-- 4. Atomic Checkout RPC: place_order_from_cart (إنشاء الطلب ذرياً من السلة)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.place_order_from_cart(
    p_cart_id        uuid,
    p_address_id     uuid,
    p_payment_method public.payment_method_type,
    p_promo_code     text DEFAULT NULL,
    p_tip_sar        numeric DEFAULT 0,
    p_notes          text DEFAULT NULL
)
RETURNS public.orders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_jwt_role            text := current_setting('request.jwt.claim.role', true);
    v_actor_id            uuid := auth.uid();
    v_is_service          boolean := false;
    v_cart                public.carts%ROWTYPE;
    v_addr                public.user_addresses%ROWTYPE;
    v_zone                RECORD;
    v_branch              RECORD;
    v_distance_meters     double precision;
    v_distance_km         numeric(10,4);
    v_cart_item_count     integer;
    v_bad_item            RECORD;
    v_bad_mod             RECORD;
    v_bad_bound           RECORD;
    v_subtotal_sar        numeric(10,2) := 0.00;
    v_delivery_fee_sar    numeric(10,2) := 0.00;
    v_service_fee_sar     numeric(10,2) := 0.00;
    v_tier_fee            numeric(10,2);
    v_promo               public.promo_codes%ROWTYPE;
    v_promo_code_norm     text := NULLIF(upper(trim(COALESCE(p_promo_code, ''))), '');
    v_promo_applied       boolean := false;
    v_user_promo_uses     integer := 0;
    v_promo_discount_sar  numeric(10,2) := 0.00;
    v_promo_saved_sar     numeric(10,2) := 0.00;
    v_tip_sar             numeric(10,2) := ROUND(COALESCE(p_tip_sar, 0.00), 2);
    v_vat_rate            numeric(5,4);
    v_net_merchandise     numeric(12,4);
    v_taxable_base        numeric(12,4);
    v_expected_vat        numeric(10,2);
    v_expected_total      numeric(10,2);
    v_initial_status      public.order_status;
    v_initial_pay_status  public.payment_status_type;
    v_wallet              public.wallets%ROWTYPE;
    v_new_balance         numeric(10,2);
    v_addr_snapshot       jsonb;
    v_order               public.orders%ROWTYPE;
    v_ci                  RECORD;
    v_order_item_id       uuid;
    v_notes               text;
BEGIN
    IF p_cart_id IS NULL OR p_address_id IS NULL OR p_payment_method IS NULL THEN
        RAISE EXCEPTION 'p_cart_id, p_address_id, and p_payment_method are required';
    END IF;

    IF v_tip_sar < 0 THEN
        RAISE EXCEPTION 'Tip amount cannot be negative';
    END IF;

    v_is_service := (v_jwt_role = 'service_role' OR (v_actor_id IS NULL AND current_user IN ('postgres', 'supabase_admin')));

    -- 1) Lock cart and verify ownership
    SELECT * INTO v_cart
    FROM public.carts
    WHERE id = p_cart_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Cart not found: %', p_cart_id;
    END IF;

    IF NOT v_is_service THEN
        IF v_actor_id IS NULL OR (v_cart.customer_id <> v_actor_id AND NOT public.is_admin()) THEN
            RAISE EXCEPTION 'Not authorized to checkout cart %', p_cart_id
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;

    -- 2) Validate delivery address & active KSA delivery zone
    SELECT * INTO v_addr
    FROM public.user_addresses
    WHERE id = p_address_id
      AND user_id = v_cart.customer_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Delivery address % not found for customer', p_address_id;
    END IF;

    SELECT
        dz.id AS zone_id,
        dz.city_id,
        dz.base_delivery_fee_sar,
        dz.per_km_fee_sar,
        dz.surge_multiplier,
        c.default_vat_rate
    INTO v_zone
    FROM public.delivery_zones dz
    JOIN public.cities c ON c.id = dz.city_id
    WHERE dz.is_active = true
      AND c.is_active = true
      AND extensions.ST_Covers(dz.boundary, v_addr.location)
    LIMIT 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Delivery address is outside active Banlis delivery zones';
    END IF;

    -- 3) Validate merchant & branch availability + delivery radius
    SELECT
        b.*,
        m.name_ar AS merchant_name_ar,
        m.name_en AS merchant_name_en,
        m.vat_registration_number,
        m.is_active AS merchant_is_active
    INTO v_branch
    FROM public.merchant_branches b
    JOIN public.merchants m ON m.id = b.merchant_id
    WHERE b.id = v_cart.branch_id;

    IF NOT FOUND OR NOT v_branch.merchant_is_active OR NOT v_branch.is_active THEN
        RAISE EXCEPTION 'Merchant branch is inactive';
    END IF;

    IF NOT v_branch.is_accepting_orders THEN
        RAISE EXCEPTION 'Branch % is currently not accepting orders', v_branch.name_en;
    END IF;

    IF v_branch.city_id <> v_zone.city_id THEN
        RAISE EXCEPTION 'Delivery address city does not match branch city';
    END IF;

    v_distance_meters := extensions.ST_Distance(v_branch.location, v_addr.location);
    IF v_distance_meters > v_branch.delivery_radius_meters THEN
        RAISE EXCEPTION 'Delivery address (% m) exceeds branch delivery radius (% m)',
            ROUND(v_distance_meters), v_branch.delivery_radius_meters;
    END IF;
    v_distance_km := ROUND((v_distance_meters / 1000.0)::numeric, 4);

    -- 4) Validate cart items, menu item availability, modifier validity & min/max bounds
    SELECT COUNT(*) INTO v_cart_item_count
    FROM public.cart_items
    WHERE cart_id = p_cart_id;

    IF v_cart_item_count = 0 THEN
        RAISE EXCEPTION 'Cannot place an order from an empty cart';
    END IF;

    SELECT ci.id, COALESCE(mi.name_en, ci.menu_item_id::text) AS item_name
    INTO v_bad_item
    FROM public.cart_items ci
    LEFT JOIN public.menu_items mi ON mi.id = ci.menu_item_id
    LEFT JOIN public.menu_categories mc ON mc.id = mi.category_id
    WHERE ci.cart_id = p_cart_id
      AND (
          mi.id IS NULL
          OR mi.branch_id <> v_cart.branch_id
          OR mi.is_active = false
          OR mi.is_available = false
          OR mc.id IS NULL
          OR mc.is_active = false
      )
    LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION 'Menu item "%" is unavailable or invalid for this branch', v_bad_item.item_name;
    END IF;

    SELECT cim.cart_item_id, COALESCE(mo.name_en, cim.modifier_option_id::text) AS opt_name
    INTO v_bad_mod
    FROM public.cart_item_modifiers cim
    JOIN public.cart_items ci ON ci.id = cim.cart_item_id
    LEFT JOIN public.modifier_options mo ON mo.id = cim.modifier_option_id
    LEFT JOIN public.modifier_groups mg ON mg.id = mo.modifier_group_id
    LEFT JOIN public.menu_item_modifier_groups mimg
        ON mimg.menu_item_id = ci.menu_item_id AND mimg.modifier_group_id = mg.id
    WHERE ci.cart_id = p_cart_id
      AND (
          mo.id IS NULL
          OR mo.is_available = false
          OR mg.id IS NULL
          OR mg.is_active = false
          OR mg.branch_id <> v_cart.branch_id
          OR mimg.menu_item_id IS NULL
      )
    LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION 'Modifier option "%" is unavailable or invalid for this menu item', v_bad_mod.opt_name;
    END IF;

    SELECT
        mi.name_en AS item_name,
        mg.name_en AS group_name,
        mg.min_selections,
        mg.max_selections,
        COALESCE(SUM(cim.quantity), 0) AS selected_qty
    INTO v_bad_bound
    FROM public.cart_items ci
    JOIN public.menu_items mi ON mi.id = ci.menu_item_id
    JOIN public.menu_item_modifier_groups mimg ON mimg.menu_item_id = ci.menu_item_id
    JOIN public.modifier_groups mg ON mg.id = mimg.modifier_group_id AND mg.is_active = true
    LEFT JOIN public.modifier_options mo ON mo.modifier_group_id = mg.id
    LEFT JOIN public.cart_item_modifiers cim
        ON cim.cart_item_id = ci.id AND cim.modifier_option_id = mo.id
    WHERE ci.cart_id = p_cart_id
    GROUP BY ci.id, mi.name_en, mg.id, mg.name_en, mg.min_selections, mg.max_selections
    HAVING COALESCE(SUM(cim.quantity), 0) < mg.min_selections
        OR COALESCE(SUM(cim.quantity), 0) > mg.max_selections
    LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION 'Modifier selection count (%) for "%" -> "%" must be between % and %',
            v_bad_bound.selected_qty, v_bad_bound.item_name, v_bad_bound.group_name,
            v_bad_bound.min_selections, v_bad_bound.max_selections;
    END IF;

    SELECT COALESCE(SUM(
        ROUND((mi.price_sar + COALESCE(mods.mod_unit_sar, 0.00)) * ci.quantity, 2)
    ), 0.00)
    INTO v_subtotal_sar
    FROM public.cart_items ci
    JOIN public.menu_items mi ON mi.id = ci.menu_item_id
    LEFT JOIN LATERAL (
        SELECT COALESCE(SUM(mo.price_delta_sar * cim.quantity), 0.00) AS mod_unit_sar
        FROM public.cart_item_modifiers cim
        JOIN public.modifier_options mo ON mo.id = cim.modifier_option_id
        WHERE cim.cart_item_id = ci.id
    ) mods ON true
    WHERE ci.cart_id = p_cart_id;

    IF v_subtotal_sar < v_branch.min_order_sar THEN
        RAISE EXCEPTION 'Order subtotal (% SAR) is below branch minimum (% SAR)',
            v_subtotal_sar, v_branch.min_order_sar;
    END IF;

    -- 5) Compute delivery fee (free threshold -> branch distance tiers -> zone rate + surge)
    IF v_branch.free_delivery_threshold_sar IS NOT NULL
       AND v_subtotal_sar >= v_branch.free_delivery_threshold_sar THEN
        v_delivery_fee_sar := 0.00;
    ELSE
        SELECT (t ->> 'fee_sar')::numeric(10,2)
        INTO v_tier_fee
        FROM jsonb_array_elements(COALESCE(v_branch.delivery_fee_rules -> 'tiers', '[]'::jsonb)) AS t
        WHERE (t ->> 'max_km')::numeric >= v_distance_km
        ORDER BY (t ->> 'max_km')::numeric ASC
        LIMIT 1;

        IF v_tier_fee IS NOT NULL THEN
            v_delivery_fee_sar := ROUND(v_tier_fee * COALESCE(v_zone.surge_multiplier, 1.00), 2);
        ELSE
            v_delivery_fee_sar := ROUND(
                (COALESCE(v_branch.base_delivery_fee_sar, v_zone.base_delivery_fee_sar)
                    + (v_distance_km * COALESCE(v_zone.per_km_fee_sar, 0.00)))
                * COALESCE(v_zone.surge_multiplier, 1.00),
                2
            );
        END IF;
    END IF;

    -- 6) Validate & apply promo code
    IF v_promo_code_norm IS NOT NULL THEN
        SELECT * INTO v_promo
        FROM public.promo_codes
        WHERE code = v_promo_code_norm
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Invalid promo code: %', v_promo_code_norm;
        END IF;
        v_promo_applied := true;
    ELSIF v_cart.promo_code_id IS NOT NULL THEN
        SELECT * INTO v_promo
        FROM public.promo_codes
        WHERE id = v_cart.promo_code_id
        FOR UPDATE;

        IF FOUND THEN
            v_promo_applied := true;
        END IF;
    END IF;

    IF v_promo_applied THEN
        IF NOT v_promo.is_active OR now() < v_promo.valid_from OR now() > v_promo.valid_until THEN
            RAISE EXCEPTION 'Promo code % is inactive or expired', v_promo.code;
        END IF;

        IF v_promo.city_id IS NOT NULL AND v_promo.city_id <> v_zone.city_id THEN
            RAISE EXCEPTION 'Promo code % is not valid in this city', v_promo.code;
        END IF;

        IF v_promo.merchant_id IS NOT NULL AND v_promo.merchant_id <> v_branch.merchant_id THEN
            RAISE EXCEPTION 'Promo code % is not valid for this merchant', v_promo.code;
        END IF;

        IF v_subtotal_sar < v_promo.min_order_sar THEN
            RAISE EXCEPTION 'Promo code % requires a minimum order of % SAR', v_promo.code, v_promo.min_order_sar;
        END IF;

        IF v_promo.max_total_uses IS NOT NULL AND v_promo.current_uses >= v_promo.max_total_uses THEN
            RAISE EXCEPTION 'Promo code % has reached its usage limit', v_promo.code;
        END IF;

        SELECT COUNT(*) INTO v_user_promo_uses
        FROM public.promo_redemptions pr
        WHERE pr.promo_code_id = v_promo.id
          AND pr.user_id = v_cart.customer_id;

        IF v_user_promo_uses >= v_promo.max_uses_per_user THEN
            RAISE EXCEPTION 'You have already used promo code % the maximum allowed times', v_promo.code;
        END IF;

        IF v_promo.discount_type = 'percentage' THEN
            v_promo_discount_sar := ROUND(v_subtotal_sar * (v_promo.discount_value / 100.0), 2);
            IF v_promo.max_discount_sar IS NOT NULL THEN
                v_promo_discount_sar := LEAST(v_promo_discount_sar, v_promo.max_discount_sar);
            END IF;
            v_promo_discount_sar := LEAST(v_promo_discount_sar, v_subtotal_sar);
            v_promo_saved_sar := v_promo_discount_sar;
        ELSIF v_promo.discount_type = 'fixed_sar' THEN
            v_promo_discount_sar := LEAST(ROUND(v_promo.discount_value, 2), v_subtotal_sar);
            v_promo_saved_sar := v_promo_discount_sar;
        ELSIF v_promo.discount_type = 'free_delivery' THEN
            v_promo_saved_sar := v_delivery_fee_sar;
            IF v_promo.max_discount_sar IS NOT NULL THEN
                v_promo_saved_sar := LEAST(v_promo_saved_sar, v_promo.max_discount_sar);
            END IF;
            v_delivery_fee_sar := GREATEST(v_delivery_fee_sar - v_promo_saved_sar, 0.00);
            v_promo_discount_sar := 0.00;
        END IF;
    END IF;

    -- 7) Precompute expected totals & validate wallet balance if paying by wallet
    v_vat_rate        := COALESCE(v_zone.default_vat_rate, 0.1500);
    v_net_merchandise := GREATEST(v_subtotal_sar - v_promo_discount_sar, 0.00);
    v_taxable_base    := v_net_merchandise + v_delivery_fee_sar + v_service_fee_sar;
    v_expected_vat    := ROUND(v_taxable_base * v_vat_rate, 2);
    v_expected_total  := ROUND(v_taxable_base + v_expected_vat + v_tip_sar, 2);

    IF p_payment_method = 'cod' THEN
        v_initial_status     := 'placed';
        v_initial_pay_status := 'pending';
    ELSIF p_payment_method = 'wallet' THEN
        SELECT * INTO v_wallet
        FROM public.wallets
        WHERE user_id = v_cart.customer_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Wallet not found for customer';
        END IF;

        IF v_wallet.is_frozen THEN
            RAISE EXCEPTION 'Customer wallet is frozen';
        END IF;

        IF v_wallet.balance_sar < v_expected_total THEN
            RAISE EXCEPTION 'Insufficient wallet balance (% SAR available, % SAR required)',
                v_wallet.balance_sar, v_expected_total;
        END IF;

        v_initial_status     := 'placed';
        v_initial_pay_status := 'captured';
    ELSE
        v_initial_status     := 'pending_payment';
        v_initial_pay_status := 'pending';
    END IF;

    -- 8) Build immutable Saudi National Address snapshot
    v_addr_snapshot := jsonb_build_object(
        'id', v_addr.id,
        'label', v_addr.label,
        'recipient_name', v_addr.recipient_name,
        'recipient_phone_e164', v_addr.recipient_phone_e164,
        'short_address', v_addr.short_address,
        'building_number', v_addr.building_number,
        'street_name_ar', v_addr.street_name_ar,
        'street_name_en', v_addr.street_name_en,
        'district_ar', v_addr.district_ar,
        'district_en', v_addr.district_en,
        'city_name_ar', v_addr.city_name_ar,
        'city_name_en', v_addr.city_name_en,
        'postal_code', v_addr.postal_code,
        'additional_number', v_addr.additional_number,
        'unit_number', v_addr.unit_number,
        'floor_number', v_addr.floor_number,
        'delivery_instructions', v_addr.delivery_instructions
    );

    v_notes := COALESCE(NULLIF(trim(COALESCE(p_notes, '')), ''), v_cart.notes);

    -- 9) Create order row
    INSERT INTO public.orders (
        customer_id,
        merchant_id,
        branch_id,
        city_id,
        delivery_address_id,
        delivery_address_snapshot,
        delivery_location,
        status,
        payment_method,
        payment_status,
        subtotal_sar,
        promo_code_id,
        promo_discount_sar,
        delivery_fee_sar,
        service_fee_sar,
        vat_rate,
        tip_sar,
        commission_pct,
        customer_notes,
        estimated_prep_minutes,
        estimated_delivery_at
    )
    VALUES (
        v_cart.customer_id,
        v_branch.merchant_id,
        v_branch.id,
        v_zone.city_id,
        v_addr.id,
        v_addr_snapshot,
        v_addr.location,
        v_initial_status,
        p_payment_method,
        v_initial_pay_status,
        v_subtotal_sar,
        CASE WHEN v_promo_applied THEN v_promo.id ELSE NULL END,
        v_promo_discount_sar,
        v_delivery_fee_sar,
        v_service_fee_sar,
        v_vat_rate,
        v_tip_sar,
        v_branch.commission_pct,
        v_notes,
        v_branch.avg_prep_time_minutes,
        now() + make_interval(mins => v_branch.avg_prep_time_minutes + 20)
    )
    RETURNING * INTO v_order;

    -- 10) Snapshot order_items & order_item_modifiers
    FOR v_ci IN
        SELECT
            ci.id AS cart_item_id,
            ci.menu_item_id,
            ci.quantity,
            ci.special_instructions,
            mi.name_ar,
            mi.name_en,
            mi.price_sar
        FROM public.cart_items ci
        JOIN public.menu_items mi ON mi.id = ci.menu_item_id
        WHERE ci.cart_id = p_cart_id
        ORDER BY ci.created_at ASC
    LOOP
        INSERT INTO public.order_items (
            order_id,
            menu_item_id,
            item_name_ar,
            item_name_en,
            unit_price_sar,
            quantity,
            line_total_sar,
            special_instructions
        )
        VALUES (
            v_order.id,
            v_ci.menu_item_id,
            v_ci.name_ar,
            v_ci.name_en,
            v_ci.price_sar,
            v_ci.quantity,
            ROUND(v_ci.price_sar * v_ci.quantity, 2),
            v_ci.special_instructions
        )
        RETURNING id INTO v_order_item_id;

        INSERT INTO public.order_item_modifiers (
            order_item_id,
            modifier_group_id,
            modifier_option_id,
            group_name_ar,
            group_name_en,
            option_name_ar,
            option_name_en,
            price_delta_sar,
            quantity
        )
        SELECT
            v_order_item_id,
            mg.id,
            mo.id,
            mg.name_ar,
            mg.name_en,
            mo.name_ar,
            mo.name_en,
            mo.price_delta_sar,
            cim.quantity
        FROM public.cart_item_modifiers cim
        JOIN public.modifier_options mo ON mo.id = cim.modifier_option_id
        JOIN public.modifier_groups mg ON mg.id = mo.modifier_group_id
        WHERE cim.cart_item_id = v_ci.cart_item_id;
    END LOOP;

    SELECT * INTO v_order FROM public.orders WHERE id = v_order.id;

    -- 11) Create initial payments row (and debit wallet atomically if wallet payment)
    IF p_payment_method = 'wallet' THEN
        IF v_wallet.balance_sar < v_order.total_sar THEN
            RAISE EXCEPTION 'Insufficient wallet balance (% SAR available, % SAR required)',
                v_wallet.balance_sar, v_order.total_sar;
        END IF;

        v_new_balance := ROUND(v_wallet.balance_sar - v_order.total_sar, 2);
        UPDATE public.wallets
        SET balance_sar = v_new_balance
        WHERE id = v_wallet.id;

        INSERT INTO public.wallet_transactions (
            wallet_id, order_id, tx_type, amount_sar, balance_after_sar,
            reference_id, description_ar, description_en
        )
        VALUES (
            v_wallet.id,
            v_order.id,
            'payment',
            -v_order.total_sar,
            v_new_balance,
            v_order.order_number,
            'دفع الطلب رقم ' || v_order.order_number,
            'Payment for order ' || v_order.order_number
        );

        INSERT INTO public.payments (
            order_id, customer_id, method, status, amount_sar, gateway_name, paid_at
        )
        VALUES (
            v_order.id, v_order.customer_id, 'wallet', 'captured', v_order.total_sar, 'banlis_wallet', now()
        );
    ELSE
        INSERT INTO public.payments (
            order_id, customer_id, method, status, amount_sar, gateway_name
        )
        VALUES (
            v_order.id,
            v_order.customer_id,
            p_payment_method,
            'pending',
            v_order.total_sar,
            CASE WHEN p_payment_method = 'cod' THEN 'cod' ELSE NULL END
        );
    END IF;

    -- 12) Record promo redemption
    IF v_promo_applied THEN
        INSERT INTO public.promo_redemptions (
            promo_code_id, user_id, order_id, discount_applied_sar
        )
        VALUES (
            v_promo.id, v_order.customer_id, v_order.id, v_promo_saved_sar
        );
    END IF;

    -- 13) Populate ZATCA Phase 1 QR TLV Base64 payload
    PERFORM public.refresh_order_zatca_qr(v_order.id);
    SELECT * INTO v_order FROM public.orders WHERE id = v_order.id;

    -- 14) Clear cart atomically inside the same transaction
    DELETE FROM public.carts WHERE id = p_cart_id;

    RETURN v_order;
END;
$$;

COMMENT ON FUNCTION public.place_order_from_cart(uuid, uuid, public.payment_method_type, text, numeric, text) IS
    'Atomically validates cart, branch, zone, promo & prices; creates order, items, payment & ZATCA QR; clears cart | إنشاء الطلب ذرياً من السلة والتحقق من النطاق والأسعار والخصم';

-- =============================================================================
-- 5. Rider Dispatch RPCs (دوال إسناد وتوصيل المناديب)
-- =============================================================================

CREATE OR REPLACE FUNCTION public.claim_delivery_offer(p_order_id uuid)
RETURNS public.deliveries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_rider_id      uuid := auth.uid();
    v_rider         public.rider_profiles%ROWTYPE;
    v_active_count  integer;
    v_order         public.orders%ROWTYPE;
    v_branch_loc    extensions.geography;
    v_distance_m    integer;
    v_rider_payout  numeric(10,2);
    v_delivery      public.deliveries%ROWTYPE;
    v_existing      public.deliveries%ROWTYPE;
BEGIN
    IF p_order_id IS NULL THEN
        RAISE EXCEPTION 'p_order_id is required';
    END IF;

    IF v_rider_id IS NULL THEN
        RAISE EXCEPTION 'Rider authentication required'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    -- 1) Lock and verify eligible KYC-approved rider
    SELECT * INTO v_rider
    FROM public.rider_profiles
    WHERE id = v_rider_id
    FOR UPDATE;

    IF NOT FOUND OR NOT v_rider.is_active THEN
        RAISE EXCEPTION 'Active rider profile not found'
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF v_rider.kyc_status <> 'approved' THEN
        RAISE EXCEPTION 'Rider KYC is not approved (current status: %)', v_rider.kyc_status
            USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF v_rider.availability = 'offline' THEN
        RAISE EXCEPTION 'Rider must be online to claim a delivery offer';
    END IF;

    SELECT COUNT(*) INTO v_active_count
    FROM public.deliveries d
    WHERE d.rider_id = v_rider_id
      AND d.status IN ('offered', 'accepted', 'arrived_at_merchant', 'picked_up', 'en_route', 'arrived_at_customer');

    IF v_active_count >= v_rider.max_concurrent_deliveries THEN
        RAISE EXCEPTION 'Rider has reached maximum concurrent deliveries (%)', v_rider.max_concurrent_deliveries;
    END IF;

    -- 2) Lock order and verify dispatchable state
    SELECT * INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found: %', p_order_id;
    END IF;

    IF v_order.status NOT IN ('accepted', 'preparing', 'ready_for_pickup') THEN
        RAISE EXCEPTION 'Order % is not ready for rider assignment (status: %)', p_order_id, v_order.status;
    END IF;

    IF v_rider.city_id IS NOT NULL AND v_rider.city_id <> v_order.city_id THEN
        RAISE EXCEPTION 'Rider is assigned to a different city than order %', p_order_id;
    END IF;

    -- 3) Atomically claim existing pending_assignment/offered row OR insert guarded by idx_deliveries_one_active_per_order
    SELECT * INTO v_existing
    FROM public.deliveries
    WHERE order_id = p_order_id
      AND status NOT IN ('rejected', 'cancelled', 'expired', 'failed')
    FOR UPDATE;

    IF FOUND THEN
        IF v_existing.status NOT IN ('pending_assignment', 'offered') THEN
            RAISE EXCEPTION 'Delivery offer for order % is already claimed (status: %)', p_order_id, v_existing.status;
        END IF;

        IF v_existing.rider_id IS NOT NULL AND v_existing.rider_id <> v_rider_id THEN
            RAISE EXCEPTION 'Delivery offer for order % is currently offered to another rider', p_order_id;
        END IF;

        IF v_existing.offer_expires_at IS NOT NULL AND v_existing.offer_expires_at < now() THEN
            RAISE EXCEPTION 'Delivery offer for order % has expired', p_order_id;
        END IF;

        UPDATE public.deliveries
        SET
            rider_id    = v_rider_id,
            status      = 'accepted',
            accepted_at = now()
        WHERE id = v_existing.id
          AND status IN ('pending_assignment', 'offered')
        RETURNING * INTO v_delivery;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Delivery offer for order % was claimed concurrently by another rider', p_order_id;
        END IF;
    ELSE
        SELECT b.location INTO v_branch_loc
        FROM public.merchant_branches b
        WHERE b.id = v_order.branch_id;

        v_distance_m := COALESCE(
            ROUND(extensions.ST_Distance(v_branch_loc, v_order.delivery_location))::integer,
            0
        );
        v_rider_payout := GREATEST(
            ROUND(COALESCE(v_order.delivery_fee_sar, 0.00) * 0.80, 2),
            ROUND(5.00 + (v_distance_m / 1000.0) * 1.50, 2),
            8.00
        );

        BEGIN
            INSERT INTO public.deliveries (
                order_id,
                rider_id,
                status,
                pickup_location,
                dropoff_location,
                distance_meters,
                rider_payout_sar,
                offered_at,
                accepted_at
            )
            VALUES (
                v_order.id,
                v_rider_id,
                'accepted',
                v_branch_loc,
                v_order.delivery_location,
                v_distance_m,
                v_rider_payout,
                now(),
                now()
            )
            RETURNING * INTO v_delivery;
        EXCEPTION
            WHEN unique_violation THEN
                RAISE EXCEPTION 'Delivery offer for order % was claimed concurrently by another rider', p_order_id
                    USING ERRCODE = 'unique_violation';
        END;
    END IF;

    -- 4) Mark rider busy if capacity reached
    IF (v_active_count + 1) >= v_rider.max_concurrent_deliveries THEN
        UPDATE public.rider_profiles
        SET availability = 'busy'
        WHERE id = v_rider_id;
    END IF;

    RETURN v_delivery;
END;
$$;

COMMENT ON FUNCTION public.claim_delivery_offer(uuid) IS
    'Atomically claims an available delivery offer for an approved rider without race conditions | حجز مهمة توصيل للمندوب بشكل ذري آمن من التنافس';

CREATE OR REPLACE FUNCTION public.complete_delivery_with_pod(
    p_delivery_id       uuid,
    p_otp               text,
    p_pod_photo_url     text DEFAULT NULL,
    p_cod_collected_sar numeric DEFAULT NULL
)
RETURNS public.deliveries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_jwt_role        text := current_setting('request.jwt.claim.role', true);
    v_actor_id        uuid := auth.uid();
    v_actor_role      public.user_role;
    v_actor_active    boolean;
    v_is_service      boolean := false;
    v_is_admin        boolean := false;
    v_delivery        public.deliveries%ROWTYPE;
    v_order           public.orders%ROWTYPE;
    v_updated_order   public.orders%ROWTYPE;
    v_pod_photo       text := NULLIF(trim(COALESCE(p_pod_photo_url, '')), '');
    v_otp_clean       text := trim(COALESCE(p_otp, ''));
    v_cod_collected   numeric(10,2) := CASE WHEN p_cod_collected_sar IS NULL THEN NULL ELSE ROUND(p_cod_collected_sar, 2) END;
    v_wallet          public.wallets%ROWTYPE;
    v_new_balance     numeric(10,2);
    v_pod_note        text;
BEGIN
    IF p_delivery_id IS NULL THEN
        RAISE EXCEPTION 'p_delivery_id is required';
    END IF;

    SELECT * INTO v_delivery
    FROM public.deliveries
    WHERE id = p_delivery_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Delivery not found: %', p_delivery_id;
    END IF;

    v_is_service := (v_jwt_role = 'service_role' OR (v_actor_id IS NULL AND current_user IN ('postgres', 'supabase_admin')));
    IF NOT v_is_service THEN
        IF v_actor_id IS NULL THEN
            RAISE EXCEPTION 'Authentication required'
                USING ERRCODE = 'insufficient_privilege';
        END IF;

        SELECT role, is_active INTO v_actor_role, v_actor_active
        FROM public.profiles
        WHERE id = v_actor_id;

        IF NOT FOUND OR NOT COALESCE(v_actor_active, false) THEN
            RAISE EXCEPTION 'Active user profile not found'
                USING ERRCODE = 'insufficient_privilege';
        END IF;

        v_is_admin := (v_actor_role = 'admin');

        IF NOT v_is_admin AND v_delivery.rider_id IS DISTINCT FROM v_actor_id THEN
            RAISE EXCEPTION 'Only the assigned rider or an administrator can complete delivery %', p_delivery_id
                USING ERRCODE = 'insufficient_privilege';
        END IF;
    END IF;

    IF v_delivery.status NOT IN ('picked_up', 'en_route', 'arrived_at_customer') THEN
        RAISE EXCEPTION 'Delivery % cannot be completed from status %', p_delivery_id, v_delivery.status;
    END IF;

    SELECT * INTO v_order
    FROM public.orders
    WHERE id = v_delivery.order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Order not found for delivery %', p_delivery_id;
    END IF;

    IF v_order.status NOT IN ('picked_up', 'arriving') THEN
        RAISE EXCEPTION 'Order % is not out for delivery (status: %)', v_order.id, v_order.status;
    END IF;

    IF v_otp_clean = '' OR v_otp_clean <> v_delivery.delivery_otp_code THEN
        RAISE EXCEPTION 'Invalid delivery OTP code';
    END IF;

    IF v_order.payment_method = 'cod' THEN
        IF v_cod_collected IS NULL THEN
            RAISE EXCEPTION 'COD collected amount is required for cash-on-delivery orders';
        END IF;

        IF v_cod_collected <> v_order.total_sar THEN
            RAISE EXCEPTION 'Collected COD amount (% SAR) must match order total (% SAR)',
                v_cod_collected, v_order.total_sar;
        END IF;

        UPDATE public.payments
        SET
            status           = 'captured',
            paid_at          = COALESCE(paid_at, now()),
            gateway_response = COALESCE(gateway_response, '{}'::jsonb) || jsonb_build_object(
                'cod_collected_sar', v_cod_collected,
                'collected_by_rider_id', v_delivery.rider_id,
                'collected_at', now()
            )
        WHERE order_id = v_order.id
          AND method = 'cod'
          AND status = 'pending';
    END IF;

    IF v_cod_collected IS NOT NULL THEN
        v_pod_note := 'COD collected: ' || v_cod_collected::text || ' SAR';
    END IF;

    UPDATE public.deliveries
    SET
        status              = 'delivered',
        otp_verified_at     = now(),
        pod_photo_url       = COALESCE(v_pod_photo, pod_photo_url),
        pod_notes           = CASE
            WHEN v_pod_note IS NOT NULL AND pod_notes IS NOT NULL THEN pod_notes || ' | ' || v_pod_note
            WHEN v_pod_note IS NOT NULL THEN v_pod_note
            ELSE pod_notes
        END,
        arrived_customer_at = COALESCE(arrived_customer_at, now()),
        delivered_at        = now()
    WHERE id = p_delivery_id
    RETURNING * INTO v_delivery;

    PERFORM set_config('banlis.via_transition_rpc', '1', true);
    PERFORM set_config('banlis.skip_status_audit_trigger', '1', true);

    UPDATE public.orders
    SET
        status         = 'delivered',
        payment_status = CASE
            WHEN payment_method = 'cod' THEN 'captured'
            ELSE payment_status
        END
    WHERE id = v_order.id
    RETURNING * INTO v_updated_order;

    PERFORM public.refresh_order_zatca_qr(v_updated_order.id);

    INSERT INTO public.order_status_events (
        order_id,
        from_status,
        to_status,
        actor_id,
        actor_role,
        notes,
        metadata
    )
    VALUES (
        v_updated_order.id,
        v_order.status,
        'delivered',
        v_actor_id,
        v_actor_role,
        'Delivered with OTP & Proof of Delivery',
        jsonb_build_object(
            'source', 'complete_delivery_with_pod',
            'delivery_id', v_delivery.id,
            'otp_verified', true,
            'pod_photo_url', v_delivery.pod_photo_url,
            'cod_collected_sar', v_cod_collected
        )
    );

    PERFORM set_config('banlis.via_transition_rpc', '0', true);
    PERFORM set_config('banlis.skip_status_audit_trigger', '0', true);

    IF v_delivery.rider_id IS NOT NULL THEN
        UPDATE public.rider_profiles rp
        SET
            total_deliveries = rp.total_deliveries + 1,
            availability     = CASE
                WHEN rp.availability = 'busy' AND NOT EXISTS (
                    SELECT 1 FROM public.deliveries d2
                    WHERE d2.rider_id = v_delivery.rider_id
                      AND d2.id <> v_delivery.id
                      AND d2.status IN ('offered', 'accepted', 'arrived_at_merchant', 'picked_up', 'en_route', 'arrived_at_customer')
                ) THEN 'online'::public.rider_availability
                ELSE rp.availability
            END
        WHERE rp.id = v_delivery.rider_id;

        IF v_delivery.rider_payout_sar > 0 THEN
            SELECT * INTO v_wallet
            FROM public.wallets
            WHERE user_id = v_delivery.rider_id
            FOR UPDATE;

            IF FOUND THEN
                v_new_balance := ROUND(v_wallet.balance_sar + v_delivery.rider_payout_sar, 2);
                UPDATE public.wallets
                SET balance_sar = v_new_balance
                WHERE id = v_wallet.id;

                INSERT INTO public.wallet_transactions (
                    wallet_id, order_id, tx_type, amount_sar, balance_after_sar,
                    reference_id, description_ar, description_en
                )
                VALUES (
                    v_wallet.id,
                    v_order.id,
                    'rider_payout',
                    v_delivery.rider_payout_sar,
                    v_new_balance,
                    v_order.order_number,
                    'أجرة توصيل الطلب رقم ' || v_order.order_number,
                    'Delivery payout for order ' || v_order.order_number
                );
            END IF;
        END IF;
    END IF;

    RETURN v_delivery;
END;
$$;

COMMENT ON FUNCTION public.complete_delivery_with_pod(uuid, text, text, numeric) IS
    'Verifies 4-digit delivery OTP, records POD & COD reconciliation, transitions order to delivered with ZATCA QR, and credits rider payout | تأكيد التسليم برمز التحقق وإثبات التسليم وتحصيل الدفع عند الاستلام';

-- =============================================================================
-- 6. Function Execution Grants (صلاحيات تنفيذ الدوال)
-- =============================================================================

REVOKE ALL ON FUNCTION public.zatca_tlv_tag(integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.zatca_tlv_tag(integer, text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.build_zatca_phase1_tlv_base64(text, text, timestamptz, numeric, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.build_zatca_phase1_tlv_base64(text, text, timestamptz, numeric, numeric) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.refresh_order_zatca_qr(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.refresh_order_zatca_qr(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.is_valid_order_transition(public.order_status, public.order_status) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_valid_order_transition(public.order_status, public.order_status) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.transition_order_status(uuid, public.order_status, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.transition_order_status(uuid, public.order_status, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.place_order_from_cart(uuid, uuid, public.payment_method_type, text, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_order_from_cart(uuid, uuid, public.payment_method_type, text, numeric, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.claim_delivery_offer(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_delivery_offer(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.complete_delivery_with_pod(uuid, text, text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_delivery_with_pod(uuid, text, text, numeric) TO authenticated, service_role;

COMMIT;
