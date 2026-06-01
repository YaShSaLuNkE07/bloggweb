// Application State
const state = {
  token: localStorage.getItem('token') || null,
  user: JSON.parse(localStorage.getItem('user')) || null,
  posts: [],
  currentPost: null
};

// ==========================================
// REST API HELPERS
// ==========================================
async function apiCall(endpoint, options = {}) {
  const url = `${window.location.origin}${endpoint}`;
  
  // Set default headers
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  
  // Attach JWT token if available
  if (state.token) {
    headers.set('Authorization', `Bearer ${state.token}`);
  }
  
  const config = {
    ...options,
    headers
  };

  try {
    const response = await fetch(url, config);
    const data = await response.json();
    
    if (!response.ok) {
      throw new Error(data.error || 'Something went wrong');
    }
    
    return data;
  } catch (error) {
    console.error(`API Call failed to ${endpoint}:`, error.message);
    throw error;
  }
}

// ==========================================
// TOAST NOTIFICATIONS
// ==========================================
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  
  let iconName = 'info';
  if (type === 'success') iconName = 'check-circle';
  if (type === 'error') iconName = 'alert-circle';
  
  toast.innerHTML = `
    <i data-lucide="${iconName}"></i>
    <span class="toast-message">${message}</span>
    <button class="toast-close">&times;</button>
  `;
  
  container.appendChild(toast);
  lucide.createIcons(); // Instantiates lucide SVG elements
  
  // Auto-remove after 4 seconds
  const timer = setTimeout(() => {
    removeToast(toast);
  }, 4000);
  
  toast.querySelector('.toast-close').addEventListener('click', () => {
    clearTimeout(timer);
    removeToast(toast);
  });
}

function removeToast(toast) {
  toast.style.opacity = '0';
  toast.style.transform = 'translateY(10px)';
  setTimeout(() => {
    if (toast.parentNode) {
      toast.parentNode.removeChild(toast);
    }
  }, 300);
}

// ==========================================
// CLIENT-SIDE ROUTER & VIEW MANAGEMENT
// ==========================================
const views = {
  home: document.getElementById('view-home'),
  postDetails: document.getElementById('view-post-details'),
  editor: document.getElementById('view-editor')
};

function showView(viewName) {
  Object.keys(views).forEach(key => {
    if (key === viewName) {
      views[key].classList.remove('hidden');
    } else {
      views[key].classList.add('hidden');
    }
  });
  
  // Reset window scroll
  window.scrollTo(0, 0);
}

// Route Handler
async function handleRoute() {
  const hash = window.location.hash || '#/';
  
  if (hash === '#/') {
    showView('home');
    await loadPosts();
  } 
  else if (hash === '#/write') {
    if (!state.token) {
      window.location.hash = '#/';
      showToast('You must be logged in to create a post', 'error');
      openModal(document.getElementById('modal-login'));
      return;
    }
    setupEditor('create');
    showView('editor');
  } 
  else if (hash.startsWith('#/edit/')) {
    if (!state.token) {
      window.location.hash = '#/';
      return;
    }
    const postId = hash.split('#/edit/')[1];
    setupEditor('edit', postId);
    showView('editor');
  } 
  else if (hash.startsWith('#/posts/')) {
    const postId = hash.split('#/posts/')[1];
    showView('postDetails');
    await loadPostDetails(postId);
  }
}

// ==========================================
// AUTHENTICATION LOGIC & MODALS
// ==========================================
const loginModal = document.getElementById('modal-login');
const registerModal = document.getElementById('modal-register');

function openModal(modal) {
  modal.classList.remove('hidden');
  document.body.style.overflow = 'hidden'; // Lock background scrolling
}

function closeModal(modal) {
  modal.classList.add('hidden');
  document.body.style.overflow = '';
}

