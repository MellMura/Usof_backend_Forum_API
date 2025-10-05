import Like from '../../models/Like.js'
import CommentModel from '../../models/Comment.js'

//helper to parse created comments
const toInt = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : NaN
}

export function commentLikeResource(CommentLikesTable, { commentChoices } = {}) {
  const commentSelect = Array.isArray(commentChoices)
    ? commentChoices.map(c => ({ value: String(c.value), label: c.label }))
    : []

  return {
    resource: CommentLikesTable,
    options: {
      id: 'comment_likes',
      navigation: 'Content',
      properties: {
        comment_id: {
          type: 'number',
          availableValues: commentSelect,
          isVisible: { list: true, show: true, filter: true, edit: true },
        },
        user_id:   { type: 'number', isVisible: { list: true, show: true, filter: true, edit: false } },
        created_at:{ type: 'datetime', isVisible: { list: true, show: true, filter: true, edit: false } },
        type: {
          isVisible: { list: true, show: true, filter: true, edit: true },
          availableValues: [
            { value: 'like',    label: 'like' },
            { value: 'dislike', label: 'dislike' },
          ],
        },
      },

      actions: {
        new: {
          newProperties: ['comment_id', 'type'],
          before: async (req, ctx) => {
            const p = { ...(req.payload || {}) }
            const errs = {}

            const commentId = toInt(p.comment_id)
            if (!Number.isInteger(commentId) || commentId <= 0) {
              errs.comment_id = { message: 'Valid comment is required' }
            } else {
              const comment = await CommentModel.findById(commentId)
              if (!comment) errs.comment_id = { message: 'Comment not found' }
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

            ctx.__like = {
              comment_id: commentId,
              user_id: Number(ctx.currentAdmin.id),
              type,
            }

            return { ...req, payload: { comment_id: commentId, type } }
          },

          handler: async (_req, _res, ctx) => {
            await Like.createForComment(ctx.__like)
            return {
              redirectUrl: ctx.h.resourceUrl({ resourceId: 'comment_likes' }),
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

            const comment_id = toInt(rec.comment_id)
            const user_id = toInt(rec.user_id)
            if (!Number.isInteger(comment_id) || !Number.isInteger(user_id)) {
              throw new Error('Invalid composite key')
            }

            const type = String(p.type || rec.type || '').toLowerCase()
            if (!['like', 'dislike'].includes(type)) {
              const { ValidationError } = await import('adminjs')
              throw new ValidationError({ type: { message: 'Type must be like/dislike' } })
            }

            ctx.__like = { comment_id, user_id, type }

            delete p.user_id
            delete p.comment_id

            return { ...req, payload: { type } }
          },

          handler: async (_req, _res, ctx) => {
            await Like.createForComment(ctx.__like)

            let record = ctx.record
            try {
              record = await ctx.resource.findOne(ctx.record.id())
            } catch (_) {}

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

            const comment_id = toInt(rec.comment_id)
            const user_id = toInt(rec.user_id)
            if (!Number.isInteger(comment_id) || !Number.isInteger(user_id)) {
              throw new Error('Missing composite keys' )
            }

            await Like.removeForComment({ comment_id, user_id })
            return {
              record: ctx.record?.toJSON?.(),
              redirectUrl: ctx.h.resourceUrl({ resourceId: 'comment_likes' }),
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
                redirectUrl: ctx.h.resourceUrl({ resourceId: 'comment_likes' }),
              }
            }
        
            let ok = 0
            const out = []
        
            for (const rec of records) {
              try {
                const p = rec?.params || {}
                const comment_id = Number(p.comment_id)
                const user_id = Number(p.user_id)
                if (!Number.isInteger(comment_id) || !Number.isInteger(user_id)) {
                  out.push(rec.toJSON ? rec.toJSON(ctx.currentAdmin) : { id: rec.id?.(), params: p })
                  continue
                }
                const affected = await Like.removeForComment({ comment_id, user_id })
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
              redirectUrl: ctx.h.resourceUrl({ resourceId: 'comment_likes' }),
            }
          },
        },
      },
    },
  }
}
