import { useCallback, useEffect, useMemo, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore'
import { db } from '../firebase'
import { useAuth } from '../context/AuthContext.jsx'
import { MESSAGING_PREFS, defaultToneOf, isTone, messageDoc, replyDoc, withId } from '../lib/messages'
import { useSpace } from '../context/SpaceContext.jsx'
import { broadcastHere, inRoster } from '../lib/membership'
import { usePeopleSettings } from './useWorkspace'

/**
 * The messages this person can see, live.
 *
 * TWO queries, deliberately. Firestore evaluates a `list` rule against every
 * document a query would return and rejects the whole query if any of them
 * fails -- rules narrow nothing. So asking for "all messages" and letting
 * the rule sort it out fails for everybody who is not an admin.
 *
 * Instead the client asks two questions it is already allowed to ask:
 * addressed to me, and addressed to everyone. Both are constrained by a
 * `where` that guarantees every returned document passes the rule, and the
 * two results are merged here. See firestore.rules.
 *
 * A sent message comes back through the first query, because the sender's
 * own uid goes into `to` -- which is also what lets them see the replies.
 */
export function useMessages() {
  const { user } = useAuth()
  const uid = user?.uid
  const { spaceId } = useSpace()
  const { perDashboard } = usePeopleSettings()

  const [mine, setMine] = useState([])
  const [everyone, setEveryone] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!uid) {
      setMine([])
      setEveryone([])
      setLoading(false)
      return undefined
    }

    setLoading(true)
    const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    // A rejected query is a rule problem, not a network one, and it is
    // silent unless somebody says so.
    const fail = (e) => setError(e?.message || 'Messages could not be loaded')

    const stopMine = onSnapshot(
      query(collection(db, 'messages'), where('to', 'array-contains', uid)),
      (snap) => {
        setMine(rows(snap))
        setLoading(false)
      },
      fail
    )
    const stopAll = onSnapshot(
      query(collection(db, 'messages'), where('audience', '==', 'all')),
      (snap) => {
        setEveryone(rows(snap))
        setLoading(false)
      },
      fail
    )

    return () => {
      stopMine()
      stopAll()
    }
  }, [uid])

  // A message to everyone that also names you arrives down both listeners.
  //
  // "Everyone" means everyone in THIS dashboard once each dashboard has its
  // own people: a broadcast carries the dashboard it was sent from, and one
  // from another dashboard is not shown here. A broadcast from before that
  // carries none and stays visible everywhere. See `broadcastHere`.
  //
  // This keeps each dashboard's announcements to its own people; it is not
  // a wall -- the rules still let anybody signed in read a broadcast.
  const messages = useMemo(() => {
    const byId = new Map()
    for (const m of [...mine, ...everyone]) {
      if (broadcastHere(m, spaceId, perDashboard)) byId.set(m.id, m)
    }
    return [...byId.values()]
  }, [mine, everyone, spaceId, perDashboard])

  return { messages, loading, error }
}

/**
 * Sending, marking and replying.
 *
 * Separate from the reading hook so a component that only shows messages
 * does not re-render every time one of these functions is rebuilt.
 */
