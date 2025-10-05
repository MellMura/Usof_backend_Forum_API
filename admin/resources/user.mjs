import bcrypt from 'bcryptjs'
import UserModel from '../../models/User.js'
import { canAdmin } from '../permissions.mjs'

export function userResource(UsersTable) {
  return {
    resource: UsersTable,
    options: {
      id: 'users',
      navigation: 'Users',
      properties: {
        id: { isVisible: { list: true,  show: true,  filter: true,  edit: false }, isId: true, type: 'number' },
        login: { isVisible: { list: true,  show: true,  filter: true,  edit: true  }, isTitle: true },
        full_name: { isVisible: { list: true,  show: true,  filter: true,  edit: true  } },
        email: { isVisible: { list: true,  show: true,  filter: true,  edit: true  } },
        password: { isVisible: { list: false,  show: false,  filter: false,  edit: true  } },
        status: {
          isVisible: { list: true, show: true, filter: true, edit: true },
          availableValues: [
            { value: 'admin', label: 'admin' },
            { value: 'user',  label: 'user'  },
          ],
        },
        rating:        { isVisible: { list: true,  show: true,  filter: true,  edit: true  }, type: 'number' },
        email_verified:{ isVisible: { list: true,  show: true,  filter: true,  edit: true  }, type: 'boolean' },
      },
      actions: {
        new: {
            isAccessible: canAdmin,
            newProperties: ['login','full_name','email','status','password','rating','email_verified','pic_url'],
            before: async (req) => {
              const p = req.payload || {}
              const isSubmit = (req.method || '').toLowerCase() === 'post' && Object.keys(p).length > 0
              if (!isSubmit) return req
  
              if (!p.login?.trim()) throw new Error('Missing login')
              if (!p.email?.trim()) throw new Error('Missing email')
              if (!p.full_name?.trim()) throw new Error('Missing full name')
              if (!p.password?.trim()) throw new Error('Missing password')
  
              if (p.rating !== undefined && p.rating !== '') {
                const r = Number.parseInt(String(p.rating), 10)
                if (Number.isNaN(r)) throw new Error('Rating must be a number')
                p.rating = Math.max(0, r)
              }
              if (p.email_verified !== undefined && String(p.email_verified).trim() !== '') {
                const v = String(p.email_verified).toLowerCase()
                p.email_verified = (v === '1' || v === 'true' || v === 'on') ? 1 : 0
              }
              if (p.status !== undefined && !['admin','user'].includes(String(p.status))) {
                throw new Error('Invalid status')
              }
  
              return { ...req, payload: p }
            },
            handler: async (req, _res, ctx) => {
              const p = req.payload || {}
  
              const passwordHash = await bcrypt.hash(String(p.password), 12)
              const id = await UserModel.create({
                login: String(p.login).trim(),
                passwordHash,
                full_name: String(p.full_name).trim(),
                email: String(p.email).trim(),
                status: p.status === 'admin' ? 'admin' : 'user',
              })
  
              const extras = {}
              if (p.pic_url !== undefined && p.pic_url !== '') extras.pic_url = String(p.pic_url)
              if (p.rating !== undefined && p.rating !== '')   extras.rating = Number(p.rating)
              if (p.email_verified !== undefined)              extras.email_verified = p.email_verified ? 1 : 0
              if (Object.keys(extras).length) {
                await UserModel.updateById(id, extras)
              }
  
              return {
                redirectUrl: ctx.h.resourceUrl({ resourceId: 'users' }),
                notice: { message: 'User created', type: 'success' },
              }
            },
          },
        edit: {
          isAccessible: canAdmin,
          editProperties: ['login','full_name','email','status','rating','email_verified','pic_url'],
          before: async (req) => {
            const p = { ...(req.payload || {}) }

            if (p.email !== undefined) p.email = String(p.email).trim()
            if (p.login !== undefined) p.login = String(p.login).trim()
            if (p.full_name !== undefined) p.full_name = String(p.full_name).trim()

            if (p.status !== undefined) {
              const val = String(p.status)
              if (!['admin','user'].includes(val)) throw new Error('Invalid status')
              p.status = val
            }

            if (p.rating !== undefined && p.rating !== '') {
              const r = Number.parseInt(String(p.rating), 10)
              if (Number.isNaN(r)) throw new Error('Rating must be a number')
              p.rating = Math.max(0, r)
            } else if (p.rating === '') {
              delete p.rating
            }

            if (p.email_verified !== undefined && String(p.email_verified).trim() !== '') {
              const v = String(p.email_verified).toLowerCase()
              p.email_verified = (v === '1' || v === 'true' || v === 'on') ? 1 : 0
            } else if (p.email_verified !== undefined) {
              delete p.email_verified
            }

            delete p.password

            return { ...req, payload: p }
          },
        },

        delete: {
          actionType: 'record',
          isAccessible: canAdmin,
          guard: 'Are you sure you want to delete this user?',
          handler: async (req, _res, ctx) => {
            const targetId = ctx.record?.params?.id || req.params?.recordId
            const me = ctx.currentAdmin?.id
          
            if (String(targetId) === String(me)) {
              throw new Error('You cannot delete your own account.')
            }
          
            const affected = await UserModel.deleteById(targetId)
            if (!affected) throw new Error('User not found')
          
            return {
              record: ctx.record?.toJSON?.(),
              redirectUrl: ctx.h.resourceUrl({ resourceId: 'users' }),
              notice: { message: 'User deleted', type: 'success' },
            }
          },
        },
    },
  },
}
}
