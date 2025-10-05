import { ValidationError } from 'adminjs'
import CommentModel from '../../models/Comment.js'
import PostModel from '../../models/Post.js'

const toInt = (v) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : NaN
}

export function commentResource(CommentsTable, postChoices = []) {
  const numericChoices = (postChoices || []).map(c => ({
    value: Number(c.value),
    label: c.label,
  }))

  return {
    resource: CommentsTable,
    options: {
      id: 'comments',
      navigation: 'Content',
      properties: {
        id: { isVisible: { list: true, show: true, filter: true, edit: false } },

        post_id: {
          label: 'Post',
          type: 'number',
          availableValues: numericChoices,
          isVisible: { list: false, show: false, filter: true, edit: true },
        },

        author: { isVisible: { list: true, show: true, filter: true, edit: false } },
        content: { isVisible: { list: true, show: true, filter: true, edit: true } },
        status: {
          isVisible: { list: true, show: true, filter: true, edit: true },
          availableValues: [
            { value: 'active',   label: 'active' },
            { value: 'inactive', label: 'inactive' },
          ],
        },
        locked: { isVisible: { list: true, show: true, filter: true, edit: true }, type: 'boolean' },
        created_at: { isVisible: { list: true, show: true, filter: true, edit: false }, type: 'datetime' },
        post_title: {
          type: 'string',
          isVisible: { list: true, show: true, filter: false, edit: false },
          label: 'Post Title',
        },
      },

      actions: {
        list: {
          after: async (response) => {
            if (!Array.isArray(response.records) || !response.records.length) return response
            const ids = [...new Set(
              response.records
                .map(r => toInt(r.params.post_id))
                .filter(id => Number.isInteger(id) && id > 0)
            )]
            if (!ids.length) return response
            const rows = await PostModel.query('SELECT id, title FROM posts WHERE id IN (?)', [ids])
            const map = new Map((rows || []).map(r => [Number(r.id), r.title]))
            for (const r of response.records) {
              const pid = toInt(r.params.post_id)
              r.params.post_title = map.get(pid) || ''
            }
            return response
          },
        },

        show: {
          after: async (res) => {
            const pid = toInt(res?.record?.params?.post_id)
            if (!Number.isInteger(pid) || pid <= 0) return res
            const post = await PostModel.findById(pid)
            res.record.params.post_title = post?.title || ''
            return res
          },
        },

        new: {
          newProperties: ['post_id', 'content', 'status', 'locked'],
          before: async (req) => {
            const p = { ...(req.payload || {}) }
            const errs = {}

            const postId = toInt(p.post_id)
            if (!Number.isInteger(postId) || postId <= 0) {
              errs.post_id = { message: 'Valid post is required' }
            } else {
              const exists = await PostModel.findById(postId)
              if (!exists) {
                errs.post_id = { message: 'Post not found' };
              } else if (Number(exists.locked) === 1) {
                errs.post_id = { message: 'This post is locked. New comments are not allowed' };
              }
            }

            if (!p.content?.trim()) errs.content = { message: 'Content is required' }
            if (p.status && !['active', 'inactive'].includes(p.status)) {
              errs.status = { message: 'Status must be active/inactive' }
            }
            if (Object.keys(errs).length) throw new ValidationError(errs)

            p.post_id = postId
            if (p.locked !== undefined && String(p.locked).trim() !== '') {
              const v = String(p.locked).toLowerCase()
              p.locked = (v === '1' || v === 'true' || v === 'on') ? 1 : 0
            } else {
              delete p.locked
            }
            delete p.post_title
            delete p.created_at
            delete p.updated_at

            return { ...req, payload: p }
          },
          handler: async (req, _res, ctx) => {
            const p = req.payload || {}
            const author = ctx.currentAdmin?.login || 'system'
            await CommentModel.create({
              post_id: p.post_id,
              author,
              content: p.content,
              status: p.status || 'active',
              locked: p.locked ? 1 : 0,
            })
            return {
              redirectUrl: ctx.h.resourceUrl({ resourceId: 'comments' }),
              notice: { message: 'Comment created', type: 'success' },
            }
          },
        },

        edit: {
          isAccessible: () => true,
          editProperties: ['post_id', 'content', 'status', 'locked'],
          before: async (req, ctx) => {
            const p = { ...(req.payload || {}) };
          
            const commentId =
              ctx.record?.params?.id ??
              req?.params?.recordId ??
              p?.id;
          
            const existing = commentId ? await CommentModel.findById(commentId) : null;
            if (!existing) {
              throw new ValidationError({ _error: { message: 'Comment not found' } });
            }
          
            const me = ctx.currentAdmin?.login;
            const isOwner = existing.author === me;
          
            const providedContent = Object.prototype.hasOwnProperty.call(p, 'content');
            const incomingContentNorm = String(p.content ?? '').trim();
            const existingContentNorm = String(existing.content ?? '').trim();
            const contentActuallyChanged =
              providedContent && incomingContentNorm !== existingContentNorm;
          
            if (!isOwner && contentActuallyChanged) {
              throw new ValidationError({
                content: { message: 'Only the author can change the comment content' },
              });
            }
          
            if (!isOwner) delete p.content;
          
            if (p.post_id !== undefined && String(p.post_id).trim() !== '') {
              const pid = toInt(p.post_id);
              if (!Number.isInteger(pid) || pid <= 0) {
                throw new ValidationError({ post_id: { message: 'Invalid post' } });
              }
              const post = await PostModel.findById(pid);
              if (!post) {
                throw new ValidationError({ post_id: { message: 'Post not found' } });
              }
              if (Number(post.locked) === 1) {
                throw new ValidationError({ post_id: { message: 'Target post is locked' } });
              }
              p.post_id = pid;
            } else {
              delete p.post_id;
            }
          
            if (typeof p.content === 'string' && !p.content.trim()) delete p.content;
          
            if (p.status !== undefined) {
              const val = String(p.status);
              if (!['active', 'inactive'].includes(val)) {
                throw new ValidationError({ status: { message: 'Invalid status' } });
              }
              p.status = val;
            }
            
            if (p.locked !== undefined && String(p.locked).trim() !== '') {
              const v = String(p.locked).toLowerCase();
              p.locked = (v === '1' || v === 'true' || v === 'on') ? 1 : 0;
            } else if (p.locked !== undefined) {
              delete p.locked;
            }
          
            delete p.post_title;
            delete p.created_at;
            delete p.updated_at;
          
            return { ...req, payload: p };
          },
          after: async (response) => {
            if (response?.record?.params?.post_id) {
              const pid = toInt(response.record.params.post_id)
              if (Number.isInteger(pid) && pid > 0) {
                const post = await PostModel.findById(pid)
                response.record.params.post_title = post?.title || ''
              }
            }
            return response
          },
        },

        delete: {
          actionType: 'record',
          isAccessible: () => true,
          guard: 'Delete this comment?',
          handler: async (req, _res, ctx) => {
            const id = ctx.record?.params?.id || req.params?.recordId
            if (!id) throw new Error('Missing comment id')

            const recordJson = ctx.record?.toJSON
              ? ctx.record.toJSON()
              : { id, params: { id } }

            await CommentModel.deleteById(id)

            return {
              record: recordJson,
              redirectUrl: ctx.h.resourceUrl({ resourceId: 'comments' }),
              notice: { message: 'Comment deleted', type: 'success' },
            }
          },
        },
      },
    },
  }
}
