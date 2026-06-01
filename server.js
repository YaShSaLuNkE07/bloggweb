const express = require('express');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('./database');

require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'blogweb_super_secret_jwt_token_2026';

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// JWT Authentication Middleware
function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }
    req.user = user;
    next();
  });
}

// ==========================================
// AUTHENTICATION ENDPOINTS
// ==========================================

// Register User
app.post('/api/auth/register', async (req, res) => {
  const { username, email, password } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  if (username.length < 3) {
    return res.status(400).json({ error: 'Username must be at least 3 characters' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const sql = `
      INSERT INTO users (username, email, password_hash)
      VALUES (?, ?, ?)
    `;
    const result = await db.run(sql, [username.trim(), email.trim().toLowerCase(), hashedPassword]);
    
    // Auto-login user after successful registration by issuing a token
    const token = jwt.sign({ id: result.id, username: username.trim() }, JWT_SECRET, { expiresIn: '7d' });
    
    res.status(201).json({
      message: 'Registration successful',
      token,
      user: { id: result.id, username }
    });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed: users.username')) {
      return res.status(400).json({ error: 'Username is already taken' });
    }
    if (err.message.includes('UNIQUE constraint failed: users.email')) {
      return res.status(400).json({ error: 'Email is already registered' });
    }
    console.error('Registration error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Login User
app.post('/api/auth/login', async (req, res) => {
  const { identifier, password } = req.body; // identifier can be username or email

  if (!identifier || !password) {
    return res.status(400).json({ error: 'Email/Username and password are required' });
  }

  try {
    // Search user by email or username
    const sql = `
      SELECT * FROM users
      WHERE email = ? OR username = ?
    `;
    const user = await db.get(sql, [identifier.trim().toLowerCase(), identifier.trim()]);

    if (!user) {
      return res.status(401).json({ error: 'Invalid username/email or password' });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid username/email or password' });
    }

    const token = jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '7d' });

    res.json({
      message: 'Login successful',
      token,
      user: { id: user.id, username: user.username }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get Current User Profile
app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = await db.get('SELECT id, username, email, created_at FROM users WHERE id = ?', [req.user.id]);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({ user });
  } catch (err) {
    console.error('Fetch profile error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ==========================================
// BLOG POST ENDPOINTS
// ==========================================

// Get All Posts
app.get('/api/posts', async (req, res) => {
  try {
    const sql = `
      SELECT posts.*, users.username as author_name 
      FROM posts 
      JOIN users ON posts.user_id = users.id 
      ORDER BY posts.created_at DESC
    `;
    const posts = await db.all(sql);
    res.json({ posts });
  } catch (err) {
    console.error('Fetch posts error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get Single Post (and increment views or retrieve comment count if desired)
app.get('/api/posts/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const postSql = `
      SELECT posts.*, users.username as author_name 
      FROM posts 
      JOIN users ON posts.user_id = users.id 
      WHERE posts.id = ?
    `;
    const post = await db.get(postSql, [id]);

    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }

    // Get comments for this post
    const commentsSql = `
      SELECT comments.*, users.username as author_name 
      FROM comments 
      JOIN users ON comments.user_id = users.id 
      WHERE comments.post_id = ? 
      ORDER BY comments.created_at ASC
    `;
    const comments = await db.all(commentsSql, [id]);

    res.json({ post, comments });
  } catch (err) {
    console.error('Fetch single post error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create Post
app.post('/api/posts', authenticateToken, async (req, res) => {
  const { title, content, summary } = req.body;

  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content are required' });
  }

  // Auto-generate summary from content if not provided
  const cleanSummary = summary || content.substring(0, 150) + (content.length > 150 ? '...' : '');

  try {
    const sql = `
      INSERT INTO posts (user_id, title, content, summary)
      VALUES (?, ?, ?, ?)
    `;
    const result = await db.run(sql, [req.user.id, title.trim(), content.trim(), cleanSummary.trim()]);
    res.status(201).json({
      message: 'Post created successfully',
      post: {
        id: result.id,
        user_id: req.user.id,
        title,
        content,
        summary: cleanSummary,
        created_at: new Date().toISOString()
      }
    });
  } catch (err) {
    console.error('Create post error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Update Post
app.put('/api/posts/:id', authenticateToken, async (req, res) => {
  const { id } = req.params;
  const { title, content, summary } = req.body;

  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content are required' });
  }

  const cleanSummary = summary || content.substring(0, 150) + (content.length > 150 ? '...' : '');

  try {
    // Check if post exists and user is author
    const post = await db.get('SELECT * FROM posts WHERE id = ?', [id]);
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }

    if (post.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized to edit this post' });
    }

    const sql = `
      UPDATE posts 
      SET title = ?, content = ?, summary = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `;
    await db.run(sql, [title.trim(), content.trim(), cleanSummary.trim(), id]);
    res.json({ message: 'Post updated successfully' });
  } catch (err) {
    console.error('Update post error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete Post
app.post('/api/posts/:id/delete', authenticateToken, async (req, res) => {
  // Using POST route for deletions simplifies action triggers from client (or just DELETE)
  // Let's support both DELETE /api/posts/:id and POST /api/posts/:id/delete for client ease.
  return deletePostHandler(req, res);
});

app.delete('/api/posts/:id', authenticateToken, async (req, res) => {
  return deletePostHandler(req, res);
});

async function deletePostHandler(req, res) {
  const { id } = req.params;
  try {
    const post = await db.get('SELECT * FROM posts WHERE id = ?', [id]);
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }

    if (post.user_id !== req.user.id) {
      return res.status(403).json({ error: 'Unauthorized to delete this post' });
    }

    await db.run('DELETE FROM posts WHERE id = ?', [id]);
    res.json({ message: 'Post deleted successfully' });
  } catch (err) {
    console.error('Delete post error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}

// ==========================================
// COMMENT ENDPOINTS
// ==========================================

// Get Comments for Post
app.get('/api/posts/:postId/comments', async (req, res) => {
  const { postId } = req.params;
  try {
    const sql = `
      SELECT comments.*, users.username as author_name 
      FROM comments 
      JOIN users ON comments.user_id = users.id 
      WHERE comments.post_id = ? 
      ORDER BY comments.created_at ASC
    `;
    const comments = await db.all(sql, [postId]);
    res.json({ comments });
  } catch (err) {
    console.error('Fetch comments error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create Comment
app.post('/api/posts/:postId/comments', authenticateToken, async (req, res) => {
  const { postId } = req.params;
  const { content } = req.body;

  if (!content || !content.trim()) {
    return res.status(400).json({ error: 'Comment content is required' });
  }

  try {
    // Check if post exists
    const post = await db.get('SELECT id FROM posts WHERE id = ?', [postId]);
    if (!post) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const sql = `
      INSERT INTO comments (post_id, user_id, content)
      VALUES (?, ?, ?)
    `;
    const result = await db.run(sql, [postId, req.user.id, content.trim()]);
    
    // Fetch comment with user info to return to frontend
    const newComment = await db.get(`
      SELECT comments.*, users.username as author_name 
      FROM comments 
      JOIN users ON comments.user_id = users.id 
      WHERE comments.id = ?
    `, [result.id]);

    res.status(201).json({
      message: 'Comment added successfully',
      comment: newComment
    });
  } catch (err) {
    console.error('Create comment error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Delete Comment
app.delete('/api/comments/:commentId', authenticateToken, async (req, res) => {
  const { commentId } = req.params;
  try {
    const comment = await db.get('SELECT * FROM comments WHERE id = ?', [commentId]);
    if (!comment) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    // Get post owner to allow them to delete comments too
    const post = await db.get('SELECT user_id FROM posts WHERE id = ?', [comment.post_id]);
    
    // Check if user is commenter OR post author
    const isCommentAuthor = comment.user_id === req.user.id;
    const isPostAuthor = post && post.user_id === req.user.id;

    if (!isCommentAuthor && !isPostAuthor) {
      return res.status(403).json({ error: 'Unauthorized to delete this comment' });
    }

    await db.run('DELETE FROM comments WHERE id = ?', [commentId]);
    res.json({ message: 'Comment deleted successfully' });
  } catch (err) {
    console.error('Delete comment error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Serve frontend SPA index for any other unhandled routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Server
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
