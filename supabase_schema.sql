-- ====================================================================
-- Holamaatu (Maize Advisory) - Supabase Database Schema
-- Run this script in your Supabase SQL Editor (Dashboard > SQL Editor)
-- ====================================================================

-- 1. Create 'farmers' table
CREATE TABLE IF NOT EXISTS public.farmers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    location TEXT DEFAULT 'Dharwad',
    stage TEXT DEFAULT 'Sowing',
    soil TEXT DEFAULT 'Black Soil',
    sowing_date TEXT,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

ALTER TABLE public.farmers ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE public.farmers ADD COLUMN IF NOT EXISTS sowing_date TEXT;

-- 2. Create 'chat_logs' table to persist authenticated farmer interactions
CREATE TABLE IF NOT EXISTS public.chat_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    farmer_id TEXT REFERENCES public.farmers(id) ON DELETE CASCADE,
    sender TEXT NOT NULL CHECK (sender IN ('user', 'bot')),
    message TEXT NOT NULL,
    advisory JSONB,
    created_at TIMESTAMPTZ DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- 3. Indexes for fast query lookup
CREATE INDEX IF NOT EXISTS idx_farmers_email ON public.farmers(email);
CREATE INDEX IF NOT EXISTS idx_farmers_phone ON public.farmers(phone);
CREATE INDEX IF NOT EXISTS idx_chat_logs_farmer_id ON public.chat_logs(farmer_id);
CREATE INDEX IF NOT EXISTS idx_chat_logs_created_at ON public.chat_logs(created_at);

-- 4. Enable Row Level Security (RLS)
ALTER TABLE public.farmers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_logs ENABLE ROW LEVEL SECURITY;

-- 5. Drop old permissive policies
DROP POLICY IF EXISTS "Allow anon all on farmers" ON public.farmers;
DROP POLICY IF EXISTS "Allow anon all on chat_logs" ON public.chat_logs;
DROP POLICY IF EXISTS "Users can manage own farmer profile" ON public.farmers;
DROP POLICY IF EXISTS "Users can manage own chat logs" ON public.chat_logs;

-- 6. Strict user-level authorization policies:
-- Only the currently authenticated user (matching auth.uid()) can read/write their own rows.
-- Anonymous / guest requests cannot query or modify registered farmer profiles.
CREATE POLICY "Users can manage own farmer profile"
    ON public.farmers
    FOR ALL
    TO authenticated
    USING (auth.uid()::text = id)
    WITH CHECK (auth.uid()::text = id);

CREATE POLICY "Users can manage own chat logs"
    ON public.chat_logs
    FOR ALL
    TO authenticated
    USING (auth.uid()::text = farmer_id)
    WITH CHECK (auth.uid()::text = farmer_id);

-- 7. Trigger to automatically update 'updated_at' timestamp on profile changes
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = timezone('utc'::text, now());
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS on_farmer_updated ON public.farmers;
CREATE TRIGGER on_farmer_updated
    BEFORE UPDATE ON public.farmers
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_updated_at();
