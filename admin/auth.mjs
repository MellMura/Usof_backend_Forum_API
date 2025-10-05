import bcrypt from 'bcryptjs'
import UserModel from '../models/User.js'

export async function authenticate(email, password) {
  const em = String(email || '').trim()
  const pw = String(password || '')

  const user = await UserModel.findByEmail(em)
  if (!user) return null

  const ok = user.password && await bcrypt.compare(pw, user.password)
  if (!ok) return null
  if (user.status !== 'admin') return null

  return { id: user.id, login: user.login, email: user.email, status: user.status }
}
