CREATE TABLE notebooks(id TEXT PRIMARY KEY, name TEXT NOT NULL, parent TEXT, path TEXT UNIQUE NOT NULL);
CREATE TABLE notes(id TEXT PRIMARY KEY, notebook TEXT NOT NULL, path TEXT UNIQUE NOT NULL, revision TEXT NOT NULL, title TEXT NOT NULL, excerpt TEXT NOT NULL, created TEXT NOT NULL, modified TEXT NOT NULL, deleted INTEGER);
CREATE INDEX notes_recent ON notes(deleted, modified DESC, id);
CREATE TABLE tags(name TEXT PRIMARY KEY);
CREATE TABLE note_tags(note TEXT NOT NULL, tag TEXT NOT NULL, PRIMARY KEY(note,tag));
CREATE INDEX by_tag ON note_tags(tag,note);
CREATE VIRTUAL TABLE search USING fts5(id UNINDEXED,title,body,tokenize='unicode61 remove_diacritics 2');
