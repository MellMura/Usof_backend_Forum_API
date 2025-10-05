const Comment = require('../models/Comment');
const Post = require('../models/Post');
const Block = require('../models/Block');
const User = require('../models/User');

//helper
async function mapLoginsToIds(logins = []) {
  if (!logins.length) return new Map();
  const placeholders = logins.map(() => '?').join(', ');
  const rows = await User.query(
    `SELECT id, login FROM users WHERE login IN (${placeholders})`,
    logins
  );
  const map = new Map();
  for (const r of rows || []) map.set(r.login, Number(r.id));
  return map;
}

function parseLocked(v) {
  if (v === true || v === 1) return 1;
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase();
    if (s === '1' || s === 'true' || s === 'on') return 1;
  }
  return 0;
}

exports.getAllComments = async (req, res) => {
  try {
    const post_id = req.params.post_id;
    //admins can see all comments, even inactive ones and normal users only see active
    const isAdmin = req.user?.status === 'admin';
    const viewerId = req.user?.id || null;

    const post = await Post.findById(post_id);
    
    if (!post || (!isAdmin && post.status !== 'active')) {
      return res.status(404).json({ error: 'Post not found' });
    }

    const comments = isAdmin ? await Comment.findByPost(post_id) : await Comment.findActiveForPost(post_id);

    if (!viewerId || !Array.isArray(comments) || !comments.length) {
      return res.json(comments || []);
    }

    //doesn't show comments of users who i blocked or who blocked me
    const uniqueAuthors = [...new Set(comments.map(c => c.author).filter(Boolean))];
    const loginToId = await mapLoginsToIds(uniqueAuthors);
    const blockedMe = new Set(await Block.listBlockers(viewerId));
    const iBlocked = new Set(await Block.getBlockedUsers(viewerId));

    const filtered = comments.filter(c => {
      const uid = loginToId.get(c.author);

      if (!uid) return true;
      if (iBlocked.has(uid)) return false;
      if (blockedMe.has(uid)) return false;
      return true;
    });

    return res.json(filtered);

  } catch (e) {
    res.status(500).json({ error: 'Failed to fetch comments' });
  }
};

exports.getCommentById = async (req, res) => {
  try{
    const comment_id = req.params.comment_id;
    const isAdmin = req.user?.status === 'admin';
    const viewerId = req.user?.id || null;
    const comment = await Comment.findById(comment_id);
      
    if (!comment) return res.status(404).json({ error: 'Comment not found' });
  
    //only admins can see an inactive comments or comments under inactive posts by id 
    const parentPost = await Post.findById(comment.post_id);
    if (!parentPost || (!isAdmin && (parentPost.status !== 'active' || comment.status !== 'active'))) {
      return res.status(404).json({ error: 'Comment not found' });
    }

    //filter out the comments of blocked users
    if (!isAdmin && viewerId) {
      const [row] = await User.query(`SELECT id FROM users WHERE login = ? LIMIT 1`, [comment.author]);
      const authorId = row?.id ? Number(row.id) : null;
     
      if (authorId && authorId !== viewerId) {
        const blocked = await Block.isBlockedEither(viewerId, authorId);
        if (blocked) return res.status(404).json({ error: 'Comment not found' });
      }
    }
  
    res.json(comment);
  } catch {
    res.status(500).json({ error: 'Failed to fetch comment' });
  }
};

exports.createNewComment = async (req, res) => {
  try {
    const post_id = req.params.post_id;
    const { content, status, locked } = req.body || {};
    const isAdmin = req.user?.status === 'admin';
    const author = req.user?.login || req.body?.author;

    if (!author || !content) {
      return res.status(400).json({ error: 'Missing author or content' });
    }
    if (content.length > 5000) {
      return res.status(400).json({ error: 'Content of the comment is too long' });
    }
    
    const post = await Post.findById(post_id);

    if (!post || (!isAdmin && post.status !== 'active')) {
      return res.status(404).json({ error: 'Post not found' });
    }
    if (Number(post.locked) === 1 || post.locked === true) {
      return res.status(400).json({ error: 'Post is locked. New comments are not allowed.' });
    }

    //no need to restrict commenting on blocked posts, because users won't be able to see them on the front anyway??

    const id = await Comment.create({ post_id, author, content, status: 'active', locked });
    const created = await Comment.findById(id);
    res.status(200).json(created);
  } catch (e){
    console.error(e);
    res.status(500).json({ error: 'Failed to create comment' });
  }
};

