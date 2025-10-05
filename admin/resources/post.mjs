import { ValidationError } from 'adminjs'
import PostModel from '../../models/Post.js'
import CategoryModel from '../../models/Category.js'

//helper functions to parse categories
const toInt = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : NaN
}

const extractMulti = (payload, fieldName) => {
  if (!payload) return undefined
  if (Array.isArray(payload[fieldName])) return payload[fieldName]

  const prefix = `${fieldName}.`
  const entries = Object.keys(payload)
    .filter((k) => k.startsWith(prefix))
    .map((k) => [Number(k.slice(prefix.length)), payload[k]])
    .filter(([idx]) => Number.isInteger(idx))
    .sort(([a], [b]) => a - b)
    .map(([, val]) => val)

  return entries.length ? entries : payload[fieldName]
}

const stripMulti = (payload, fieldName) => {
  if (!payload) return;

  for (const k of Object.keys(payload)) {
    if (k === fieldName || k.startsWith(`${fieldName}.`)) {
      delete payload[k]
    }
  }
}

const sanitizeCategoryIds = (raw) => {
  if (Array.isArray(raw)) {
    return [...new Set(raw.map(toInt).filter((x) => Number.isInteger(x) && x > 0))]
  }
  if (typeof raw === 'string' && raw.trim() !== '') {
    return [...new Set(raw.split(',').map(toInt).filter((x) => Number.isInteger(x) && x > 0))]
  }
  return []
}

const fetchExistingCategoryIds = async (ids = []) => {
  if (!ids.length) return []
  const rows = await CategoryModel.query(
    `SELECT id FROM categories WHERE id IN (?)`,
    [ids],
  )
  return rows.map((r) => Number(r.id))
}


