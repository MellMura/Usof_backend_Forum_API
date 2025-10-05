// admin/raw-adapter.mjs
import { BaseResource, BaseDatabase, BaseProperty, BaseRecord } from 'adminjs'

class RawProperty extends BaseProperty {
  constructor(def) {
    super({ path: def.path })
    this.def = def
  }
  name()            { return this.def.path }
  path()            { return this.def.path }
  isId()            { return !!this.def.isId }
  type()            { return this.def.type || 'string' }
  isSortable()      { return this.def.isSortable !== false }
  isEditable()      { return this.def.isEditable !== false }
  availableValues() { return null }
  subProperties()   { return [] }
}

export class RawSQLResource extends BaseResource {
  static isAdapterFor(obj) { return obj && obj.table && obj.db }

  constructor({ table, primaryKey, db, columns }) {
    super(table)
    this.table = table
    this.primaryKey = primaryKey
    this.db = db

    const cols = Array.isArray(columns) ? [...columns] : []

    const pkIdx = cols.findIndex(c => c.path === primaryKey)
    if (pkIdx === -1) {
      cols.unshift({ path: primaryKey, isId: true, type: 'number' })
    } else {
      cols[pkIdx] = { ...cols[pkIdx], isId: true }
    }

    this._properties = cols.map(c => new RawProperty(c))
    this._propMap = new Map(this._properties.map(p => [p.path(), p]))
  }

  databaseName() { return 'mysql' }
  databaseType() { return 'mysql' }
  id()           { return this.table }
  idName()       { return this.primaryKey }

  properties() { return this._properties }
  property(name){ return this._propMap.get(name) || null }

  _safeCol(name) {
    const exists = this._properties.some(p => p.path === name)
    if (!exists) return null
    return `\`${name}\``
  }

  _buildWhere(filter) {
    const parts = []
    const params = []

    const f = filter?.filters || {}
    for (const [key, fobj] of Object.entries(f)) {
      const col = this._safeCol(key)
      if (!col) continue

      const type = fobj?.property?.type || 'string'
      const val  = fobj?.value

      if (val == null || val === '') continue

      if ((type === 'date' || type === 'datetime') && typeof val === 'object') {
        const from = val.from ? String(val.from) : null
        const to   = val.to   ? String(val.to)   : null
        if (from && to) {
          parts.push(`${col} BETWEEN ? AND ?`)
          params.push(from, to)
        } else if (from) {
          parts.push(`${col} >= ?`)
          params.push(from)
        } else if (to) {
          parts.push(`${col} <= ?`)
          params.push(to)
        }
        continue
      }

      if (type === 'string' && !fobj.property?.availableValues?.length) {
        parts.push(`${col} LIKE ?`)
        params.push(`%${String(val)}%`)
        continue
      }

      parts.push(`${col} = ?`)
      params.push(val)
    }

    if (!parts.length) return { whereSql: '', whereParams: [] }
    return { whereSql: `WHERE ${parts.join(' AND ')}`, whereParams: params }
  }

  async count(filter) {
    const { whereSql, whereParams } = this._buildWhere(filter)
    const [rows] = await this.db.query(
      `SELECT COUNT(*) AS cnt FROM \`${this.table}\` ${whereSql}`,
      whereParams
    )
    return Number(rows?.[0]?.cnt || 0)
  }

  async find(filter, options = {}) {
    const { whereSql, whereParams } = this._buildWhere(filter)

    let orderSql = ''
    const sortBy = options.sort?.sortBy
    if (sortBy) {
      const col = this._safeCol(sortBy)
      if (col) {
        const dir = (options.sort?.direction || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC'
        orderSql = `ORDER BY ${col} ${dir}`
      }
    }

    const limit  = Number.isFinite(options.limit)  ? Number(options.limit)  : null
    const offset = Number.isFinite(options.offset) ? Number(options.offset) : null
    let limitSql = ''
    const params = [...whereParams]
    if (limit != null) {
      limitSql = 'LIMIT ?'
      params.push(limit)
      if (offset != null) {
        limitSql += ' OFFSET ?'
        params.push(offset)
      }
    }

    const sql = `SELECT * FROM \`${this.table}\` ${whereSql} ${orderSql} ${limitSql}`.trim()
    const [rows] = await this.db.query(sql, params)
    return rows.map(r => this.build(r))
  }

  async findOne(id) {
    const [rows] = await this.db.query(
      `SELECT * FROM \`${this.table}\` WHERE \`${this.primaryKey}\` = ? LIMIT 1`,
      [id]
    )
    return rows?.[0] ? new BaseRecord(rows[0], this) : null
  }

  async findMany(ids) {
    if (!ids?.length) return []
    const [rows] = await this.db.query(
      `SELECT * FROM \`${this.table}\` WHERE \`${this.primaryKey}\` IN (?)`,
      [ids]
    )
    return rows.map(r => new BaseRecord(r, this))
  }

  build(params) {
    const row = { ...params }
    for (const p of this._properties) {
      const key = p.path()
      const typ = p.type() || 'string'
      if (row[key] === undefined) {
        if (typ === 'boolean') row[key] = false
        else if (typ === 'number') row[key] = null
        else row[key] = ''
      } else {
        if (typ === 'boolean') row[key] = !!row[key]
        if (typ === 'number' && row[key] !== null && row[key] !== '') {
          const n = Number(row[key])
          row[key] = Number.isFinite(n) ? n : null
        }
      }
    }
    return new BaseRecord(row, this)
  }

  // --- old/simple versions below ---

  async create(params) {
    const [res] = await this.db.query(
      `INSERT INTO \`${this.table}\` SET ?`,
      [params]
    )
    const inserted = await this.findOne(res.insertId)
    return inserted?.params || { ...params, [this.primaryKey]: res.insertId }
  }

  async update(id, params) {
    await this.db.query(
      `UPDATE \`${this.table}\` SET ? WHERE \`${this.primaryKey}\` = ?`,
      [params, id]
    )
    const updated = await this.findOne(id)
    return updated?.params || params
  }

  async delete(id) {
    await this.db.query(
      `DELETE FROM \`${this.table}\` WHERE \`${this.primaryKey}\` = ?`,
      [id]
    )
  }
}

export class RawDatabase extends BaseDatabase {
  static isAdapterFor(name) { return name === 'raw' }
  constructor() { super('raw') }
  resources() { return [] }
}