function updateAuthUI() {
  const authButtons = document.getElementById('nav-auth-buttons');
  const userMenu = document.getElementById('nav-user-menu');
  const userGreeting = document.getElementById('user-greeting');
  const authOnlyElements = document.querySelectorAll('.auth-only');
  
  if (state.token && state.user) {
    authButtons.classList.add('hidden');
    userMenu.classList.remove('hidden');
    userGreeting.textContent = `Hi, ${state.user.username}`;
    
    authOnlyElements.forEach(el => el.classList.remove('hidden'));
    
    // Enable comment box if visible
    document.getElementById('comment-form').classList.remove('hidden');
    document.getElementById('comment-login-prompt').classList.add('hidden');
  } else {
    authButtons.classList.remove('hidden');
    userMenu.classList.add('hidden');
    
    authOnlyElements.forEach(el => el.classList.add('hidden'));
    
    // Disable comment box
    document.getElementById('comment-form').classList.add('hidden');
    document.getElementById('comment-login-prompt').classList.remove('hidden');
  }
}

function loginUser(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(user));
  updateAuthUI();
}

function logoutUser() {
  state.token = null;
  state.user = null;
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  updateAuthUI();
  showToast('Logged out successfully', 'info');
  window.location.hash = '#/';
}

// ==========================================
// HOME VIEW: LOAD & RENDER POSTS
// ==========================================
async function loadPosts() {
  const postsGrid = document.getElementById('posts-grid');
  postsGrid.innerHTML = '<div class="loader-container"><div class="loader"></div></div>';
  
  try {
    const data = await apiCall('/api/posts');
    state.posts = data.posts;
    renderPosts(state.posts);
  } catch (error) {
    postsGrid.innerHTML = `
      <div class="empty-state">
        <i data-lucide="alert-circle" class="empty-state-icon text-danger"></i>
        <h3>Failed to load articles</h3>
        <p>There was an error communicating with the server. Please try again later.</p>
        <button id="btn-retry-posts" class="btn btn-outline btn-sm">Retry</button>
      </div>
    `;
    lucide.createIcons();
    document.getElementById('btn-retry-posts')?.addEventListener('click', loadPosts);
  }
}

function renderPosts(postsToRender) {
  const postsGrid = document.getElementById('posts-grid');
  
  if (postsToRender.length === 0) {
    postsGrid.innerHTML = `
      <div class="empty-state">
        <i data-lucide="book-open" class="empty-state-icon"></i>
        <h3>No articles yet</h3>
        <p>Be the first to share your knowledge! Create a post right now.</p>
        <button id="btn-empty-write" class="btn btn-solid btn-sm">Write a Post</button>
      </div>
    `;
    lucide.createIcons();
    document.getElementById('btn-empty-write')?.addEventListener('click', () => {
      window.location.hash = '#/write';
    });
    return;
  }

  postsGrid.innerHTML = postsToRender.map(post => {
    const formattedDate = new Date(post.created_at).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
    const initials = post.author_name ? post.author_name.charAt(0).toUpperCase() : 'U';
    
    return `
      <div class="post-card" data-id="${post.id}">
        <div class="post-card-meta">
          <div class="author-avatar">${initials}</div>
          <span>${post.author_name || 'Anonymous'}</span>
          <span>•</span>
          <span>${formattedDate}</span>
        </div>
        <h3 class="post-card-title">${escapeHTML(post.title)}</h3>
        <p class="post-card-summary">${escapeHTML(post.summary || '')}</p>
        <div class="post-card-footer">
          <span>5 min read</span>
          <span class="read-more">Read Story <i data-lucide="arrow-right"></i></span>
        </div>
      </div>
    `;
  }).join('');
  
  lucide.createIcons();

  // Attach card event listeners
  document.querySelectorAll('.post-card').forEach(card => {
    card.addEventListener('click', () => {
      const postId = card.getAttribute('data-id');
      window.location.hash = `#/posts/${postId}`;
    });
  });
}

