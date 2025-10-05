import AdminJS from 'adminjs'
import AdminJSExpress from '@adminjs/express'
import mysql from 'mysql2/promise'

import { RawDatabase, RawSQLResource } from './raw-adapter.mjs'
import { authenticate } from './auth.mjs'

import UserModel from '../models/User.js'
import PostModel from '../models/Post.js'
import CommentModel from '../models/Comment.js'
import CategoryModel from '../models/Category.js'
import Like from '../models/Like.js'

import { userResource } from './resources/user.mjs'
import { postResource } from './resources/post.mjs'
import { commentResource } from './resources/comment.mjs'
import { categoryResource } from './resources/category.mjs'
import { postLikeResource } from './resources/postLikes.mjs'
import { commentLikeResource } from './resources/commentLikes.mjs'

AdminJS.registerAdapter({ Database: RawDatabase, Resource: RawSQLResource })

const catRows = await CategoryModel.query(
  'SELECT id, name FROM categories ORDER BY name'
);
const categoryChoices = (catRows || []).map(r => ({
  value: String(r.id),
  label: r.name,
}));

const postRows = await PostModel.query(
  'SELECT id, title FROM posts ORDER BY created_at DESC LIMIT 500'
)
const postChoices = (postRows || []).map(r => ({
  value: Number(r.id),
  label: `${r.id} — ${r.title?.slice(0, 60) || ''}`,
}));

const userRows = await UserModel.query('SELECT id, login FROM users ORDER BY id');

const userChoices = (userRows || []).map(r => ({
  value: String(r.id),
  label: r.login 
}));

const commentRows = await CommentModel.query(
  "SELECT id, post_id, author, content FROM comments ORDER BY created_at DESC LIMIT 500"
)

const commentChoices = (commentRows || []).map(r => ({
  value: String(r.id),
  label: `${r.id} — post:${r.post_id} — ${r.author}: ${(r.content || '').slice(0, 50)}${(r.content || '').length > 50 ? '…' : ''}`,
}))

const pool = await mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
});

const UsersTable = new RawSQLResource({
  table: 'users',
  primaryKey: 'id',
  db: pool,
  columns: [
    { path: 'id', isId: true, type: 'number' },
    { path: 'login' },
    { path: 'password' },
    { path: 'full_name' },
    { path: 'email' },
    { path: 'email_verified', type: 'boolean' },
    { path: 'pic_url' },
    { path: 'rating', type: 'number' },
    { path: 'status' },
  ],
});

const PostsTable = new RawSQLResource({
  table: 'posts',
  primaryKey: 'id',
  db: pool,
  columns: [
    { path: 'id', isId: true, type: 'number' },
    { path: 'author' },
    { path: 'title' },
    { path: 'created_at', type: 'datetime', isEditable: false },
    { path: 'status' },
    { path: 'content' },
    { path: 'locked', type: 'boolean' },
  ],
});


const CommentsTable = new RawSQLResource({
  table: 'comments',
  primaryKey: 'id',
  db: pool,
  columns: [
    { path: 'id', isId: true, type: 'number' },
    { path: 'post_id', type: 'number' },
    { path: 'author' },
    { path: 'created_at', type: 'datetime' },
    { path: 'status' },
    { path: 'content' },
    { path: 'locked', type: 'boolean' },
  ],
});

const CategoriesTable = new RawSQLResource({
  table: 'categories',
  primaryKey: 'id',
  db: pool,
  columns: [
    { path: 'id', isId: true, type: 'number' },
    { path: 'name' },
    { path: 'description' },
  ],
});

const PostLikesTable = new RawSQLResource({
  table: 'post_likes',
  primaryKey: 'post_id',
  db: pool,
  columns: [
    { path: 'post_id', type: 'number' },
    { path: 'user_id', type: 'number' },
    { path: 'author' },
    { path: 'created_at', type: 'datetime' },
    { path: 'type' },
  ],
});

const CommentLikesTable = new RawSQLResource({
  table: 'comment_likes',
  primaryKey: 'comment_id',
  db: pool,
  columns: [
    { path: 'comment_id', type: 'number' },
    { path: 'user_id', type: 'number' },
    { path: 'created_at', type: 'datetime' },
    { path: 'type' },
  ],
});

export const admin = new AdminJS({
  rootPath: '/admin',
  resources: [
    userResource(UsersTable),
    postResource(PostsTable, categoryChoices),
    commentResource(CommentsTable, postChoices),
    categoryResource(CategoriesTable),
    postLikeResource(PostLikesTable, { postChoices, userChoices }),
    commentLikeResource(CommentLikesTable, { commentChoices }),
  ],
});

export async function buildAdminRouter() {
  return AdminJSExpress.buildAuthenticatedRouter(
    admin,
    { authenticate, cookiePassword: process.env.SESSION_SECRET },
    null,
    {
      secret: process.env.SESSION_SECRET,
      resave: false,
      saveUninitialized: false,
      cookie: { secure: true, sameSite: 'none' },
    }
  )
};
