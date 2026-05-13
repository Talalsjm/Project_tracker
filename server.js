const express = require('express');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');

const app = express();
const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data.db');

let db;
let saveTimer;

function saveDb() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { fs.writeFileSync(DB_PATH, Buffer.from(db.export())); } catch (e) { console.error('DB save error:', e.message); }
  }, 300);
}

function run(sql, params = []) { db.run(sql, params); saveDb(); }

function get(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const row = stmt.step() ? stmt.getAsObject() : null;
  stmt.free();
  return row;
}

function all(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function insert(sql, params = []) {
  db.run(sql, params);
  const row = get('SELECT last_insert_rowid() as id');
  saveDb();
  return row?.id;
}

let clients = [];
function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  clients = clients.filter(c => { try { c.write(msg); return true; } catch { return false; } });
}

async function startServer() {
  const SQL = await initSqlJs();
  db = fs.existsSync(DB_PATH) ? new SQL.Database(fs.readFileSync(DB_PATH)) : new SQL.Database();

  db.run(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL, status TEXT DEFAULT 'active',
      color INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL, author TEXT NOT NULL, text TEXT NOT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (project_id) REFERENCES projects(id)
    );
  `);

  const count = get('SELECT COUNT(*) as c FROM projects');
  if (!count || count.c == 0) {
    const d = (da, ha = 0) => new Date(Date.now() - da*86400000 - ha*3600000).toISOString().replace('T',' ').slice(0,19);
    const p1 = insert("INSERT INTO projects (name,status,color) VALUES (?,?,?)", ['Solar Farm Phase 1','active',0]);
    const p2 = insert("INSERT INTO projects (name,status,color) VALUES (?,?,?)", ['Office Renovation','hold',1]);
    const p3 = insert("INSERT INTO projects (name,status,color) VALUES (?,?,?)", ['Villa Project – Riffa','active',2]);
    db.run("INSERT INTO updates (project_id,author,text,created_at) VALUES (?,?,?,?)",[p1,'Ahmed','Site survey completed. Coordinates confirmed with municipality.',d(3)]);
    db.run("INSERT INTO updates (project_id,author,text,created_at) VALUES (?,?,?,?)",[p1,'Sara','Structural drawings submitted to EWA for review.',d(1)]);
    db.run("INSERT INTO updates (project_id,author,text,created_at) VALUES (?,?,?,?)",[p1,'Ahmed','EWA approved the PV design. Moving to procurement stage.',d(0,2)]);
    db.run("INSERT INTO updates (project_id,author,text,created_at) VALUES (?,?,?,?)",[p2,'Khalid','Awaiting permits from municipality. Expected next week.',d(5)]);
    db.run("INSERT INTO updates (project_id,author,text,created_at) VALUES (?,?,?,?)",[p3,'Noor','Foundation work started. Contractor on site.',d(2)]);
    db.run("INSERT INTO updates (project_id,author,text,created_at) VALUES (?,?,?,?)",[p3,'Noor','First floor columns poured successfully.',d(0,5)]);
    saveDb();
  }

  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/sse', (req, res) => {
    res.setHeader('Content-Type','text/event-stream');
    res.setHeader('Cache-Control','no-cache');
    res.setHeader('Connection','keep-alive');
    res.flushHeaders();
    clients.push(res);
    const ka = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 25000);
    req.on('close', () => { clearInterval(ka); clients = clients.filter(c => c !== res); });
  });

  app.get('/api/projects', (req, res) => {
    res.json(all(`SELECT p.id,p.name,p.status,p.color,p.created_at,COUNT(u.id) as update_count
      FROM projects p LEFT JOIN updates u ON u.project_id=p.id GROUP BY p.id ORDER BY p.created_at DESC`));
  });

  app.post('/api/projects', (req, res) => {
    const { name, status = 'active' } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'Name required' });
    const colorIdx = (get('SELECT COUNT(*) as c FROM projects')?.c || 0) % 6;
    const id = insert('INSERT INTO projects (name,status,color) VALUES (?,?,?)', [name.trim(), status, colorIdx]);
    const project = { ...get('SELECT * FROM projects WHERE id=?', [id]), update_count: 0 };
    broadcast('project_added', project);
    res.json(project);
  });

  app.patch('/api/projects/:id', (req, res) => {
    const proj = get('SELECT * FROM projects WHERE id=?', [req.params.id]);
    if (!proj) return res.status(404).json({ error: 'Not found' });
    run('UPDATE projects SET name=?,status=? WHERE id=?', [req.body.name||proj.name, req.body.status||proj.status, req.params.id]);
    const updated = get('SELECT * FROM projects WHERE id=?', [req.params.id]);
    broadcast('project_updated', updated);
    res.json(updated);
  });

  app.delete('/api/projects/:id', (req, res) => {
    run('DELETE FROM updates WHERE project_id=?', [req.params.id]);
    run('DELETE FROM projects WHERE id=?', [req.params.id]);
    broadcast('project_deleted', { id: parseInt(req.params.id) });
    res.json({ ok: true });
  });

  app.get('/api/projects/:id/updates', (req, res) => {
    res.json(all('SELECT * FROM updates WHERE project_id=? ORDER BY created_at DESC', [req.params.id]));
  });

  app.post('/api/projects/:id/updates', (req, res) => {
    const { author, text } = req.body;
    if (!author || !text) return res.status(400).json({ error: 'Author and text required' });
    if (!get('SELECT id FROM projects WHERE id=?', [req.params.id])) return res.status(404).json({ error: 'Project not found' });
    const id = insert('INSERT INTO updates (project_id,author,text) VALUES (?,?,?)', [req.params.id, author.trim(), text.trim()]);
    const update = get('SELECT * FROM updates WHERE id=?', [id]);
    broadcast('update_added', { project_id: parseInt(req.params.id), update });
    res.json(update);
  });

  app.delete('/api/updates/:id', (req, res) => {
    const upd = get('SELECT * FROM updates WHERE id=?', [req.params.id]);
    if (!upd) return res.status(404).json({ error: 'Not found' });
    run('DELETE FROM updates WHERE id=?', [req.params.id]);
    broadcast('update_deleted', { id: parseInt(req.params.id), project_id: upd.project_id });
    res.json({ ok: true });
  });

  app.listen(PORT, () => console.log(`Project Tracker running on http://localhost:${PORT}`));
}

startServer().catch(err => { console.error('Startup error:', err); process.exit(1); });