// Search Filter
document.getElementById('post-search').addEventListener('input', (e) => {
  const term = e.target.value.toLowerCase().trim();
  if (!term) {
    renderPosts(state.posts);
    return;
  }
  const filtered = state.posts.filter(post => 
    post.title.toLowerCase().includes(term) ||
    (post.summary && post.summary.toLowerCase().includes(term)) ||
    post.content.toLowerCase().includes(term) ||
    (post.author_name && post.author_name.toLowerCase().includes(term))
  );
  renderPosts(filtered);
});

// ==========================================
// DETAILS VIEW: LOAD & RENDER DETAILS & COMMENTS
// ==========================================
async function loadPostDetails(postId) {
  const contentArea = document.getElementById('post-detail-content');
  const commentsList = document.getElementById('comments-list');
  
  contentArea.innerHTML = '<div class="loader"></div>';
  
  try {
    const data = await apiCall(`/api/posts/${postId}`);
    state.currentPost = data.post;
    
    // Fill header information
    document.getElementById('post-detail-title').textContent = data.post.title;
    document.getElementById('post-detail-author').textContent = data.post.author_name || 'Anonymous';
    
    const initials = data.post.author_name ? data.post.author_name.charAt(0).toUpperCase() : 'U';
    document.getElementById('post-detail-avatar').textContent = initials;
    
    const formattedDate = new Date(data.post.created_at).toLocaleDateString(undefined, {
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });
    document.getElementById('post-detail-date').textContent = formattedDate;
    
    // Estimate read time
    const words = data.post.content.trim().split(/\s+/).length;
    const readTime = Math.ceil(words / 200);
    document.getElementById('post-detail-read-time').textContent = `${readTime} min read`;

    // Render Full Content (with safe paragraph parser)
    contentArea.innerHTML = parseMarkdown(data.post.content);

    // Toggle Author Controls (Edit/Delete buttons)
    const authorControls = document.getElementById('post-author-controls');
    if (state.user && data.post.user_id === state.user.id) {
      authorControls.classList.remove('hidden');
    } else {
      authorControls.classList.add('hidden');
    }

    // Render Comments
    renderComments(data.comments);
    
  } catch (error) {
    showToast(error.message, 'error');
    window.location.hash = '#/';
  }
}

function renderComments(comments) {
  const listElement = document.getElementById('comments-list');
  document.getElementById('comments-count').textContent = comments.length;
  
  if (comments.length === 0) {
    listElement.innerHTML = `
      <div style="text-align: center; color: var(--text-muted); padding: 1.5rem 0;">
        No comments yet. Start the conversation!
      </div>
    `;
    return;
  }

  listElement.innerHTML = comments.map(comment => {
    const formattedDate = new Date(comment.created_at).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
    
    const initials = comment.author_name ? comment.author_name.charAt(0).toUpperCase() : 'U';
    
    // Check if current user can delete comment: either commenter or post author
    const canDelete = state.user && (comment.user_id === state.user.id || (state.currentPost && state.currentPost.user_id === state.user.id));
    
    return `
      <div class="comment-item" data-comment-id="${comment.id}">
        <div class="comment-avatar">${initials}</div>
        <div class="comment-content-wrapper">
          <div class="comment-meta">
            <span class="comment-author">${escapeHTML(comment.author_name || 'Anonymous')}</span>
            <span class="comment-date">${formattedDate}</span>
          </div>
          <div class="comment-content">${escapeHTML(comment.content)}</div>
        </div>
        ${canDelete ? `
          <button class="btn-delete-comment" title="Delete Comment">
            <i data-lucide="trash-2"></i>
          </button>
        ` : ''}
      </div>
    `;
  }).join('');
  
  lucide.createIcons();

  // Attach delete buttons listeners
  listElement.querySelectorAll('.btn-delete-comment').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const commentItem = e.target.closest('.comment-item');
      const commentId = commentItem.getAttribute('data-comment-id');
      
      if (confirm('Are you sure you want to delete this comment?')) {
        try {
          await apiCall(`/api/comments/${commentId}`, { method: 'DELETE' });
          showToast('Comment deleted', 'success');
          // Reload detailed post (and comments)
          if (state.currentPost) {
            loadPostDetails(state.currentPost.id);
          }
        } catch (error) {
          showToast(error.message, 'error');
        }
      }
    });
  });
}

