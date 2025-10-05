
import Like from '../../models/Like.js'
import PostModel from '../../models/Post.js'

//helper to parse posts
const toInt = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : NaN
}

export function postLikeResource(PostLikesTable, { postChoices } = {}) {
  const postSelect = Array.isArray(postChoices)
    ? postChoices.map(c => ({ value: String(c.value), label: c.label }))
    : []

  return {
    resource: PostLikesTable,
    options: {
      id: 'post_likes',
      navigation: 'Content',
      properties: {
        post_id: {
          type: 'number',
          availableValues: postSelect,
          isVisible: { list: true, show: true, filter: true, edit: true },
        },
        user_id: { type: 'number', isVisible: { list: true, show: true, filter: true, edit: false } },
        author:  {                 isVisible: { list: true, show: true, filter: true, edit: false } },
        type: {
          isVisible: { list: true, show: true, filter: true, edit: true },
          availableValues: [
            { value: 'like',    label: 'like' },
            { value: 'dislike', label: 'dislike' },
          ],
        },
        created_at: { type: 'datetime', isVisible: { list: true, show: true, filter: true, edit: false } },
      },

      actions: {
        new: {
          newProperties: ['post_id', 'type'],
          before: async (req, ctx) => {
            const p = { ...(req.payload || {}) }
            const errs = {}

            const postId = toInt(p.post_id)
            if (!Number.isInteger(postId) || postId <= 0) {
              errs.post_id = { message: 'Valid post is required' }
            } else {
              const post = await PostModel.findById(postId)
              if (!post) errs.post_id = { message: 'Post not found' }
            }

            const type = String(p.type || '').toLowerCase()
            if (!['like', 'dislike'].includes(type)) {
              errs.type = { message: 'Type must be like/dislike' }
            }

            if (!ctx.currentAdmin?.id || !ctx.currentAdmin?.login) {
              errs.user_id = { message: 'Not authenticated as admin' }
            }

            if (Object.keys(errs).length) {
              const { ValidationError } = await import('adminjs')
              throw new ValidationError(errs)
            }

            delete p.user_id
            delete p.author

            ctx.__like = {
              post_id: postId,
              user_id: Number(ctx.currentAdmin.id),
              author: String(ctx.currentAdmin.login),
              type,
            }

            return { ...req, payload: { post_id: postId, type } }
          },
          handler: async (_req, _res, ctx) => {
            await Like.createForPost(ctx.__like)
            return {
              redirectUrl: ctx.h.resourceUrl({ resourceId: 'post_likes' }),
              notice: { message: 'Reaction saved', type: 'success' },
            }
          },
        },

        edit: {
          editProperties: ['type'],
          before: async (req, ctx) => {
            const p = { ...(req.payload || {}) }
            const rec = ctx.record?.params
            if (!rec) throw new Error('Reaction not found')
        
            const post_id = toInt(rec.post_id)
            const user_id = toInt(rec.user_id)
            if (!Number.isInteger(post_id) || !Number.isInteger(user_id)) {
              throw new Error('Invalid composite key')
            }
        
            const type = String(p.type || rec.type || '').toLowerCase()
            if (!['like', 'dislike'].includes(type)) {
              const { ValidationError } = await import('adminjs')
              throw new ValidationError({ type: { message: 'Type must be like/dislike' } })
            }
        
            ctx.__like = { post_id, user_id, author: rec.author || '', type }
        
            delete p.user_id
            delete p.author
            delete p.post_id
        
            return { ...req, payload: { type } }
          },
        
          handler: async (_req, _res, ctx) => {
            await Like.createForPost(ctx.__like)
        
            let record = ctx.record
            try {
              record = await ctx.resource.findOne(ctx.record.id())
            } catch (_) {
            }
        
            return {
              record: record?.toJSON ? record.toJSON(ctx.currentAdmin) : undefined,
              notice: { message: 'Reaction updated', type: 'success' },
            }
          },
        },

        delete: {
          actionType: 'record',
          guard: 'Delete this reaction?',
          handler: async (_req, _res, ctx) => {
            const rec = ctx.record?.params
            if (!rec) throw new Error('Reaction not found')

            const post_id = toInt(rec.post_id)
            const user_id = toInt(rec.user_id)
            if (!Number.isInteger(post_id) || !Number.isInteger(user_id)) {
              throw new Error('Missing composite keys')
            }

            await Like.removeForPost({ post_id, user_id })
            return {
              record: ctx.record?.toJSON?.(),
              redirectUrl: ctx.h.resourceUrl({ resourceId: 'post_likes' }),
              notice: { message: 'Reaction deleted', type: 'success' },
            }
          },
        },

        bulkDelete: {
          actionType: 'bulk',
          guard: 'Delete all selected reactions?',
          handler: async (_req, _res, ctx) => {
            const records = Array.isArray(ctx.records) ? ctx.records : []
            if (!records.length) {
              return {
                records: [],
                notice: { message: 'No records selected.', type: 'info' },
                redirectUrl: ctx.h.resourceUrl({ resourceId: 'post_likes' }),
              }
            }
        
            let ok = 0
            const out = []
        
            for (const rec of records) {
              try {
                const p = rec?.params || {}
                const post_id = Number(p.post_id)
                const user_id = Number(p.user_id)
                if (!Number.isInteger(post_id) || !Number.isInteger(user_id)) {
                  out.push(rec.toJSON ? rec.toJSON(ctx.currentAdmin) : { id: rec.id?.(), params: p })
                  continue
                }
                const affected = await Like.removeForPost({ post_id, user_id })
                if (affected) ok += 1
        
                out.push(rec.toJSON ? rec.toJSON(ctx.currentAdmin) : { id: rec.id?.(), params: p })
              } catch {
                out.push(rec.toJSON ? rec.toJSON(ctx.currentAdmin) : { id: rec.id?.(), params: rec?.params || {} })
              }
            }
        
            return {
              records: out,
              notice: {
                message: `Deleted ${ok} of ${records.length} selected reaction(s).`,
                type: ok ? 'success' : 'info',
              },
              redirectUrl: ctx.h.resourceUrl({ resourceId: 'post_likes' }),
            }
          },
        },
      },
    },
  }
}
