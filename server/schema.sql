-- 私人创作书案。只增加 wuxia_ 前缀资源，不修改现有业务表。
-- CloudBase 的 RPC 网关不保证检查 EXECUTE 权限，因此每个公开函数都验证身份及白名单。
CREATE SCHEMA IF NOT EXISTS wuxia_private;
REVOKE ALL ON SCHEMA wuxia_private FROM PUBLIC, anon, authenticated;

CREATE TABLE public.wuxia_owners (
  owner_uid text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true
);
CREATE TABLE public.wuxia_documents (
  owner_uid text PRIMARY KEY REFERENCES public.wuxia_owners(owner_uid),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  -- 原文保存：jsonb 会改变字段顺序，影响旧编辑器的内容指纹。
  pack_text text,
  updated_at timestamptz,
  device_name text NOT NULL DEFAULT ''
);
CREATE TABLE public.wuxia_backups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ordinal bigint GENERATED ALWAYS AS IDENTITY,
  owner_uid text NOT NULL REFERENCES public.wuxia_owners(owner_uid),
  revision bigint NOT NULL,
  pack_text text NOT NULL,
  title text NOT NULL,
  reason text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX wuxia_backup_owner_time ON public.wuxia_backups(owner_uid, ordinal DESC);
ALTER TABLE public.wuxia_owners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wuxia_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wuxia_backups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wuxia_owners, public.wuxia_documents, public.wuxia_backups FROM PUBLIC, anon, authenticated;
CREATE POLICY wuxia_document_owner ON public.wuxia_documents USING (owner_uid = auth.uid()::text);
CREATE POLICY wuxia_backup_owner ON public.wuxia_backups USING (owner_uid = auth.uid()::text);

CREATE FUNCTION wuxia_private.owner_uid() RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_uid text;
BEGIN
  v_uid := auth.uid()::text;
  IF auth.role() IS DISTINCT FROM 'authenticated' OR v_uid IS NULL OR v_uid = '' THEN
    RAISE EXCEPTION 'WUXIA_LOGIN_REQUIRED' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.wuxia_owners WHERE owner_uid = v_uid AND enabled) THEN
    RAISE EXCEPTION 'WUXIA_OWNER_REQUIRED' USING ERRCODE = '42501';
  END IF;
  RETURN v_uid;
END $$;

CREATE FUNCTION wuxia_private.check_pack(p_pack_text text) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE p jsonb;
BEGIN
  IF p_pack_text IS NULL OR octet_length(p_pack_text) > 25000000 THEN
    RAISE EXCEPTION 'WUXIA_INVALID_PACK';
  END IF;
  p := p_pack_text::jsonb;
  IF jsonb_typeof(p) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p->'attrs') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p->'events') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p->'endings') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p->'startAge') IS DISTINCT FROM 'number'
    OR jsonb_typeof(p->'maxAge') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'WUXIA_INVALID_PACK';
  END IF;
  RETURN p;
END $$;

CREATE FUNCTION wuxia_private.trim_backups(p_uid text) RETURNS void
LANGUAGE sql SET search_path = pg_catalog AS $$
  DELETE FROM public.wuxia_backups WHERE owner_uid = p_uid AND id IN (
    SELECT id FROM public.wuxia_backups WHERE owner_uid = p_uid
    ORDER BY ordinal DESC OFFSET 100
  );
$$;

