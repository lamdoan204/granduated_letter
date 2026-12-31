import { notFound } from 'next/navigation'
import Invitation from '../../../components/Invitation'
import { getInvitation } from '../../../server/store'

export const dynamic = 'force-dynamic'

export default async function Letter({ params }: { params: Promise<{token: string}> }) {
  const { token } = await params
  const invitation = getInvitation(token)
  if (!invitation) notFound()
  return <Invitation {...invitation} />
}
