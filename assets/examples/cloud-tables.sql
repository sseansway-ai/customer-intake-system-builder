-- 云数据库镜像表与 RLS 授权示例
-- 说明：权限实际由 Express 中间件把关，RLS 仅纵深防御。
-- 在 WorkBuddy 云服务中执行；applicationId 由运行环境提供。

-- 客户主表
CREATE TABLE IF NOT EXISTS public.customers (
  id text PRIMARY KEY,
  name text NOT NULL DEFAULT '',
  company text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  data jsonb NOT NULL DEFAULT '{}',
  updated_at text NOT NULL,
  created_at text NOT NULL
);
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customers TO authenticated, anon;
DROP POLICY IF EXISTS customers_all ON customers;
CREATE POLICY customers_all ON customers FOR ALL TO authenticated, anon USING (true) WITH CHECK (true);

-- 账号第三副本（常被遗漏授权，匿名通道会 42501）
CREATE TABLE IF NOT EXISTS public.users (
  id bigint PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'user',
  status text NOT NULL DEFAULT 'active',
  created_at text NOT NULL,
  last_login_at text,
  updated_at text NOT NULL,
  origin text
);
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.users TO authenticated, anon;
DROP POLICY IF EXISTS users_all ON users;
CREATE POLICY users_all ON users FOR ALL TO authenticated, anon USING (true) WITH CHECK (true);

-- 待审核注册
CREATE TABLE IF NOT EXISTS public.registration_requests (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'user',
  status text NOT NULL DEFAULT 'pending',
  submitted_at text NOT NULL,
  reviewed_at text,
  reviewed_by text,
  review_note text NOT NULL DEFAULT '',
  notify_status text NOT NULL DEFAULT 'pending',
  notify_error text NOT NULL DEFAULT '',
  created_at text NOT NULL,
  updated_at text NOT NULL
);
ALTER TABLE public.registration_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.registration_requests TO authenticated, anon;
DROP POLICY IF EXISTS registration_requests_all ON registration_requests;
CREATE POLICY registration_requests_all ON registration_requests FOR ALL TO authenticated, anon USING (true) WITH CHECK (true);

-- 系统设置与历史
CREATE TABLE IF NOT EXISTS public.app_settings (
  key text PRIMARY KEY,
  value text NOT NULL,
  updated_at text NOT NULL
);
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_settings TO authenticated, anon;
DROP POLICY IF EXISTS app_settings_all ON app_settings;
CREATE POLICY app_settings_all ON app_settings FOR ALL TO authenticated, anon USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.customer_history (
  id bigint PRIMARY KEY,
  customer_id bigint,
  action text NOT NULL,
  detail text NOT NULL DEFAULT '',
  actor_id bigint,
  created_at text NOT NULL
);
ALTER TABLE public.customer_history ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.customer_history TO authenticated, anon;
DROP POLICY IF EXISTS customer_history_all ON customer_history;
CREATE POLICY customer_history_all ON customer_history FOR ALL TO authenticated, anon USING (true) WITH CHECK (true);

-- 注意：客户 id 使用原生序列时，指定 id 导入后需推进序列：
-- SELECT setval(pg_get_serial_sequence('customers','id'), <max_id>);
