const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// 内存占位存储
const store = new Map();
let nextId = 1;

// 模拟“加密”接口
app.post('/api/encrypt', (req, res) => {
  const { content } = req.body || {};
  if (typeof content !== 'string') return res.status(400).json({ error: 'bad' });
  return res.json({ encryped: `encryped:${content}` });
});

// 模拟“解密”接口
app.post('/api/decrypt', (req, res) => {
  const { encryped } = req.body || {};
  if (typeof encryped !== 'string') return res.status(400).json({ error: 'bad' });
  const prefix = 'encryped:';
  const content = encryped.startsWith(prefix) ? encryped.slice(prefix.length) : encryped;
  return res.json({ content });
});

// 占位存储
app.post('/api/store', (req, res) => {
  const { encryped } = req.body || {};
  if (typeof encryped !== 'string') return res.status(400).json({ error: 'bad' });
  const id = String(nextId++);
  store.set(id, encryped);
  return res.json({ id });
});

app.get('/api/content/:id', (req, res) => {
  const id = req.params.id;
  if (!store.has(id)) return res.status(404).json({ error: 'not found' });
  return res.json({ encryped: store.get(id) });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log('server', PORT));