CREATE FUNCTION public.wuxia_sync_read(p_known_revision bigint DEFAULT -1, p_known_etag text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_uid text := wuxia_private.owner_uid(); d public.wuxia_documents; v_etag text;
BEGIN
  SELECT * INTO d FROM public.wuxia_documents WHERE owner_uid = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('revision', 0, 'packText', NULL, 'updatedAt', NULL, 'deviceName', '', 'etag', md5(''));
  END IF;
  -- 内容标记用于缓存核对，不用于认证。数据库恢复后即使版号相同，也须重新比较正文。
  v_etag := md5(coalesce(d.pack_text, ''));
  IF d.revision = p_known_revision AND v_etag = p_known_etag THEN RETURN jsonb_build_object('notModified', true); END IF;
  RETURN jsonb_build_object('revision', d.revision, 'packText', d.pack_text, 'updatedAt', d.updated_at, 'deviceName', d.device_name, 'etag', v_etag);
END $$;

CREATE FUNCTION public.wuxia_sync_write(p_pack_text text, p_base_revision bigint, p_device_name text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_uid text := wuxia_private.owner_uid(); d public.wuxia_documents; p jsonb;
BEGIN
  p := wuxia_private.check_pack(p_pack_text);
  IF p_base_revision IS NULL OR p_base_revision < 0 OR length(p_device_name) > 64 OR p_device_name IS NULL THEN
    RAISE EXCEPTION 'WUXIA_INVALID_INPUT';
  END IF;
  INSERT INTO public.wuxia_documents(owner_uid) VALUES (v_uid) ON CONFLICT DO NOTHING;
  SELECT * INTO d FROM public.wuxia_documents WHERE owner_uid = v_uid FOR UPDATE;
  IF d.revision <> p_base_revision THEN
    RETURN jsonb_build_object('conflict', true, 'document', jsonb_build_object('revision', d.revision, 'packText', d.pack_text, 'updatedAt', d.updated_at, 'deviceName', d.device_name, 'etag', md5(coalesce(d.pack_text, ''))));
  END IF;
  IF d.pack_text IS NOT NULL THEN
    INSERT INTO public.wuxia_backups(owner_uid, revision, pack_text, title, reason)
    VALUES (v_uid, d.revision, d.pack_text, left(coalesce(d.pack_text::jsonb->>'title', '未命名作品'), 200), '更新前自动备份');
  END IF;
  UPDATE public.wuxia_documents SET revision = revision + 1, pack_text = p_pack_text,
    updated_at = clock_timestamp(), device_name = p_device_name WHERE owner_uid = v_uid RETURNING * INTO d;
  PERFORM wuxia_private.trim_backups(v_uid);
  RETURN jsonb_build_object('revision', d.revision, 'packText', d.pack_text, 'updatedAt', d.updated_at, 'deviceName', d.device_name, 'etag', md5(d.pack_text));
END $$;

CREATE FUNCTION public.wuxia_sync_archive(p_pack_text text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_uid text := wuxia_private.owner_uid(); p jsonb; v_id uuid;
BEGIN
  p := wuxia_private.check_pack(p_pack_text);
  -- 与写入共用同一把行锁，确保并发时也只保留最近 100 份。
  INSERT INTO public.wuxia_documents(owner_uid) VALUES (v_uid) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM public.wuxia_documents WHERE owner_uid = v_uid FOR UPDATE;
  INSERT INTO public.wuxia_backups(owner_uid, revision, pack_text, title, reason)
  SELECT v_uid, revision, p_pack_text, left(coalesce(p->>'title', '未命名作品'), 200), '冲突处理前保留本机分支'
  FROM public.wuxia_documents WHERE owner_uid = v_uid RETURNING id INTO v_id;
  PERFORM wuxia_private.trim_backups(v_uid);
  RETURN jsonb_build_object('id', v_id);
END $$;

CREATE FUNCTION public.wuxia_sync_backups() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_uid text := wuxia_private.owner_uid(); result jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'revision', revision, 'savedAt', saved_at, 'reason', reason) ORDER BY ordinal DESC), '[]'::jsonb)
    INTO result FROM public.wuxia_backups WHERE owner_uid = v_uid;
  RETURN result;
END $$;

CREATE FUNCTION public.wuxia_sync_backup(p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_uid text := wuxia_private.owner_uid(); v_text text;
BEGIN
  SELECT pack_text INTO v_text FROM public.wuxia_backups WHERE id = p_id AND owner_uid = v_uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'WUXIA_BACKUP_NOT_FOUND'; END IF;
  RETURN jsonb_build_object('packText', v_text);
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA wuxia_private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.wuxia_sync_read(bigint,text), public.wuxia_sync_write(text,bigint,text), public.wuxia_sync_archive(text), public.wuxia_sync_backups(), public.wuxia_sync_backup(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wuxia_sync_read(bigint,text), public.wuxia_sync_write(text,bigint,text), public.wuxia_sync_archive(text), public.wuxia_sync_backups(), public.wuxia_sync_backup(uuid) TO authenticated;