exports.updateCommentByAuthor = async (req, res) => {
  try {
    const comment_id = req.params.comment_id;
    const me = req.user?.login;
    if (!me) return res.status(400).json({ error: 'Not authenticated' });

    if ('status' in (req.body || {})) {
      return res.status(400).json({ error: 'Not enough rights to change status' });
    }

    const body = req.body || {};
    const wantContent = Object.prototype.hasOwnProperty.call(body, 'content');
    const wantLocked = Object.prototype.hasOwnProperty.call(body, 'locked');
    if (!wantContent && !wantLocked) {
      return res.status(400).json({ error: 'Nothing to update' });
    }

    const comment = await Comment.findById(comment_id);
    if (!comment) return res.status(404).json({ error: 'Comment not found' });

    if (comment.author !== me) {
      return res.status(400).json({ error: 'Not enough rights to edit this comment' });
    }


    const parentPost = await Post.findById(comment.post_id);
    if (!parentPost || parentPost.status !== 'active') {
      return res.status(404).json({ error: 'Comment not found' });
    }

    if (Number(parentPost.locked) === 1 || parentPost.locked === true) {
      return res.status(423).json({ error: 'Post is locked. Editing comments is not allowed.' });
    }

    if (wantLocked) {
      const incoming = parseLocked(body.locked);
      const isLockedNow = Number(comment.locked) === 1;
      if (isLockedNow) {
        if(incoming === 1) {
          return res.status(400).json({error: 'Comment is already locked'});
        }
        
        if(wantContent) {
          return res.status(400).json({ error: 'Unlock first, then edit content in a separate request' });
        }

        await Comment.setLocked(comment_id, 0);
        const unlocked = await Comment.findById(comment_id);
        return res.status(200).json(unlocked);
      } else {
        await Comment.setLocked(comment_id, incoming);
      }
    }

    if (wantContent) {
      const text = String(body.content).trim();
      if (!text) return res.status(400).json({ error: 'Content cannot be empty' });
      if (text.length > 5000) return res.status(400).json({ error: 'Content is too long' });

      const fresh = await Comment.findById(comment_id);
      
      if (Number(fresh.locked) === 1) {
        return res.status(400).json({ error: 'Comment is locked.' });
      }

      await Comment.updateContent(comment_id, text);
    }
    const updated = await Comment.findById(comment_id);

    return res.status(200).json(updated);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Failed to update comment' });
  }
};

exports.updateCommentByAdmin = async (req, res) => {
  try {
    const comment_id = req.params.comment_id;
    const isAdmin = req.user?.status === 'admin';
    if (!isAdmin) return res.status(400).json({ error: 'This action is admin only' });

    const comment = await Comment.findById(comment_id);
    if (!comment) return res.status(404).json({ error: 'Comment not found' });

    if ('content' in (req.body || {}) || 'author' in (req.body || {})) {
      return res.status(400).json({ error: 'Only status and locked can be changed here' });
    }

    const { status, locked } = req.body || {};
    let touched = false;

    if (status !== undefined) {
      if (!['active', 'inactive'].includes(String(status))) {
        return res.status(400).json({ error: 'Invalid status' });
      }
      const changed = await Comment.updateStatus(comment_id, status);
      if (!changed) return res.status(404).json({ error: 'Comment not found' });
      touched = true;
    }

    if (locked !== undefined) {
      const lockedVal = parseLocked(locked);
      await Comment.setLocked(comment_id, lockedVal);
      touched = true;
    }

    if (!touched) return res.status(400).json({ error: 'Nothing to update' });

    const updated = await Comment.findById(comment_id);
    return res.status(200).json(updated);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Failed to update comment as an admin' });
  }
};


exports.deleteComment = async (req, res) => {
  try {
    const meLogin = req.user?.login;
    const isAdmin = req.user?.status === 'admin';
    if (!meLogin) return res.status(401).json({ error: 'Not authenticated' });

    const commentId = req.params.comment_id;
    const comment = await Comment.findById(commentId);
    if (!comment) return res.status(404).json({ error: 'Comment not found' });

    if (!isAdmin) {
      const post = await Post.findById(comment.post_id);
      const isCommentAuthor = comment.author === meLogin;
      const isPostAuthor    = post?.author === meLogin;

      if (!isCommentAuthor && !isPostAuthor) {
        return res.status(403).json({ error: 'Not enough rights to delete this comment' });
      }
    }

    const del = await Comment.deleteById(commentId);
    if (!del) return res.status(404).json({ error: 'Comment not found' });

    return res.status(200).end();
  } catch (e) {
    console.error('[deleteComment] error:', e);
    return res.status(500).json({ error: 'Failed to delete comment' });
  }
};