export function postResource(PostsTable, categoryChoices = []) {
  return {
    resource: PostsTable,
    options: {
      id: 'posts',
      navigation: 'Content',
      properties: {
        id: { isVisible: { list: true,  show: true,  filter: true,  edit: false } },
        title: { isVisible: { list: true,  show: true,  filter: true,  edit: true  }, isTitle: true },
        author: { isVisible: { list: true,  show: true,  filter: true,  edit: false } },
        status: {
          isVisible: { list: true,  show: true,  filter: true,  edit: true  },
          availableValues: [
            { value: 'active', label: 'active' },
            { value: 'inactive', label: 'inactive' },
          ],
        },
        locked: { isVisible: { list: true,  show: true,  filter: true,  edit: true  }, type: 'boolean' },
        created_at: { isVisible: { list: true,  show: true,  filter: true,  edit: false }, type: 'datetime' },
        content: { isVisible: { list: false, show: true,  filter: false, edit: true  } },

        categories_display: {
          type: 'string',
          isVisible: { list: true, show: true, filter: false, edit: false },
          label: 'Categories',
        },

        category_ids: {
          type: 'string',
          isArray: true,
          availableValues: categoryChoices,
          isVisible: { list: false, show: true, filter: false, edit: true },
          label: 'Categories',
        },
      },

      actions: {
        list: {
          after: async (response) => {
            if (!Array.isArray(response.records)) return response
            for (const r of response.records) {
              const cats = await PostModel.getCategories(r.params.id)
              r.params.categories_display = (cats || []).map((c) => c.name).join(', ')
            }
            return response
          },
        },

        show: {
          after: async (res) => {
            const id = res.record?.params?.id
            if (!id) return res
            const cats = await PostModel.getCategories(id)
            res.record.params.categories_display = (cats || []).map((c) => c.name).join(', ')
            res.record.params.category_ids = (cats || []).map((c) => String(c.id))
            return res
          },
        },

        new: {
          newProperties: ['title','content','status','locked','category_ids'],

          before: async (req, ctx) => {
            const p = { ...(req.payload || {}) }

            const rawCats = extractMulti(p, 'category_ids')
            stripMulti(p, 'category_ids')

            const errs = {}
            if (!p.title?.trim())   errs.title =   { message: 'Title is required' }
            if (!p.content?.trim()) errs.content = { message: 'Content is required' }
            if (p.status && !['active', 'inactive'].includes(p.status)) {
              errs.status = { message: 'Status must be active/inactive' }
            }
            if (Object.keys(errs).length) throw new ValidationError(errs)

            const selected = sanitizeCategoryIds(rawCats)
            const existing = await fetchExistingCategoryIds(selected)
            if (existing.length !== selected.length) {
              throw new ValidationError({
                category_ids: { message: 'One or more selected categories do not exist' },
              })
            }

            ctx.__categoryIds = existing;
            stripMulti(p, 'category_ids')
            delete p.categories_display;
            delete p.created_at;
            delete p.updated_at;


            return { ...req, payload: p };
          },

          handler: async (req, _res, ctx) => {
            const p = req.payload || {}
            const author = ctx.currentAdmin?.login || p.author;

            const id = await PostModel.create({
              author,
              title: p.title.trim(),
              content: p.content,
              status: p.status || 'active',
              locked: p.locked ? 1 : 0,
            })

            //linking categories to the post
            const ids = Array.isArray(ctx.__categoryIds) ? ctx.__categoryIds : []
            if (ids.length) await PostModel.changeCategories(id, ids)

            return {
              redirectUrl: ctx.h.resourceUrl({ resourceId: 'posts' }),
              notice: { message: 'Post created', type: 'success' },
            }
          },
        },

        edit: {
          isAccessible: () => true,
          editProperties: ['title','content','status','locked','category_ids'],

          before: async (req, ctx) => {
            const p = { ...(req.payload || {}) };
        
            const postId =
              ctx.record?.params?.id ??
              req?.params?.recordId ??
              p?.id;
        
            const existing = postId ? await PostModel.findById(postId) : null;
            if (!existing) {
              throw new ValidationError({ _error: { message: 'Post not found' } });
            }
        
            const me = ctx.currentAdmin?.login;
            const isOwner = existing.author === me;
        
            const providedTitle   = Object.prototype.hasOwnProperty.call(p, 'title');
            const providedContent = Object.prototype.hasOwnProperty.call(p, 'content');
        
            const incomingTitleNorm   = String(p.title   ?? '').trim();
            const incomingContentNorm = String(p.content ?? '').trim();
            const existingTitleNorm   = String(existing.title   ?? '').trim();
            const existingContentNorm = String(existing.content ?? '').trim();
        
            const titleActuallyChanged   = providedTitle   && incomingTitleNorm   !== existingTitleNorm;
            const contentActuallyChanged = providedContent && incomingContentNorm !== existingContentNorm;
        
            if (!isOwner && (titleActuallyChanged || contentActuallyChanged)) {
              const errs = {};
              if (titleActuallyChanged)   errs.title   = { message: 'Only the author can change the title' };
              if (contentActuallyChanged) errs.content = { message: 'Only the author can change the content' };
              throw new ValidationError(errs);
            }
        
            if (!isOwner) {
              delete p.title;
              delete p.content;
            }
        
            if (typeof p.title === 'string' && !p.title.trim()) delete p.title;
            if (typeof p.content === 'string' && !p.content.trim()) delete p.content;
        
            if (p.status !== undefined && !['active', 'inactive'].includes(String(p.status))) {
              throw new ValidationError({ status: { message: 'Invalid status' } });
            }
        
            if (p.locked !== undefined && String(p.locked).trim() !== '') {
              const v = String(p.locked).toLowerCase();
              p.locked = (v === '1' || v === 'true' || v === 'on') ? 1 : 0;
            } else if (p.locked !== undefined) {
              delete p.locked;
            }

            const maybeArray = extractMulti(req.payload || {}, 'category_ids');
            stripMulti(p, 'category_ids');
            delete p.categories_display;
            delete p.created_at;
            delete p.updated_at;
        
            if (maybeArray !== undefined) {
              const selected = sanitizeCategoryIds(maybeArray);
              const existingIds = await fetchExistingCategoryIds(selected);
              if (existingIds.length !== selected.length) {
                throw new ValidationError({
                  category_ids: { message: 'One or more selected categories do not exist' },
                });
              }
              ctx.__categoryIds = existingIds;
              delete p.category_ids;
            }
        
            return { ...req, payload: p };
          },

          after: async (response, request, ctx) => {
            const postId =
              ctx.record?.params?.id ??
              response.record?.params?.id ??
              request?.params?.recordId

            if (postId && Array.isArray(ctx.__categoryIds)) {
              await PostModel.changeCategories(postId, ctx.__categoryIds)
            }

            if (response?.record?.params?.id) {
              const cats = await PostModel.getCategories(response.record.params.id)
              response.record.params.categories_display = (cats || []).map((c) => c.name).join(', ')
              response.record.params.category_ids = (cats || []).map((c) => String(c.id))
            }

            return response;
          },
        },
        delete: {
            actionType: 'record',
            isAccessible: () => true,
            guard: 'Delete this post? Linked category relations will be removed.',
            handler: async (req, _res, ctx) => {
              const id = ctx.record?.params?.id || req.params?.recordId
              if (!id) throw new Error('Missing post id')
  
              const recordJson = ctx.record?.toJSON
                ? ctx.record.toJSON()
                : { id, params: { id } }
  
              await PostModel.deleteById(id)
  
              return {
                record: recordJson,
                redirectUrl: ctx.h.resourceUrl({ resourceId: 'posts' }),
                notice: { message: 'Post deleted', type: 'success' },
              }
            },
          },
      },
    },
  }
}
