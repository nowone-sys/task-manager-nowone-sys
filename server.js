const express = require('express');
const path = require('path');
const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const PRIORITIES = ['高', '中', '低'];

// 配置了 Supabase 环境变量就用云端存储，否则用内存存储兜底
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY;
let supabase = null;
if (SUPABASE_URL && SUPABASE_KEY) {
  const { createClient } = require('@supabase/supabase-js');
  supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
}

let memoryTasks = [];
let nextId = 1;

// 获取任务列表（支持 ?priority=高/中/低 筛选）
app.get('/api/tasks', async (req, res) => {
  const { priority } = req.query;
  try {
    if (supabase) {
      let query = supabase.from('tasks').select('*').order('created_at', { ascending: true });
      if (priority && priority !== '全部') query = query.eq('priority', priority);
      const { data, error } = await query;
      if (error) throw error;
      return res.json(data);
    }
    const list = priority && priority !== '全部'
      ? memoryTasks.filter(t => t.priority === priority)
      : memoryTasks;
    res.json(list);
  } catch (e) {
    res.status(500).json({ error: e.message || '加载失败' });
  }
});

// 新增任务
app.post('/api/tasks', async (req, res) => {
  const title = String((req.body && req.body.title) || '').trim();
  const priority = (req.body && req.body.priority) || '中';
  if (!title) return res.status(400).json({ error: '任务标题不能为空' });
  if (!PRIORITIES.includes(priority)) return res.status(400).json({ error: '优先级不合法' });
  try {
    if (supabase) {
      const { data, error } = await supabase
        .from('tasks')
        .insert({ title, priority, completed: false })
        .select()
        .single();
      if (error) throw error;
      return res.status(201).json(data);
    }
    const task = { id: nextId++, title, priority, completed: false, created_at: new Date().toISOString() };
    memoryTasks.push(task);
    res.status(201).json(task);
  } catch (e) {
    res.status(500).json({ error: e.message || '添加失败' });
  }
});

// 更新完成状态
app.patch('/api/tasks/:id', async (req, res) => {
  const id = req.params.id;
  const completed = !!(req.body && req.body.completed);
  try {
    if (supabase) {
      const { data, error } = await supabase
        .from('tasks')
        .update({ completed })
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      return res.json(data);
    }
    const task = memoryTasks.find(t => String(t.id) === String(id));
    if (!task) return res.status(404).json({ error: '任务不存在' });
    task.completed = completed;
    res.json(task);
  } catch (e) {
    res.status(500).json({ error: e.message || '更新失败' });
  }
});

// 删除任务
app.delete('/api/tasks/:id', async (req, res) => {
  const id = req.params.id;
  try {
    if (supabase) {
      const { data, error } = await supabase
        .from('tasks')
        .delete()
        .eq('id', id)
        .select();
      if (error) throw error;
      return res.json({ ok: true, deleted: data });
    }
    const index = memoryTasks.findIndex(t => String(t.id) === String(id));
    if (index === -1) return res.status(404).json({ error: '任务不存在' });
    const [removed] = memoryTasks.splice(index, 1);
    res.json({ ok: true, deleted: removed });
  } catch (e) {
    res.status(500).json({ error: e.message || '删除失败' });
  }
});

// 首页展示任务管理界面
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`服务器已启动：http://localhost:${PORT}`);
  });
}

module.exports = app;
