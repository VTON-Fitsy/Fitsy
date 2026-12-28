-- Lưu thông tin nhận tiền theo thời điểm tạo đơn. RLS của payment_orders tiếp tục áp dụng.
alter table public.payment_orders
  drop constraint if exists payment_orders_provider_check;

alter table public.payment_orders
  add constraint payment_orders_provider_check check (provider in ('payos', 'momo', 'bank_transfer')),
  add column bank_transfer_details jsonb;

create unique index payment_orders_pending_bank_transfer
  on public.payment_orders (user_id, plan_id)
  where provider = 'bank_transfer' and status = 'pending';

create index payment_orders_bank_transfer_review
  on public.payment_orders (created_at)
  where provider = 'bank_transfer' and status = 'pending' and user_id is not null;

-- Ghi nhận người đối soát trong cùng giao dịch với lần cấp quyền lợi.
alter table public.admin_audit_logs drop constraint if exists admin_audit_logs_action_check;
alter table public.admin_audit_logs add constraint admin_audit_logs_action_check
  check (action in ('user.role_changed', 'user.status_changed', 'user.credits_changed', 'user.plan_changed',
                    'user.posts_hidden', 'report.resolved', 'report.dismissed',
                    'koc_post.approved', 'koc_post.rejected', 'koc_post.unpublished', 'koc_post.sample_passed',
                    'shop_product.approved', 'shop_product.rejected', 'user.koc_trust_changed',
                    'feature_flag.changed', 'billing.ledger_exported', 'billing.transfer_confirmed'));