// Create Comment Form Submit Handler
document.getElementById('comment-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const textarea = document.getElementById('comment-textarea');
  const content = textarea.value;
  
  if (!content.trim() || !state.currentPost) return;
  
  try {
    await apiCall(`/api/posts/${state.currentPost.id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content })
    });
    
    textarea.value = '';
    showToast('Comment added', 'success');
    loadPostDetails(state.currentPost.id);
  } catch (error) {
    showToast(error.message, 'error');
  }
});

// ==========================================
// EDITOR VIEW: SETUP, CREATE & UPDATE
// ==========================================
function setupEditor(mode, postId = null) {
  const form = document.getElementById('post-editor-form');
  const editorTitle = document.getElementById('editor-view-title');
  const submitBtn = document.getElementById('btn-editor-submit');
  
  // Clear elements
  form.reset();
  document.getElementById('edit-post-id').value = '';
  
  if (mode === 'create') {
    editorTitle.textContent = 'Draft a new story';
    submitBtn.textContent = 'Publish Story';
  } 
  else if (mode === 'edit' && postId) {
    editorTitle.textContent = 'Edit your story';
    submitBtn.textContent = 'Save Changes';
    document.getElementById('edit-post-id').value = postId;
    
    // Fill the inputs from cached list
    const post = state.posts.find(p => p.id == postId) || state.currentPost;
    if (post) {
      document.getElementById('post-title').value = post.title;
      document.getElementById('post-summary').value = post.summary || '';
      document.getElementById('post-content').value = post.content;
    } else {
      showToast('Error loading post into editor', 'error');
      window.location.hash = '#/';
    }
  }
}

// Editor Submit Handler
document.getElementById('post-editor-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const postId = document.getElementById('edit-post-id').value;
  const title = document.getElementById('post-title').value;
  const summary = document.getElementById('post-summary').value;
  const content = document.getElementById('post-content').value;
  
  const bodyData = { title, content, summary };
  const isEditing = !!postId;
  
  try {
    let response;
    if (isEditing) {
      response = await apiCall(`/api/posts/${postId}`, {
        method: 'PUT',
        body: JSON.stringify(bodyData)
      });
      showToast('Post updated successfully', 'success');
      window.location.hash = `#/posts/${postId}`;
    } else {
      response = await apiCall('/api/posts', {
        method: 'POST',
        body: JSON.stringify(bodyData)
      });
      showToast('Post published successfully', 'success');
      window.location.hash = `#/posts/${response.post.id}`;
    }
  } catch (error) {
    showToast(error.message, 'error');
  }
});

// Delete Post Action
document.getElementById('btn-delete-post').addEventListener('click', async () => {
  if (!state.currentPost) return;
  
  if (confirm('Are you sure you want to delete this story? This cannot be undone.')) {
    try {
      await apiCall(`/api/posts/${state.currentPost.id}`, { method: 'DELETE' });
      showToast('Story deleted', 'success');
      window.location.hash = '#/';
    } catch (error) {
      showToast(error.message, 'error');
    }
  }
});

// Edit Button Click Action
document.getElementById('btn-edit-post').addEventListener('click', () => {
  if (state.currentPost) {
    window.location.hash = `#/edit/${state.currentPost.id}`;
  }
});

// Editor Cancel Handler
document.getElementById('btn-editor-cancel').addEventListener('click', () => {
  const postId = document.getElementById('edit-post-id').value;
  if (postId) {
    window.location.hash = `#/posts/${postId}`;
  } else {
    window.location.hash = '#/';
  }
});

// ==========================================
// WINDOW LISTENERS & EVENT ATTACHMENTS
// ==========================================

