import { purge } from './sheetsApi'
import { describePlan } from './purge'

// ---------------------------------------------------------------------
// Asking before deleting something for good
// ---------------------------------------------------------------------
// One flow for every "delete completely" button, so a dashboard deleted
// from the tiles and one deleted from the admin panel are asked about in
// the same words and removed by the same code.
//
//   IT SAYS WHAT WILL GO, IN NUMBERS. The server is asked first, touching
//   nothing, and the confirmation reads "14 pages, 3 spreadsheet
//   connections, 212 page permissions" -- because "Delete dashboard?" and
//   "delete fourteen pages and everybody's access to them" are different
//   questions and only the second is true.
//
//   IT HAS TO BE TYPED. An OK button is pressed by reflex; a word is not.
//   Nothing here can be brought back.

const WORD = 'DELETE'

function sentence(kind, name, counts) {
  const what = describePlan(counts)
  if (kind === 'space') {
    const people = counts.people ? `\n${counts.people} ${counts.people === 1 ? 'person is' : 'people are'} taken out of it.` : ''
    const elsewhere = counts.pagesElsewhere
      ? `\n${counts.pagesElsewhere} page${counts.pagesElsewhere === 1 ? '' : 's'} in other dashboards lose a spreadsheet this one had lent them.`
      : ''
    return (
      `Delete the dashboard “${name}” completely?\n\n` +
      `This permanently removes the dashboard${what ? ` and ${what}` : ''}.${people}${elsewhere}\n` +
      `The spreadsheets themselves, in Google, are not touched.\n\n` +
      `This cannot be undone. Type ${WORD} to confirm.`
    )
  }
  return (
    `Delete ${name} completely?\n\n` +
    `This permanently removes their account and their sign-in${what ? `, and ${what}` : ''}.\n` +
    `They could sign up again later, but only as a new person waiting for approval.\n\n` +
    `This cannot be undone. Type ${WORD} to confirm.`
  )
}

function typedWord(message) {
  const typed = window.prompt(message)
  if (typed === null) return false
  if (typed.trim().toUpperCase() !== WORD) {
    window.alert(`Nothing was deleted — you typed “${typed}”, not ${WORD}.`)
    return false
  }
  return true
}

/**
 * Preview, confirm, delete. Resolves true when something was deleted and
 * false when the admin backed out; a failure is SAID, not swallowed -- a
 * delete that silently did nothing is one somebody believes happened.
 */
export async function confirmAndPurge({ getIdToken, kind, id, name }) {
  try {
    const { counts } = await purge(await getIdToken(), kind, id, { preview: true })
    if (!typedWord(sentence(kind, name, counts || {}))) return false
    await purge(await getIdToken(), kind, id)
    return true
  } catch (e) {
    window.alert(`Could not delete: ${e?.message || e}`)
    return false
  }
}

/**
 * Several people at once, asked about once.
 *
 * Deleted one after another rather than all together, so a failure part
 * way through says exactly who is still there.
 */
export async function confirmAndPurgeMany({ getIdToken, people }) {
  if (people.length === 0) return 0
  const names = people
    .slice(0, 5)
    .map((p) => p.name)
    .join(', ')
  const more = people.length > 5 ? ` and ${people.length - 5} more` : ''
  const ok = typedWord(
    `Delete ${people.length} people completely?\n\n${names}${more}\n\n` +
      `Each loses their account, sign-in, permissions, settings and the messages they sent. ` +
      `This cannot be undone. Type ${WORD} to confirm.`
  )
  if (!ok) return 0
  let done = 0
  for (const person of people) {
    try {
      await purge(await getIdToken(), 'user', person.id)
      done += 1
    } catch (e) {
      window.alert(`Deleted ${done} of ${people.length}. Stopped at ${person.name}: ${e?.message || e}`)
      return done
    }
  }
  return done
}
