const Model = require('./Model');
const db = require('../db');

class Comment extends Model {
  constructor() {
    super("comments");
  }

  static async idsByAuthorLogin(login) {
    const rows = await this.query(`SELECT id FROM comments WHERE author = ?`, [login]);
    return (rows || []).map(r => r.id);
  }

  static async findAll() {
    const result = await this.query(
      `SELECT id, post_id, author, created_at, status, content
      FROM comments ORDER BY id`
    );
    if (result.length === 0) return null;
    return result;
  }

  static async findAllActive() {
    const result = await this.query(
      `SELECT id, post_id, author, created_at, status, content
      FROM comments
      WHERE status = 'active'
      ORDER BY id`
    );
    if (result.length === 0) return null;
    return result;
  }

  static async findById(id) {
    const rows = await this.query(
      `SELECT id, post_id, author, created_at, status, content, locked
      FROM comments WHERE id = ?`, [id]
    );

    if (rows.length === 0) return null;

    return rows[0];
  }

  static async findByPost(post_id) {
    const result = await this.query(
      `SELECT id, post_id, author, created_at, status, content
      FROM comments WHERE post_id = ?
      ORDER BY id`, [post_id]
    );

    if (result.length === 0) return null;
    return result;
  }

  static async findActiveForPost(post_id) {
    const result = await this.query(
      `SELECT id, post_id, author, created_at, status, content
      FROM comments
      WHERE post_id = ? AND status = 'active'
      ORDER BY id`,
      [post_id]
    );

    if (result.length === 0) return null;
    return result;
  }

  static async create({ post_id, author, content, status = 'active', locked = 0}) {
    const [res] = await db.query(
      `INSERT INTO comments (post_id, author, status, content, locked)
      VALUES (?, ?, ?, ?, ?)`,
      [post_id, author, status, content, locked ? 1 : 0]
    );
    return res.insertId;
  }

  static async updateStatus(id, status) {
    const [res] = await db.query(
      `UPDATE comments SET status = ? WHERE id = ?`,
      [status, id]
    );
    return res.affectedRows;
  }

  static async updateContent(id, content) {
    const [res] = await db.query(
      `UPDATE comments SET content = ? WHERE id = ?`,
      [content, id]
    );
    return res.affectedRows;
  }


  static async deleteById(id) {
    const [res] = await db.query(
      `DELETE FROM comments WHERE id = ?`,
      [id]
    );

    return res.affectedRows;
  }

  static async deleteByPost(post_id) {
    const [res] = await db.query(
      `DELETE FROM comments WHERE post_id = ?`,
      [post_id]
    );

    return res.affectedRows;
  }

  static async setLocked(id, locked) {
    const [res] = await db.query(`UPDATE comments SET locked = ? WHERE id = ?`, [locked ? 1 : 0, id]);
    return res.affectedRows;
  }
}

module.exports = Comment;