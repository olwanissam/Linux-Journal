-- Schema for linux-journal
-- Run this against your PostgreSQL database

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Entries table
CREATE TABLE IF NOT EXISTS entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title TEXT NOT NULL,
    deleted_at TIMESTAMP WITH TIME ZONE DEFAULT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Paragraphs table (normalized, linked to entries)
CREATE TABLE IF NOT EXISTS paragraphs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    entry_id UUID NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    position INTEGER NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Index for faster paragraph lookups by entry
CREATE INDEX IF NOT EXISTS idx_paragraphs_entry_id ON paragraphs(entry_id);

-- Index for ordering paragraphs by position
CREATE INDEX IF NOT EXISTS idx_paragraphs_position ON paragraphs(entry_id, position);

-- Emotions table (extracted from journal entries)
CREATE TABLE IF NOT EXISTS emotions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    entry_id UUID NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    emotion TEXT NOT NULL,
    temperature DECIMAL(3,2) NOT NULL CHECK (temperature >= 0 AND temperature <= 1),
    confidence DECIMAL(3,2) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
    evidence TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Habits table (extracted from journal entries)
CREATE TABLE IF NOT EXISTS habits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    entry_id UUID NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    habit TEXT NOT NULL,
    frequency TEXT CHECK (frequency IN ('daily', 'weekly', 'monthly', 'rarely', 'unknown')),
    confidence DECIMAL(3,2) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
    evidence TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Index for emotions lookups by entry
CREATE INDEX IF NOT EXISTS idx_emotions_entry_id ON emotions(entry_id);

-- Index for habits lookups by entry
CREATE INDEX IF NOT EXISTS idx_habits_entry_id ON habits(entry_id);
