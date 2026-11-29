-- Pending reservations prevent concurrent checkouts; a completed purchase remains used after a refund.
-- Only confirmed failed/expired orders release the reservation.
CREATE UNIQUE INDEX IF NOT EXISTS order_body_mini_once_per_user
ON "order" (user_id)
WHERE plan_id = 'bodyMini' AND status IN ('pending', 'paid', 'refunded');
