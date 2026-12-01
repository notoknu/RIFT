-- Additive project revisions, public projections, moderated updates and in-app follows.
-- Apply out of band before the new Worker, with no financial or external delivery activation.
CREATE TABLE IF NOT EXISTS workspace_projects(id TEXT PRIMARY KEY,wallet TEXT NOT NULL,version INTEGER NOT NULL,publication_blocked INTEGER NOT NULL DEFAULT 0,public_document TEXT,published_digest TEXT,published_version INTEGER,published_at INTEGER,created INTEGER NOT NULL,updated INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS projects_wallet ON workspace_projects(wallet,updated DESC,id);
CREATE TABLE IF NOT EXISTS project_revisions(project_id TEXT NOT NULL,version INTEGER NOT NULL,document TEXT NOT NULL,digest TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(project_id,version));
CREATE TABLE IF NOT EXISTS project_updates(id TEXT PRIMARY KEY,project_id TEXT NOT NULL,wallet TEXT NOT NULL,body TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('pending','published','hidden')),created INTEGER NOT NULL,moderated INTEGER,moderation_version INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS updates_project ON project_updates(project_id,state,id);
CREATE INDEX IF NOT EXISTS updates_wallet ON project_updates(wallet,created);

CREATE TABLE IF NOT EXISTS project_follows(wallet TEXT NOT NULL,project_id TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(wallet,project_id));
CREATE TABLE IF NOT EXISTS project_inbox_reads(wallet TEXT NOT NULL,update_id TEXT NOT NULL,moderation_version INTEGER NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(wallet,update_id,moderation_version));
