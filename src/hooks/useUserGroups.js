import { useEffect, useMemo, useState } from 'react'
import { arrayRemove, arrayUnion, collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { GROUPS, cleanGroup, grantPlan, newGroupId, planSummary, revokePlan, sortGroups } from '../lib/userGroups'

/**
 * The account's groups of people, and everything an admin can do to them.
 *
 * Every change that should move access does it through `saveAccess` -- the
 * Users panel's own writer -- so a group grant is the same write as ticking
 * the page by hand: it puts the person in that page's dashboard, and taking
 * one away drops their remark reach just the same. See lib/userGroups.js.
 */
export function useUserGroups({ users, accessMap, accessIdOf, saveAccess, pages = [] }) {
  const [stored, setGroups] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(null)

  useEffect(
    () =>
      onSnapshot(
        collection(db, GROUPS),
        (snap) => {
          setGroups(sortGroups(snap.docs.map((d) => cleanGroup(d.data(), d.id))))
          setError(null)
          setLoaded(true)
        },
        // Said, not swallowed: before firestore.rules is deployed with the
        // userGroups block, this is a permission error, and an empty list
        // would look like "you have no groups" instead of "not set up yet".
        (e) => {
          setError(e?.message || 'Groups could not be read')
          setLoaded(true)
        }
      ),
    []
  )

  // A page deleted since it was ticked is not one the group opens: granting
  // it would write access to a page that is not there. Left in the stored
  // list (harmless), dropped from everything worked out here. Nothing is
  // dropped before the pages have loaded, or every group would look empty.
  const groups = useMemo(() => {
    const known = new Set(pages.map((p) => p.id))
    return known.size ? stored.map((g) => ({ ...g, pages: g.pages.filter((id) => known.has(id)) })) : stored
  }, [stored, pages])

  const ref = (id) => doc(db, GROUPS, id)
  const find = (id) => groups.find((g) => g.id === id)
  const ctx = { users, accessMap, accessIdOf, groups }
  const grant = (plan) => plan.forEach(({ uid, pageId }) => saveAccess(uid, pageId, { canView: true }))
  const revoke = (plan) => plan.forEach(({ uid, pageId }) => saveAccess(uid, pageId, { canView: false }))

  /** Ask before taking pages away -- see revokePlan for why it has to. */
  const offerRevoke = (group, plan, why) => {
    if (plan.length === 0) return
    const ok = window.confirm(
      `${why}\n\nAlso take away the pages “${group.name}” gave them? (${planSummary(plan)})\n\n` +
        'OK takes them away. Cancel leaves everybody’s pages as they are. Pages another of their groups opens are kept either way.'
    )
    if (ok) revoke(plan)
  }

  async function createGroup({ name, color, members = [], pages = [] } = {}) {
    const id = newGroupId()
    const group = cleanGroup({ name, color, members, pages }, id)
    await setDoc(ref(id), { name: group.name, color: group.color, members: group.members, pages: group.pages, createdAt: serverTimestamp() })
    grant(grantPlan(group, ctx))
    return id
  }

  const renameGroup = (id, patch) => setDoc(ref(id), { ...patch, updatedAt: serverTimestamp() }, { merge: true })

  /** In, and given the group's pages at once. */
  async function addMembers(id, uids) {
    const group = find(id)
    const fresh = (uids || []).filter((uid) => group && !group.members.includes(uid))
    if (!group || fresh.length === 0) return
    await setDoc(ref(id), { members: arrayUnion(...fresh), updatedAt: serverTimestamp() }, { merge: true })
    grant(grantPlan({ ...group, members: [...group.members, ...fresh] }, { ...ctx, only: fresh }))
  }

  async function removeMembers(id, uids) {
    const group = find(id)
    const leaving = (uids || []).filter((uid) => group?.members.includes(uid))
    if (!group || leaving.length === 0) return
    await setDoc(ref(id), { members: arrayRemove(...leaving), updatedAt: serverTimestamp() }, { merge: true })
    const n = leaving.length
    offerRevoke(group, revokePlan(group, { ...ctx, uids: leaving }), `${n} ${n === 1 ? 'person' : 'people'} left “${group.name}”.`)
  }

  /** A page on or off for the whole group. */
  async function setGroupPage(id, pageIds, on) {
    const group = find(id)
    const list = (Array.isArray(pageIds) ? pageIds : [pageIds]).filter((p) => group && group.pages.includes(p) !== on)
    if (!group || list.length === 0) return
    await setDoc(ref(id), { pages: on ? arrayUnion(...list) : arrayRemove(...list), updatedAt: serverTimestamp() }, { merge: true })
    if (on) grant(grantPlan(group, { ...ctx, pageIds: list }))
    else {
      const n = list.length
      offerRevoke(
        group,
        revokePlan(group, { ...ctx, uids: group.members, pageIds: list }),
        `“${group.name}” no longer opens ${n === 1 ? 'that page' : `those ${n} pages`}.`
      )
    }
  }

  /** Give every member every page the group opens -- after somebody's was taken away by hand. */
  const syncGroup = (id) => {
    const group = find(id)
    if (group) grant(grantPlan(group, ctx))
  }
  const missingFor = (group) => grantPlan(group, ctx).length

  async function deleteGroup(id) {
    const group = find(id)
    if (!group) return false
    const n = group.members.length
    if (!window.confirm(`Delete the group “${group.name}”? Its ${n} ${n === 1 ? 'member stays' : 'members stay'} on the account.`)) return false
    const plan = revokePlan(group, { ...ctx, uids: group.members })
    await deleteDoc(ref(id))
    offerRevoke(group, plan, `“${group.name}” is deleted.`)
    return true
  }

  return { groups, loaded, error, createGroup, renameGroup, addMembers, removeMembers, setGroupPage, syncGroup, missingFor, deleteGroup }
}