// Global Auth Submit forms
document.getElementById('form-login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const identifier = document.getElementById('login-identifier').value;
  const password = document.getElementById('login-password').value;
  
  try {
    const data = await apiCall('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password })
    });
    
    loginUser(data.token, data.user);
    closeModal(loginModal);
    showToast(`Welcome back, ${data.user.username}!`, 'success');
    
    // If on details view, reload to allow commenting
    if (window.location.hash.startsWith('#/posts/')) {
      handleRoute();
    }
  } catch (error) {
    showToast(error.message, 'error');
  }
});

document.getElementById('form-register').addEventListener('submit', async (e) => {
  e.preventDefault();
  const username = document.getElementById('register-username').value;
  const email = document.getElementById('register-email').value;
  const password = document.getElementById('register-password').value;
  
  try {
    const data = await apiCall('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, email, password })
    });
    
    loginUser(data.token, data.user);
    closeModal(registerModal);
    showToast(`Account created. Welcome, ${data.user.username}!`, 'success');
    
    if (window.location.hash.startsWith('#/posts/')) {
      handleRoute();
    }
  } catch (error) {
    showToast(error.message, 'error');
  }
});

// Modals Trigger Handlers
document.getElementById('btn-login-modal').addEventListener('click', () => openModal(loginModal));
document.getElementById('btn-register-modal').addEventListener('click', () => openModal(registerModal));

document.getElementById('btn-close-login').addEventListener('click', () => closeModal(loginModal));
document.getElementById('btn-close-register').addEventListener('click', () => closeModal(registerModal));

document.getElementById('link-to-register').addEventListener('click', (e) => {
  e.preventDefault();
  closeModal(loginModal);
  openModal(registerModal);
});

document.getElementById('link-to-login').addEventListener('click', (e) => {
  e.preventDefault();
  closeModal(registerModal);
  openModal(loginModal);
});

// Comment Login Redirect Prompt triggers
document.getElementById('link-comment-login').addEventListener('click', (e) => {
  e.preventDefault();
  openModal(loginModal);
});

document.getElementById('link-comment-register').addEventListener('click', (e) => {
  e.preventDefault();
  openModal(registerModal);
});

// Close Modals on overlay click
window.addEventListener('click', (e) => {
  if (e.target === loginModal) closeModal(loginModal);
  if (e.target === registerModal) closeModal(registerModal);
});

// Write Navigation Action
document.getElementById('nav-write').addEventListener('click', () => {
  window.location.hash = '#/write';
});

// Log out Action
document.getElementById('btn-logout').addEventListener('click', logoutUser);

// Logo Home Action
document.getElementById('nav-logo').addEventListener('click', (e) => {
  e.preventDefault();
  window.location.hash = '#/';
});

document.getElementById('nav-home').addEventListener('click', () => {
  window.location.hash = '#/';
});

document.getElementById('btn-back-home').addEventListener('click', () => {
  window.location.hash = '#/';
});

document.getElementById('hero-get-started').addEventListener('click', () => {
  if (state.token) {
    window.location.hash = '#/write';
  } else {
    openModal(registerModal);
  }
});

// Handle Routing Events
window.addEventListener('hashchange', handleRoute);
window.addEventListener('load', () => {
  updateAuthUI();
  handleRoute();
  lucide.createIcons();
});

// ==========================================
// STRING PARSING & FORMATTING UTILS (XSS SAFE)
// ==========================================
function escapeHTML(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function parseMarkdown(text) {
  if (!text) return '';
  // Basic HTML escape
  let escaped = escapeHTML(text);
  
  // Standard paragraph split by double newlines, retaining <br> for single newlines
  const paragraphs = escaped.split(/\n\n+/);
  return paragraphs
    .map(p => {
      const cleanP = p.trim().replace(/\n/g, '<br>');
      return `<p>${cleanP}</p>`;
    })
    .join('');
}
