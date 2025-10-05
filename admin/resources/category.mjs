
import { ValidationError } from 'adminjs'
import CategoryModel from '../../models/Category.js'

export function categoryResource(CategoriesTable) {
  return {
    resource: CategoriesTable,
    options: {
      id: 'categories',
      navigation: 'Content',
      properties: {
        id: {
          isVisible: { list: true, show: true, filter: true, edit: false },
          isId: true,
          type: 'number',
        },
        name: {
          isVisible: { list: true, show: true, filter: true, edit: true },
          isTitle: true,
        },
        description: {
          isVisible: { list: true, show: true, filter: true, edit: true },
        },
      },

      actions: {
        new: {
          before: async (req) => {
            const p = { ...(req.payload || {}) }
            const name = String(p.name || '').trim()
            const description = p.description ?? null
      
            const errs = {}
            if (!name) errs.name = { message: 'Name is required' }
      
            if (name) {
              const [rows] = await CategoryModel.query(
                'SELECT id FROM categories WHERE name = ? LIMIT 1',
                [name]
              )
              if (rows?.length) {
                errs.name = { message: 'Category name already taken' }
              }
            }
      
            if (Object.keys(errs).length) throw new ValidationError(errs)
      
            return { ...req, payload: { name, description } }
          },
      
          handler: async (req, _res, ctx) => {
            try {
              const { name, description } = req.payload || {}
              const id = await CategoryModel.create({ name, description })
              return {
                redirectUrl: ctx.h.resourceUrl({ resourceId: 'categories' }),
                notice: { message: 'Category created', type: 'success' },
                record: { id, params: { id } },
              }
            } catch (e) {
              if (e?.code === 'ER_DUP_ENTRY') {
                throw new ValidationError({
                  name: { message: 'Category name already taken' },
                })
              }
              throw e
            }
          },
        },
        edit: {
          before: async (req, ctx) => {
            const p = { ...(req.payload || {}) }
            const id =
              ctx.record?.params?.id ??
              req?.params?.recordId ??
              p?.id
      
            if (!id) throw new ValidationError({ _error: { message: 'Missing id' } })
      
            if (typeof p.name === 'string') {
              p.name = p.name.trim()
              if (!p.name) delete p.name
            }
      
            if (p.name) {
              const [rows] = await CategoryModel.query(
                'SELECT id FROM categories WHERE name = ? LIMIT 1',
                [p.name]
              )
              if (rows?.length && String(rows[0].id) !== String(id)) {
                throw new ValidationError({
                  name: { message: 'Category name already taken' },
                })
              }
            }
      
            return { ...req, payload: p }
          },
        },

        delete: {
          actionType: 'record',
          guard: 'Are you sure you want to delete this category?',
          handler: async (req, _res, ctx) => {
            const id = ctx.record?.params?.id || req.params?.recordId
            if (!id) throw new Error('Missing category id')

            const recordJson = ctx.record?.toJSON
              ? ctx.record.toJSON()
              : { id, params: { id } }

            await CategoryModel.deleteById(id)

            return {
              record: recordJson,
              redirectUrl: ctx.h.resourceUrl({ resourceId: 'categories' }),
              notice: { message: 'Category deleted', type: 'success' },
            }
          },
        },
      },
    },
  }
}
