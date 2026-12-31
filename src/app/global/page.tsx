import { headers } from 'next/headers'
import type { Metadata } from 'next'
import Invitation from '../../components/Invitation'
import { getPublicEvent } from '../../server/store'

export const dynamic = 'force-dynamic'

const title = 'Thư mời lễ tốt nghiệp'
const description = 'Thân mời mọi người đến dự lễ tốt nghiệp, cùng chung vui và chụp một tấm ảnh kỷ niệm.'

async function siteUrl() {
  const configured = process.env.SITE_URL?.trim()
  if (configured) {
    try {
      const parsed = new URL(configured)
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname && !parsed.username && !parsed.password) return parsed.origin
    } catch {
      // Invalid SITE_URL: fall back to the validated request Host below.
    }
  }
  const requestHeaders = await headers()
  // Ignore X-Forwarded-Host: clients can spoof it when reaching the origin directly.
  const host = (requestHeaders.get('host') ?? '').split(',')[0].trim().toLowerCase()
  if (!/^(?:[a-z0-9.-]+|\[[0-9a-fA-F:]+\])(?::\d{1,5})?$/.test(host)) return ''
  const protocol = (requestHeaders.get('x-forwarded-proto') ?? 'http').split(',')[0].trim().toLowerCase()
  return `${protocol === 'https' ? 'https' : 'http'}://${host}`
}

export async function generateMetadata(): Promise<Metadata> {
  const base = await siteUrl()
  const url = base ? `${base}/global` : '/global'
  const image = base ? `${base}/lam.png` : '/lam.png'
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      url,
      images: [{ url: image, width: 1414, height: 2000, alt: 'Thiệp mời lễ tốt nghiệp' }],
    },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  }
}

export default function GlobalInvitation() {
  const event = { ...getPublicEvent(), contact: '' }
  return <Invitation general event={event} guest={{
    name: 'Bạn',
    sender: '',
    photo: '',
    note: 'Mình trân trọng mời bạn đến dự lễ tốt nghiệp, cùng chung vui và chụp một tấm ảnh kỷ niệm. Sự hiện diện của bạn là niềm vui lớn trong ngày đặc biệt này.',
  }} />
}