export function useMessageActions() {
  const { user, userDoc } = useAuth()
  const { spaceId } = useSpace()

  const sender = useMemo(
    () => ({ uid: user?.uid, name: userDoc?.name || user?.displayName, email: user?.email }),
    [user, userDoc]
  )

  const send = useCallback(
    async (draft) => {
      if (!sender.uid) throw new Error('Not signed in')
      const document = messageDoc(draft, sender)
      // The sender is a recipient of their own message. Not vanity: it is
      // what puts it in their own list, and the rules only let somebody read
      // what they are addressed in -- without this they could not see the
      // replies to their own question.
      if (document.audience !== 'all') document.to = withId(document.to, sender.uid)
      // A broadcast belongs to the dashboard it was sent from. A message to
      // named people does not: it is between persons, whichever dashboard
      // they happen to be looking at.
      else document.space = spaceId
      return addDoc(collection(db, 'messages'), document)
    },
    [sender, spaceId]
  )

  const markRead = useCallback(
    async (message) => {
      if (!sender.uid || !message?.id) return
      if ((message.readBy || []).includes(sender.uid)) return
      await updateDoc(doc(db, 'messages', message.id), { readBy: withId(message.readBy, sender.uid) })
    },
    [sender.uid]
  )

  const dismiss = useCallback(
    async (message) => {
      if (!sender.uid || !message?.id) return
      await updateDoc(doc(db, 'messages', message.id), {
        dismissedBy: withId(message.dismissedBy, sender.uid),
        readBy: withId(message.readBy, sender.uid),
      })
    },
    [sender.uid]
  )

  const reply = useCallback(
    async (message, text) => {
      if (!sender.uid || !message?.id || !String(text || '').trim()) return
      await updateDoc(doc(db, 'messages', message.id), {
        replies: [...(message.replies || []), replyDoc(text, sender)],
        readBy: withId(message.readBy, sender.uid),
      })
    },
    [sender]
  )

  const unsend = useCallback(
    async (message) => {
      if (!message?.id) return
      await deleteDoc(doc(db, 'messages', message.id))
    },
    []
  )

  return { send, markRead, dismiss, reply, unsend, sender }
}

/**
 * Everybody who could be sent something.
 *
 * The user list is readable by any signed-in user already -- the admin panel
 * has always listed it -- so this needs no new permission. Only ACTIVE
 * people: sending to somebody still waiting for approval is a message that
 * arrives at an account that cannot open the page it is about.
 */
export function usePeople() {
  const { user } = useAuth()
  const { spaceId } = useSpace()
  const { perDashboard } = usePeopleSettings()
  const [people, setPeople] = useState([])

  useEffect(() => {
    if (!user?.uid) return undefined
    return onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setPeople(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .filter((u) => u.role === 'admin' || u.status === 'active')
            .sort((a, b) => String(a.name || a.email || '').localeCompare(String(b.name || b.email || '')))
        )
      },
      () => setPeople([])
    )
  }, [user?.uid])

  // `byId` is EVERYBODY, so a name in an old conversation or on an
  // incoming call still resolves whichever dashboard is open. `people` --
  // who can be picked to send to -- is this dashboard's. See `inRoster`.
  const byId = useMemo(() => Object.fromEntries(people.map((p) => [p.id, p])), [people])
  const roster = useMemo(
    () => people.filter((p) => inRoster(p, spaceId, perDashboard)),
    [people, spaceId, perDashboard]
  )
  return { people: roster, byId }
}

/**
 * What this person usually means by a message.
 *
 * In `userPrefs/{uid}_messaging`, which the rules already let each person
 * write for themselves -- the id begins with their own uid, the same as
 * their widget order and their sticky notes -- so this needs no new
 * collection and no new rule.
 *
 * Firestore rather than this browser, deliberately: somebody whose every
 * message asks for an answer means that at the counter and on their phone,
 * and a preference that has to be set again per device is one people set
 * once and then resent.
 *
 * A preference is never a gate. Unreadable means the mild default, not an
 * error and not a blocked composer.
 */
export function useMessagePrefs() {
  const { user } = useAuth()
  const uid = user?.uid
  const [prefs, setPrefs] = useState(null)
  const id = uid ? `${uid}_${MESSAGING_PREFS}` : null

  useEffect(() => {
    if (!id) {
      setPrefs(null)
      return undefined
    }
    return onSnapshot(
      doc(db, 'userPrefs', id),
      (snap) => setPrefs(snap.exists() ? snap.data() : null),
      () => setPrefs(null)
    )
  }, [id])

  const setDefaultTone = useCallback(
    async (tone) => {
      // Only one of the four. A stored value the app does not know would
      // read back as the fallback for ever, which looks like the setting
      // not working rather than the value being wrong.
      if (!id || !isTone(tone)) return
      await setDoc(doc(db, 'userPrefs', id), { defaultTone: tone }, { merge: true }).catch(() => {})
    },
    [id]
  )

  return { defaultTone: defaultToneOf(prefs), setDefaultTone }
}
